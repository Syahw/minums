//! SQLite persistence. A single connection lives inside `Core` (behind a mutex),
//! so there is no concurrent writer to worry about.

use crate::core::charms::Completion;
use std::path::Path;

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Serialize, de::DeserializeOwned};

use std::collections::HashMap;

use crate::core::model::{
    Bottle, BottleProfile, CharmDesign, CharmPlacement, CharmSet, DayStat, Drink, HookPoint, Lifetime,
    UserCharm,
};

pub type DbResult<T> = rusqlite::Result<T>;

const MIGRATIONS: &[&str] = &[
    // v1
    "CREATE TABLE drinks (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        amount_ml   INTEGER NOT NULL CHECK (amount_ml > 0),
        drink_type  TEXT    NOT NULL DEFAULT 'water',
        logged_at   INTEGER NOT NULL,
        day         TEXT    NOT NULL
     );
     CREATE INDEX idx_drinks_day ON drinks(day);
     CREATE TABLE days (
        day      TEXT PRIMARY KEY,
        goal_ml  INTEGER NOT NULL
     );
     CREATE TABLE achievements (
        id           TEXT PRIMARY KEY,
        unlocked_at  INTEGER NOT NULL
     );
     CREATE TABLE kv (
        key    TEXT PRIMARY KEY,
        value  TEXT NOT NULL
     );",
    // v2: bottles. Contents are tracked separately from intake; a drink
    // remembers how much it took from which bottle so undo can put it back.
    // Model files live on disk; the table only refers to them.
    "CREATE TABLE bottles (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        name         TEXT    NOT NULL,
        kind         TEXT    NOT NULL CHECK (kind IN ('sample', 'scan', 'import')),
        sample_id    TEXT,
        scan_id      TEXT,
        model_file   TEXT,
        capacity_ml  INTEGER NOT NULL CHECK (capacity_ml BETWEEN 50 AND 5000),
        current_ml   INTEGER NOT NULL CHECK (current_ml >= 0 AND current_ml <= capacity_ml),
        created_at   INTEGER NOT NULL,
        updated_at   INTEGER NOT NULL
     );
     CREATE UNIQUE INDEX idx_bottles_scan ON bottles(scan_id) WHERE scan_id IS NOT NULL;
     ALTER TABLE drinks ADD COLUMN bottle_id INTEGER REFERENCES bottles(id) ON DELETE SET NULL;
     ALTER TABLE drinks ADD COLUMN bottle_ml INTEGER NOT NULL DEFAULT 0 CHECK (bottle_ml >= 0);",
    // v3: the bottle's measured shape (JSON outline + cavity), so the 2D view
    // can draw a scanned bottle without loading its 3D model.
    "ALTER TABLE bottles ADD COLUMN profile TEXT;",
    // v4: charm designs. A bottle has any number of named designs and wears at
    // most one (`active`). Each design's charms are rows; the user's own hook
    // points are a small JSON list. The charm catalog itself ships with the app.
    "CREATE TABLE bottle_designs (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        bottle_id   INTEGER NOT NULL REFERENCES bottles(id) ON DELETE CASCADE,
        name        TEXT    NOT NULL,
        points      TEXT    NOT NULL DEFAULT '[]',
        active      INTEGER NOT NULL DEFAULT 0 CHECK (active IN (0, 1)),
        created_at  INTEGER NOT NULL,
        updated_at  INTEGER NOT NULL
     );
     CREATE INDEX idx_designs_bottle ON bottle_designs(bottle_id);
     CREATE UNIQUE INDEX idx_designs_active ON bottle_designs(bottle_id) WHERE active = 1;
     CREATE TABLE bottle_equipped_charms (
        design_id  INTEGER NOT NULL REFERENCES bottle_designs(id) ON DELETE CASCADE,
        slot       TEXT    NOT NULL,
        charm_id   TEXT    NOT NULL,
        anchor_id  TEXT    NOT NULL,
        pos_x REAL NOT NULL, pos_y REAL NOT NULL, pos_z REAL NOT NULL,
        rot_x REAL NOT NULL, rot_y REAL NOT NULL, rot_z REAL NOT NULL,
        scale      REAL    NOT NULL CHECK (scale BETWEEN 0.6 AND 1.6),
        swing      REAL,
        sort       INTEGER NOT NULL,
        PRIMARY KEY (design_id, slot),
        UNIQUE (design_id, charm_id)
     );",
    // v5: charms the user has earned, each once, with the achievement that earned it.
    "CREATE TABLE user_charms (
        charm_id     TEXT    PRIMARY KEY,
        unlocked_at  INTEGER NOT NULL,
        achievement  TEXT    NOT NULL,
        seen         INTEGER NOT NULL DEFAULT 0 CHECK (seen IN (0, 1))
     );",
    // v6: a design also restyles the bottle: part colours and finishes, and
    // stickers (JSON). Older designs read as '{}', meaning "as it comes".
    "ALTER TABLE bottle_designs ADD COLUMN look TEXT NOT NULL DEFAULT '{}';",
    // v7: challenges finished (once per challenge and period, so a reward is
    // never granted twice) and collections completed.
    "CREATE TABLE challenge_completions (
        challenge_id TEXT NOT NULL,
        period       TEXT NOT NULL,
        completed_at INTEGER NOT NULL,
        PRIMARY KEY (challenge_id, period)
    );
    CREATE INDEX idx_challenge_completions_at ON challenge_completions(completed_at);
    CREATE TABLE collection_completions (
        collection_id TEXT PRIMARY KEY,
        completed_at  INTEGER NOT NULL
    );",
    // v8: what a bottle holds. Drinks taken from it are logged as that.
    "ALTER TABLE bottles ADD COLUMN drink_type TEXT NOT NULL DEFAULT 'water';
     ALTER TABLE bottles ADD COLUMN ice INTEGER NOT NULL DEFAULT 0 CHECK (ice IN (0, 1));",
];

const BOTTLE_COLS: &str = "id, name, kind, sample_id, scan_id, model_file, capacity_ml, current_ml, created_at, updated_at, profile, drink_type, ice";

fn bottle_row(r: &rusqlite::Row) -> rusqlite::Result<Bottle> {
    Ok(Bottle {
        id: r.get(0)?,
        name: r.get(1)?,
        kind: r.get(2)?,
        sample_id: r.get(3)?,
        scan_id: r.get(4)?,
        model_file: r.get(5)?,
        capacity_ml: r.get(6)?,
        current_ml: r.get(7)?,
        created_at: r.get(8)?,
        updated_at: r.get(9)?,
        // A malformed shape is just dropped (the UI then measures it again).
        profile: r.get::<_, Option<String>>(10)?.and_then(|s| serde_json::from_str(&s).ok()),
        drink_type: r.get(11)?,
        ice: r.get(12)?,
        charms: None,
    })
}

const DESIGN_COLS: &str = "id, bottle_id, name, points, active, created_at, updated_at, look";

fn design_row(r: &rusqlite::Row) -> rusqlite::Result<CharmDesign> {
    let points: Vec<HookPoint> = serde_json::from_str(&r.get::<_, String>(3)?).unwrap_or_default();
    Ok(CharmDesign {
        id: r.get(0)?,
        bottle_id: r.get(1)?,
        name: r.get(2)?,
        active: r.get(4)?,
        // Unreadable looks fall back to "as it comes" rather than losing the design.
        set: CharmSet {
            placements: Vec::new(),
            points,
            look: serde_json::from_str(&r.get::<_, String>(7)?).unwrap_or_default(),
        },
        created_at: r.get(5)?,
        updated_at: r.get(6)?,
    })
}

fn placement_row(r: &rusqlite::Row) -> rusqlite::Result<(i64, CharmPlacement)> {
    Ok((
        r.get(0)?,
        CharmPlacement {
            key: r.get(1)?,
            charm_id: r.get(2)?,
            anchor_id: r.get(3)?,
            position: [r.get(4)?, r.get(5)?, r.get(6)?],
            rotation: [r.get(7)?, r.get(8)?, r.get(9)?],
            scale: r.get(10)?,
            swing: r.get(11)?,
        },
    ))
}

const PLACEMENT_SELECT: &str =
    "SELECT design_id, slot, charm_id, anchor_id, pos_x, pos_y, pos_z, rot_x, rot_y, rot_z, scale, swing
     FROM bottle_equipped_charms";

/// What a new bottle is made from.
#[derive(Debug, Clone, PartialEq)]
pub enum BottleSource {
    Sample(String),
    Scan(String),
    /// A model file stored under the app's `models/` folder.
    Import(String),
}

pub struct Db {
    conn: Connection,
}

impl Db {
    pub fn open(path: &Path) -> DbResult<Self> {
        let conn = Connection::open(path)?;
        Self::init(conn)
    }

    #[cfg(test)]
    pub fn in_memory() -> DbResult<Self> {
        Self::init(Connection::open_in_memory()?)
    }

    fn init(conn: Connection) -> DbResult<Self> {
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "synchronous", "NORMAL")?;
        conn.pragma_update(None, "foreign_keys", "ON")?;
        let version: u32 = conn.pragma_query_value(None, "user_version", |r| r.get(0))?;
        for (i, sql) in MIGRATIONS.iter().enumerate().skip(version as usize) {
            conn.execute_batch(&format!("BEGIN; {sql}; COMMIT;"))?;
            conn.pragma_update(None, "user_version", (i + 1) as u32)?;
        }
        Ok(Self { conn })
    }

    // ── key/value (settings, scheduler state, window position…) ───────────

    pub fn get_json<T: DeserializeOwned>(&self, key: &str) -> Option<T> {
        let raw: Option<String> = self
            .conn
            .query_row("SELECT value FROM kv WHERE key = ?1", [key], |r| r.get(0))
            .optional()
            .ok()
            .flatten();
        raw.and_then(|s| serde_json::from_str(&s).ok())
    }

    pub fn set_json<T: Serialize>(&self, key: &str, value: &T) -> DbResult<()> {
        let s = serde_json::to_string(value).unwrap_or_else(|_| "null".into());
        self.conn.execute(
            "INSERT INTO kv(key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, s],
        )?;
        Ok(())
    }

    // ── drinks ───────────────────────────────────────────────────────────

    #[cfg(test)]
    pub fn insert_drink(
        &self,
        amount_ml: u32,
        drink_type: &str,
        logged_at: i64,
        day: &str,
    ) -> DbResult<Drink> {
        self.insert_drink_from(amount_ml, drink_type, logged_at, day, None)
    }

    /// Log a drink, taking up to `amount_ml` from `bottle` (never below empty),
    /// in one transaction so intake and contents can't drift apart.
    pub fn insert_drink_from(
        &self,
        amount_ml: u32,
        drink_type: &str,
        logged_at: i64,
        day: &str,
        bottle: Option<i64>,
    ) -> DbResult<Drink> {
        let tx = self.conn.unchecked_transaction()?;
        let mut taken = 0u32;
        let mut bottle_id = None;
        if let Some(id) = bottle
            && let Some(current) = tx
                .query_row("SELECT current_ml FROM bottles WHERE id = ?1", [id], |r| r.get::<_, u32>(0))
                .optional()?
        {
            taken = amount_ml.min(current);
            bottle_id = Some(id);
            tx.execute(
                "UPDATE bottles SET current_ml = current_ml - ?1, updated_at = ?2 WHERE id = ?3",
                params![taken, logged_at, id],
            )?;
        }
        tx.execute(
            "INSERT INTO drinks(amount_ml, drink_type, logged_at, day, bottle_id, bottle_ml)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![amount_ml, drink_type, logged_at, day, bottle_id, taken],
        )?;
        let id = tx.last_insert_rowid();
        tx.commit()?;
        Ok(Drink {
            id,
            amount_ml,
            drink_type: drink_type.into(),
            logged_at,
            day: day.into(),
            bottle_id,
            bottle_ml: taken,
        })
    }

    /// Delete a drink and return what it took to its bottle (capped at capacity).
    pub fn delete_drink(&self, id: i64) -> DbResult<bool> {
        let tx = self.conn.unchecked_transaction()?;
        let taken: Option<(Option<i64>, u32)> = tx
            .query_row("SELECT bottle_id, bottle_ml FROM drinks WHERE id = ?1", [id], |r| {
                Ok((r.get(0)?, r.get(1)?))
            })
            .optional()?;
        let Some((bottle, ml)) = taken else { return Ok(false) };
        if let Some(b) = bottle
            && ml > 0
        {
            tx.execute(
                "UPDATE bottles SET current_ml = MIN(capacity_ml, current_ml + ?1) WHERE id = ?2",
                params![ml, b],
            )?;
        }
        tx.execute("DELETE FROM drinks WHERE id = ?1", [id])?;
        tx.commit()?;
        Ok(true)
    }

    pub fn last_drink_id(&self, day: &str) -> DbResult<Option<i64>> {
        self.conn
            .query_row(
                "SELECT id FROM drinks WHERE day = ?1 ORDER BY logged_at DESC, id DESC LIMIT 1",
                [day],
                |r| r.get(0),
            )
            .optional()
    }

    pub fn drinks_for_day(&self, day: &str) -> DbResult<Vec<Drink>> {
        let mut stmt = self.conn.prepare_cached(
            "SELECT id, amount_ml, drink_type, logged_at, day, bottle_id, bottle_ml FROM drinks
             WHERE day = ?1 ORDER BY logged_at ASC, id ASC",
        )?;
        let rows = stmt.query_map([day], |r| {
            Ok(Drink {
                id: r.get(0)?,
                amount_ml: r.get(1)?,
                drink_type: r.get(2)?,
                logged_at: r.get(3)?,
                day: r.get(4)?,
                bottle_id: r.get(5)?,
                bottle_ml: r.get(6)?,
            })
        })?;
        rows.collect()
    }

    // ── per-day goals & stats ────────────────────────────────────────────

    /// Remember the goal that applied on `day` (first write wins unless `overwrite`).
    pub fn record_goal(&self, day: &str, goal_ml: u32, overwrite: bool) -> DbResult<()> {
        let sql = if overwrite {
            "INSERT INTO days(day, goal_ml) VALUES (?1, ?2)
             ON CONFLICT(day) DO UPDATE SET goal_ml = excluded.goal_ml"
        } else {
            "INSERT OR IGNORE INTO days(day, goal_ml) VALUES (?1, ?2)"
        };
        self.conn.execute(sql, params![day, goal_ml])?;
        Ok(())
    }

    /// Totals for every day with at least one drink, oldest first.
    /// Days without a recorded goal fall back to `default_goal`.
    pub fn day_stats(&self, default_goal: u32) -> DbResult<Vec<DayStat>> {
        let mut stmt = self.conn.prepare_cached(
            "SELECT d.day, SUM(d.amount_ml), COUNT(*), COALESCE(g.goal_ml, ?1)
             FROM drinks d LEFT JOIN days g ON g.day = d.day
             GROUP BY d.day ORDER BY d.day ASC",
        )?;
        let rows = stmt.query_map([default_goal], |r| {
            let total: u32 = r.get(1)?;
            let goal: u32 = r.get(3)?;
            Ok(DayStat {
                day: r.get(0)?,
                total_ml: total,
                drinks: r.get(2)?,
                goal_ml: goal,
                met: total >= goal,
            })
        })?;
        rows.collect()
    }

    /// Per-day totals for hydration days in `[from, to]` (keys, inclusive), oldest first.
    pub fn day_stats_between(&self, from: &str, to: &str, default_goal: u32) -> DbResult<Vec<DayStat>> {
        let mut stmt = self.conn.prepare_cached(
            "SELECT d.day, SUM(d.amount_ml), COUNT(*), COALESCE(g.goal_ml, ?3)
             FROM drinks d LEFT JOIN days g ON g.day = d.day
             WHERE d.day BETWEEN ?1 AND ?2
             GROUP BY d.day ORDER BY d.day ASC",
        )?;
        let rows = stmt.query_map(params![from, to, default_goal], |r| {
            let total: u32 = r.get(1)?;
            let goal: u32 = r.get(3)?;
            Ok(DayStat {
                day: r.get(0)?,
                total_ml: total,
                drinks: r.get(2)?,
                goal_ml: goal,
                met: total >= goal,
            })
        })?;
        rows.collect()
    }

    /// `(day, logged_at, amount_ml)` for drinks whose hydration day is in `[from, to]`.
    pub fn drink_times_between(&self, from: &str, to: &str) -> DbResult<Vec<(String, i64, u32)>> {
        let mut stmt = self.conn.prepare_cached(
            "SELECT day, logged_at, amount_ml FROM drinks WHERE day BETWEEN ?1 AND ?2 ORDER BY logged_at ASC, id ASC",
        )?;
        let rows = stmt.query_map(params![from, to], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
        rows.collect()
    }

    /// The first hydration day with a drink.
    pub fn first_day(&self) -> DbResult<Option<String>> {
        self.conn.query_row("SELECT MIN(day) FROM drinks", [], |r| r.get(0))
    }

    pub fn lifetime(&self) -> DbResult<Lifetime> {
        self.conn.query_row(
            "SELECT COALESCE(SUM(amount_ml), 0), COUNT(*), COUNT(DISTINCT day) FROM drinks",
            [],
            |r| {
                Ok(Lifetime {
                    total_ml: r.get::<_, i64>(0)? as u64,
                    drinks: r.get(1)?,
                    days_tracked: r.get(2)?,
                })
            },
        )
    }

    // ── bottles ──────────────────────────────────────────────────────────

    pub fn bottles(&self) -> DbResult<Vec<Bottle>> {
        let mut stmt = self
            .conn
            .prepare_cached(&format!("SELECT {BOTTLE_COLS} FROM bottles ORDER BY created_at, id"))?;
        let rows = stmt.query_map([], bottle_row)?;
        let mut bottles: Vec<Bottle> = rows.collect::<DbResult<_>>()?;
        let mut worn = self.worn_charms()?;
        for b in &mut bottles {
            b.charms = worn.remove(&b.id);
        }
        Ok(bottles)
    }

    pub fn bottle(&self, id: i64) -> DbResult<Option<Bottle>> {
        let b = self
            .conn
            .query_row(&format!("SELECT {BOTTLE_COLS} FROM bottles WHERE id = ?1"), [id], bottle_row)
            .optional()?;
        Ok(b.map(|mut b| {
            b.charms = self.active_design(b.id).ok().flatten().map(|d| d.set);
            b
        }))
    }

    /// Create a bottle. A scan has at most one bottle: asking again returns it.
    pub fn create_bottle(
        &self,
        name: &str,
        source: &BottleSource,
        capacity_ml: u32,
        current_ml: u32,
        now: i64,
    ) -> DbResult<Bottle> {
        if let BottleSource::Scan(scan) = source
            && let Some(b) = self
                .conn
                .query_row(
                    &format!("SELECT {BOTTLE_COLS} FROM bottles WHERE scan_id = ?1"),
                    [scan],
                    bottle_row,
                )
                .optional()?
        {
            return Ok(b);
        }
        let (kind, sample, scan, file) = match source {
            BottleSource::Sample(s) => ("sample", Some(s), None, None),
            BottleSource::Scan(s) => ("scan", None, Some(s), None),
            BottleSource::Import(f) => ("import", None, None, Some(f)),
        };
        self.conn.execute(
            "INSERT INTO bottles(name, kind, sample_id, scan_id, model_file, capacity_ml, current_ml, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)",
            params![name, kind, sample, scan, file, capacity_ml, current_ml.min(capacity_ml), now],
        )?;
        Ok(self.bottle(self.conn.last_insert_rowid())?.expect("just inserted"))
    }

    /// Change name, capacity and/or contents. Contents are clamped to the capacity.
    pub fn update_bottle(
        &self,
        id: i64,
        name: Option<&str>,
        capacity_ml: Option<u32>,
        current_ml: Option<u32>,
        now: i64,
    ) -> DbResult<Option<Bottle>> {
        let Some(b) = self.bottle(id)? else { return Ok(None) };
        let capacity = capacity_ml.unwrap_or(b.capacity_ml);
        let current = current_ml.unwrap_or(b.current_ml).min(capacity);
        self.conn.execute(
            "UPDATE bottles SET name = ?1, capacity_ml = ?2, current_ml = ?3, updated_at = ?4 WHERE id = ?5",
            params![name.unwrap_or(&b.name), capacity, current, now, id],
        )?;
        self.bottle(id)
    }

    /// Change what's in a bottle, leaving the amount alone.
    pub fn set_bottle_contents(
        &self,
        id: i64,
        drink_type: Option<&str>,
        ice: Option<bool>,
    ) -> DbResult<bool> {
        Ok(self.conn.execute(
            "UPDATE bottles SET drink_type = COALESCE(?1, drink_type), ice = COALESCE(?2, ice) WHERE id = ?3",
            params![drink_type, ice, id],
        )? > 0)
    }

    pub fn set_bottle_profile(&self, id: i64, profile: &BottleProfile) -> DbResult<bool> {
        let json = serde_json::to_string(profile).unwrap_or_else(|_| "null".into());
        Ok(self.conn.execute("UPDATE bottles SET profile = ?1 WHERE id = ?2", params![json, id])? > 0)
    }

    /// "Not from my bottle": unlink a drink and return what it took. It still counts as intake.
    pub fn detach_drink(&self, id: i64) -> DbResult<bool> {
        let tx = self.conn.unchecked_transaction()?;
        let taken: Option<(Option<i64>, u32)> = tx
            .query_row("SELECT bottle_id, bottle_ml FROM drinks WHERE id = ?1", [id], |r| {
                Ok((r.get(0)?, r.get(1)?))
            })
            .optional()?;
        let Some((Some(bottle), ml)) = taken else { return Ok(false) };
        tx.execute(
            "UPDATE bottles SET current_ml = MIN(capacity_ml, current_ml + ?1) WHERE id = ?2",
            params![ml, bottle],
        )?;
        tx.execute("UPDATE drinks SET bottle_id = NULL, bottle_ml = 0 WHERE id = ?1", [id])?;
        tx.commit()?;
        Ok(true)
    }

    /// Delete a bottle; its drinks stay (they count towards intake) but forget it.
    pub fn delete_bottle(&self, id: i64) -> DbResult<Option<Bottle>> {
        let b = self.bottle(id)?;
        if b.is_some() {
            self.conn.execute("DELETE FROM bottles WHERE id = ?1", [id])?;
        }
        Ok(b)
    }

    // ── charm designs ────────────────────────────────────────────────────

    /// The charms each bottle is wearing (its active design), by bottle id.
    fn worn_charms(&self) -> DbResult<HashMap<i64, CharmSet>> {
        let mut stmt = self
            .conn
            .prepare_cached(&format!("SELECT {DESIGN_COLS} FROM bottle_designs WHERE active = 1"))?;
        let designs: Vec<CharmDesign> = stmt.query_map([], design_row)?.collect::<DbResult<_>>()?;
        let mut by_design: HashMap<i64, Vec<CharmPlacement>> = HashMap::new();
        let mut stmt = self.conn.prepare_cached(&format!(
            "{PLACEMENT_SELECT} WHERE design_id IN (SELECT id FROM bottle_designs WHERE active = 1) ORDER BY design_id, sort"
        ))?;
        for row in stmt.query_map([], placement_row)? {
            let (design, p) = row?;
            by_design.entry(design).or_default().push(p);
        }
        Ok(designs
            .into_iter()
            .map(|d| {
                let placements = by_design.remove(&d.id).unwrap_or_default();
                (d.bottle_id, CharmSet { placements, points: d.set.points, look: d.set.look })
            })
            .collect())
    }

    fn with_placements(&self, mut d: CharmDesign) -> DbResult<CharmDesign> {
        let mut stmt =
            self.conn.prepare_cached(&format!("{PLACEMENT_SELECT} WHERE design_id = ?1 ORDER BY sort"))?;
        d.set.placements =
            stmt.query_map([d.id], placement_row)?.map(|r| r.map(|(_, p)| p)).collect::<DbResult<_>>()?;
        Ok(d)
    }

    /// A bottle's designs, oldest first.
    pub fn designs(&self, bottle_id: i64) -> DbResult<Vec<CharmDesign>> {
        let mut stmt = self.conn.prepare_cached(&format!(
            "SELECT {DESIGN_COLS} FROM bottle_designs WHERE bottle_id = ?1 ORDER BY created_at, id"
        ))?;
        let rows: Vec<CharmDesign> = stmt.query_map([bottle_id], design_row)?.collect::<DbResult<_>>()?;
        rows.into_iter().map(|d| self.with_placements(d)).collect()
    }

    pub fn design(&self, id: i64) -> DbResult<Option<CharmDesign>> {
        let d = self
            .conn
            .query_row(&format!("SELECT {DESIGN_COLS} FROM bottle_designs WHERE id = ?1"), [id], design_row)
            .optional()?;
        d.map(|d| self.with_placements(d)).transpose()
    }

    pub fn active_design(&self, bottle_id: i64) -> DbResult<Option<CharmDesign>> {
        let d = self
            .conn
            .query_row(
                &format!("SELECT {DESIGN_COLS} FROM bottle_designs WHERE bottle_id = ?1 AND active = 1"),
                [bottle_id],
                design_row,
            )
            .optional()?;
        d.map(|d| self.with_placements(d)).transpose()
    }

    fn write_placements(tx: &rusqlite::Transaction, design: i64, set: &CharmSet) -> DbResult<()> {
        tx.execute("DELETE FROM bottle_equipped_charms WHERE design_id = ?1", [design])?;
        let mut stmt = tx.prepare_cached(
            "INSERT INTO bottle_equipped_charms(design_id, slot, charm_id, anchor_id, pos_x, pos_y, pos_z, rot_x, rot_y, rot_z, scale, swing, sort)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
        )?;
        for (i, p) in set.placements.iter().enumerate() {
            stmt.execute(params![
                design,
                p.key,
                p.charm_id,
                p.anchor_id,
                p.position[0],
                p.position[1],
                p.position[2],
                p.rotation[0],
                p.rotation[1],
                p.rotation[2],
                p.scale,
                p.swing,
                i as i64
            ])?;
        }
        Ok(())
    }

    fn points_json(set: &CharmSet) -> String {
        serde_json::to_string(&set.points).unwrap_or_else(|_| "[]".into())
    }

    fn look_json(set: &CharmSet) -> String {
        serde_json::to_string(&set.look).unwrap_or_else(|_| "{}".into())
    }

    /// A new design for a bottle. `active` makes the bottle wear it. None if the bottle is gone.
    /// The set must already be sanitised.
    pub fn create_design(
        &self,
        bottle_id: i64,
        name: &str,
        set: &CharmSet,
        active: bool,
        now: i64,
    ) -> DbResult<Option<CharmDesign>> {
        if self.bottle(bottle_id)?.is_none() {
            return Ok(None);
        }
        let tx = self.conn.unchecked_transaction()?;
        if active {
            tx.execute("UPDATE bottle_designs SET active = 0 WHERE bottle_id = ?1", [bottle_id])?;
        }
        tx.execute(
            "INSERT INTO bottle_designs(bottle_id, name, points, active, created_at, updated_at, look)
             VALUES (?1, ?2, ?3, ?4, ?5, ?5, ?6)",
            params![bottle_id, name, Self::points_json(set), active, now, Self::look_json(set)],
        )?;
        let id = tx.last_insert_rowid();
        Self::write_placements(&tx, id, set)?;
        tx.commit()?;
        self.design(id)
    }

    /// Replace a design's charms and hook points. The set must already be sanitised.
    pub fn update_design(&self, id: i64, set: &CharmSet, now: i64) -> DbResult<Option<CharmDesign>> {
        let tx = self.conn.unchecked_transaction()?;
        let n = tx.execute(
            "UPDATE bottle_designs SET points = ?1, updated_at = ?2, look = ?4 WHERE id = ?3",
            params![Self::points_json(set), now, id, Self::look_json(set)],
        )?;
        if n == 0 {
            return Ok(None);
        }
        Self::write_placements(&tx, id, set)?;
        tx.commit()?;
        self.design(id)
    }

    pub fn rename_design(&self, id: i64, name: &str, now: i64) -> DbResult<Option<CharmDesign>> {
        self.conn.execute(
            "UPDATE bottle_designs SET name = ?1, updated_at = ?2 WHERE id = ?3",
            params![name, now, id],
        )?;
        self.design(id)
    }

    /// Wear `id` (or nothing) on the bottle. False if `id` isn't one of its designs.
    pub fn activate_design(&self, bottle_id: i64, id: Option<i64>) -> DbResult<bool> {
        let tx = self.conn.unchecked_transaction()?;
        if let Some(id) = id {
            let mine: Option<i64> = tx
                .query_row("SELECT bottle_id FROM bottle_designs WHERE id = ?1", [id], |r| r.get(0))
                .optional()?;
            if mine != Some(bottle_id) {
                return Ok(false);
            }
        }
        tx.execute("UPDATE bottle_designs SET active = 0 WHERE bottle_id = ?1", [bottle_id])?;
        if let Some(id) = id {
            tx.execute("UPDATE bottle_designs SET active = 1 WHERE id = ?1", [id])?;
        }
        tx.commit()?;
        Ok(true)
    }

    /// Delete a design. If the bottle was wearing it, it wears its most recently changed other design.
    pub fn delete_design(&self, id: i64) -> DbResult<Option<CharmDesign>> {
        let Some(d) = self.design(id)? else { return Ok(None) };
        let tx = self.conn.unchecked_transaction()?;
        tx.execute("DELETE FROM bottle_designs WHERE id = ?1", [id])?;
        if d.active {
            tx.execute(
                "UPDATE bottle_designs SET active = 1 WHERE id =
                   (SELECT id FROM bottle_designs WHERE bottle_id = ?1 ORDER BY updated_at DESC, id DESC LIMIT 1)",
                [d.bottle_id],
            )?;
        }
        tx.commit()?;
        Ok(Some(d))
    }

    // ── earned charms ────────────────────────────────────────────────────

    pub fn user_charms(&self) -> DbResult<Vec<UserCharm>> {
        let mut stmt = self.conn.prepare_cached(
            "SELECT charm_id, unlocked_at, achievement, seen FROM user_charms ORDER BY unlocked_at, charm_id",
        )?;
        let rows = stmt.query_map([], |r| {
            Ok(UserCharm {
                charm_id: r.get(0)?,
                unlocked_at: r.get(1)?,
                achievement: r.get(2)?,
                seen: r.get(3)?,
            })
        })?;
        rows.collect()
    }

    /// Returns true if newly granted (a charm is only ever granted once).
    pub fn grant_charm(&self, charm_id: &str, achievement: &str, at: i64) -> DbResult<bool> {
        Ok(self.conn.execute(
            "INSERT OR IGNORE INTO user_charms(charm_id, unlocked_at, achievement) VALUES (?1, ?2, ?3)",
            params![charm_id, at, achievement],
        )? > 0)
    }

    pub fn mark_charms_seen(&self, ids: &[String]) -> DbResult<()> {
        let tx = self.conn.unchecked_transaction()?;
        for id in ids {
            tx.execute("UPDATE user_charms SET seen = 1 WHERE charm_id = ?1", [id])?;
        }
        tx.commit()
    }

    // ── achievements ─────────────────────────────────────────────────────

    pub fn achievements(&self) -> DbResult<Vec<(String, i64)>> {
        let mut stmt = self.conn.prepare_cached("SELECT id, unlocked_at FROM achievements")?;
        let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
        rows.collect()
    }

    /// Returns true if newly unlocked.
    pub fn unlock(&self, id: &str, at: i64) -> DbResult<bool> {
        Ok(self.conn.execute(
            "INSERT OR IGNORE INTO achievements(id, unlocked_at) VALUES (?1, ?2)",
            params![id, at],
        )? > 0)
    }

    // ── challenges and collections ───────────────────────────────────────

    /// Record a finished challenge. False if it was already finished for that period.
    pub fn complete_challenge(&self, id: &str, period: &str, at: i64) -> DbResult<bool> {
        Ok(self.conn.execute(
            "INSERT OR IGNORE INTO challenge_completions(challenge_id, period, completed_at) VALUES (?1, ?2, ?3)",
            params![id, period, at],
        )? > 0)
    }

    /// Every finished challenge, oldest first.
    pub fn completions(&self) -> DbResult<Vec<Completion>> {
        let mut stmt = self.conn.prepare_cached(
            "SELECT challenge_id, period, completed_at FROM challenge_completions ORDER BY completed_at, challenge_id",
        )?;
        let rows = stmt
            .query_map([], |r| Ok(Completion { challenge: r.get(0)?, period: r.get(1)?, at: r.get(2)? }))?;
        rows.collect()
    }

    pub fn complete_collection(&self, id: &str, at: i64) -> DbResult<bool> {
        Ok(self.conn.execute(
            "INSERT OR IGNORE INTO collection_completions(collection_id, completed_at) VALUES (?1, ?2)",
            params![id, at],
        )? > 0)
    }

    pub fn collections_done(&self) -> DbResult<Vec<(String, i64)>> {
        let mut stmt = self.conn.prepare_cached(
            "SELECT collection_id, completed_at FROM collection_completions ORDER BY completed_at",
        )?;
        let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
        rows.collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::model::{Look, PartLook, StickerPlacement};

    #[test]
    fn drinks_roundtrip_and_stats() {
        let db = Db::in_memory().unwrap();
        db.record_goal("2026-03-10", 1500, false).unwrap();
        db.insert_drink(1000, "water", 1, "2026-03-10").unwrap();
        db.insert_drink(600, "water", 2, "2026-03-10").unwrap();
        let last = db.insert_drink(300, "water", 3, "2026-03-11").unwrap();

        let stats = db.day_stats(2000).unwrap();
        assert_eq!(stats.len(), 2);
        assert!(stats[0].met, "1600 ≥ recorded goal 1500");
        assert_eq!(stats[1].goal_ml, 2000, "falls back to default goal");
        assert!(!stats[1].met);

        assert_eq!(db.last_drink_id("2026-03-11").unwrap(), Some(last.id));
        assert!(db.delete_drink(last.id).unwrap());
        assert!(db.drinks_for_day("2026-03-11").unwrap().is_empty());
        assert_eq!(db.lifetime().unwrap().total_ml, 1600);
    }

    #[test]
    fn kv_and_achievements() {
        let db = Db::in_memory().unwrap();
        db.set_json("k", &vec![1, 2]).unwrap();
        db.set_json("k", &vec![3]).unwrap();
        assert_eq!(db.get_json::<Vec<i32>>("k"), Some(vec![3]));
        assert!(db.unlock("first_sip", 5).unwrap());
        assert!(!db.unlock("first_sip", 6).unwrap());
        assert_eq!(db.achievements().unwrap(), vec![("first_sip".into(), 5)]);
    }

    #[test]
    fn drinks_take_from_the_bottle_and_undo_puts_it_back() {
        let db = Db::in_memory().unwrap();
        let b = db.create_bottle("Trail", &BottleSource::Sample("trail".into()), 750, 500, 0).unwrap();
        let d1 = db.insert_drink_from(200, "water", 1, "d", Some(b.id)).unwrap();
        assert_eq!((d1.bottle_id, d1.bottle_ml), (Some(b.id), 200));
        assert_eq!(db.bottle(b.id).unwrap().unwrap().current_ml, 300);

        // More than is left: intake counts it all, the bottle stops at empty.
        let d2 = db.insert_drink_from(450, "water", 2, "d", Some(b.id)).unwrap();
        assert_eq!(d2.bottle_ml, 300);
        assert_eq!(db.bottle(b.id).unwrap().unwrap().current_ml, 0);
        assert_eq!(db.lifetime().unwrap().total_ml, 650);

        // Not from the bottle.
        let d3 = db.insert_drink_from(100, "water", 3, "d", None).unwrap();
        assert_eq!((d3.bottle_id, d3.bottle_ml), (None, 0));

        assert!(db.delete_drink(d2.id).unwrap());
        assert_eq!(db.bottle(b.id).unwrap().unwrap().current_ml, 300);

        // A refill in between: undo never overfills.
        db.update_bottle(b.id, None, None, Some(700), 4).unwrap();
        assert!(db.delete_drink(d1.id).unwrap());
        assert_eq!(db.bottle(b.id).unwrap().unwrap().current_ml, 750);
        assert!(!db.delete_drink(d1.id).unwrap());
    }

    #[test]
    fn not_from_my_bottle() {
        let db = Db::in_memory().unwrap();
        let b = db.create_bottle("B", &BottleSource::Sample("trail".into()), 500, 500, 0).unwrap();
        let d = db.insert_drink_from(200, "water", 1, "d", Some(b.id)).unwrap();
        assert!(db.detach_drink(d.id).unwrap());
        assert_eq!(db.bottle(b.id).unwrap().unwrap().current_ml, 500);
        let after = &db.drinks_for_day("d").unwrap()[0];
        assert_eq!(
            (after.amount_ml, after.bottle_id, after.bottle_ml),
            (200, None, 0),
            "still counts as intake"
        );
        assert!(!db.detach_drink(d.id).unwrap(), "nothing left to detach");
        // Deleting it afterwards mustn't give the water back twice.
        db.delete_drink(d.id).unwrap();
        assert_eq!(db.bottle(b.id).unwrap().unwrap().current_ml, 500);
    }

    #[test]
    fn stores_the_measured_shape() {
        let db = Db::in_memory().unwrap();
        let b = db.create_bottle("S", &BottleSource::Scan("s1".into()), 500, 0, 0).unwrap();
        assert_eq!(b.profile, None);
        let p = BottleProfile {
            outline: vec![[0.3, 0.0], [0.3, 1.0]],
            cavity: vec![[0.25, 0.05], [0.25, 0.9]],
            orientation: Some([0.0, 0.0, 0.0, 1.0]),
        };
        assert!(db.set_bottle_profile(b.id, &p).unwrap());
        assert_eq!(db.bottle(b.id).unwrap().unwrap().profile, Some(p));
    }

    #[test]
    fn bottles_crud_and_constraints() {
        let db = Db::in_memory().unwrap();
        let s = db.create_bottle("Scan", &BottleSource::Scan("20261215-1".into()), 600, 9999, 1).unwrap();
        assert_eq!(s.current_ml, 600, "contents are clamped to capacity");
        let again = db.create_bottle("Other", &BottleSource::Scan("20261215-1".into()), 900, 0, 2).unwrap();
        assert_eq!(again.id, s.id, "one bottle per scan");

        let u = db.update_bottle(s.id, Some("Mine"), Some(400), None, 3).unwrap().unwrap();
        assert_eq!((u.name.as_str(), u.capacity_ml, u.current_ml), ("Mine", 400, 400));
        assert!(db.update_bottle(s.id, None, Some(10), None, 4).is_err(), "capacity has a lower bound");

        let d = db.insert_drink_from(100, "water", 5, "d", Some(s.id)).unwrap();
        db.delete_bottle(s.id).unwrap();
        assert!(db.bottles().unwrap().is_empty());
        // The drink still counts and forgets the bottle; undoing it is still fine.
        assert_eq!(db.drinks_for_day("d").unwrap()[0].bottle_id, None);
        assert!(db.delete_drink(d.id).unwrap());
    }

    #[test]
    fn migrates_a_v1_database() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(MIGRATIONS[0]).unwrap();
        // (Every later migration runs from here, as on a real v1 install.)
        conn.pragma_update(None, "user_version", 1).unwrap();
        conn.execute(
            "INSERT INTO drinks(amount_ml, drink_type, logged_at, day) VALUES (250, 'water', 1, 'd')",
            [],
        )
        .unwrap();
        let db = Db::init(conn).unwrap();
        let d = &db.drinks_for_day("d").unwrap()[0];
        assert_eq!((d.amount_ml, d.bottle_id, d.bottle_ml), (250, None, 0));
        assert!(db.bottles().unwrap().is_empty());
    }

    fn charm(key: &str, anchor: &str, x: f32) -> CharmPlacement {
        CharmPlacement {
            key: key.into(),
            charm_id: key.into(),
            anchor_id: anchor.into(),
            position: [x, 0.78, 0.2],
            rotation: [0.0, 0.5, -0.1],
            scale: 1.2,
            swing: Some(0.5),
        }
    }

    #[test]
    fn charm_designs_roundtrip() {
        let db = Db::in_memory().unwrap();
        let b = db.create_bottle("Trail", &BottleSource::Sample("trail".into()), 750, 500, 0).unwrap();
        assert_eq!(b.charms, None);
        let set = CharmSet {
            placements: vec![charm("droplet", "neck_anchor", 0.1), charm("berry", "custom_p1", -0.1)],
            points: vec![HookPoint { id: "p1".into(), label: "Point 1".into(), at: [0.3, 0.5, 0.0] }],
            look: Look {
                parts: vec![PartLook {
                    part: "body".into(),
                    color: Some("#ff8fb4".into()),
                    finish: Some("frosted".into()),
                }],
                stickers: vec![StickerPlacement {
                    key: "s1".into(),
                    sticker_id: "star".into(),
                    angle: 0.5,
                    y: 0.4,
                    rotation: 0.2,
                    size: 1.0,
                }],
            },
        };
        let d1 = db.create_design(b.id, "Everyday", &set, true, 1).unwrap().unwrap();
        assert!(d1.active);
        assert_eq!(d1.set, set, "placements keep their order and every field");
        assert_eq!(db.bottle(b.id).unwrap().unwrap().charms, Some(set.clone()));
        assert_eq!(db.bottles().unwrap()[0].charms, Some(set.clone()));

        // A second active design takes over; only one is worn.
        let d2 = db.create_design(b.id, "Weekend", &CharmSet::default(), true, 2).unwrap().unwrap();
        let all = db.designs(b.id).unwrap();
        assert_eq!(all.iter().filter(|d| d.active).count(), 1);
        assert!(all.iter().find(|d| d.id == d2.id).unwrap().active);
        assert_eq!(db.bottle(b.id).unwrap().unwrap().charms, Some(CharmSet::default()));

        // Update, rename, switch.
        let mut less = set.clone();
        less.placements.pop();
        assert_eq!(db.update_design(d1.id, &less, 3).unwrap().unwrap().set, less);
        assert_eq!(db.rename_design(d1.id, "Daily", 4).unwrap().unwrap().name, "Daily");
        assert!(db.activate_design(b.id, Some(d1.id)).unwrap());
        assert_eq!(db.bottle(b.id).unwrap().unwrap().charms, Some(less.clone()));
        assert!(db.activate_design(b.id, None).unwrap());
        assert_eq!(db.bottle(b.id).unwrap().unwrap().charms, None);

        // Another bottle's design can't be worn.
        let other = db.create_bottle("B", &BottleSource::Sample("summit".into()), 500, 500, 5).unwrap();
        assert!(!db.activate_design(other.id, Some(d1.id)).unwrap());
        assert!(db.create_design(9999, "x", &set, true, 5).unwrap().is_none());

        // Deleting the worn design wears the most recently changed other one.
        db.activate_design(b.id, Some(d2.id)).unwrap();
        db.delete_design(d2.id).unwrap();
        assert_eq!(db.active_design(b.id).unwrap().unwrap().id, d1.id);

        // Deleting the bottle deletes its designs and charms.
        db.delete_bottle(b.id).unwrap();
        assert!(db.designs(b.id).unwrap().is_empty());
        let left: i64 =
            db.conn.query_row("SELECT COUNT(*) FROM bottle_equipped_charms", [], |r| r.get(0)).unwrap();
        assert_eq!(left, 0);
    }

    #[test]
    fn charms_are_granted_once() {
        let db = Db::in_memory().unwrap();
        assert!(db.grant_charm("berry", "consistency", 5).unwrap());
        assert!(!db.grant_charm("berry", "consistency", 9).unwrap());
        let got = db.user_charms().unwrap();
        assert_eq!(got.len(), 1);
        assert_eq!((got[0].unlocked_at, got[0].seen), (5, false), "the first grant stands");
        db.mark_charms_seen(&["berry".into(), "nope".into()]).unwrap();
        assert!(db.user_charms().unwrap()[0].seen);
    }

    #[test]
    fn designs_from_before_looks_still_load() {
        let db = Db::in_memory().unwrap();
        let b = db.create_bottle("Trail", &BottleSource::Sample("trail".into()), 750, 500, 0).unwrap();
        // As a v5 build wrote it: no look column in the insert.
        db.conn
            .execute(
                "INSERT INTO bottle_designs(bottle_id, name, points, active, created_at, updated_at) VALUES (?1, 'Old', '[]', 1, 0, 0)",
                [b.id],
            )
            .unwrap();
        let d = db.designs(b.id).unwrap().remove(0);
        assert_eq!(d.set.look, Look::default());
        // A corrupted look doesn't take the design down with it.
        db.conn.execute("UPDATE bottle_designs SET look = 'not json' WHERE id = ?1", [d.id]).unwrap();
        assert_eq!(db.design(d.id).unwrap().unwrap().set.look, Look::default());
    }

    #[test]
    fn charm_sets_are_sanitised() {
        let mut bad = charm("teddy", "neck_anchor", f32::NAN);
        bad.key = "nan".into();
        let mut big = charm("cloudy", "side_anchor", 0.0);
        big.scale = 9.0;
        let set = CharmSet {
            placements: vec![
                charm("droplet", "neck_anchor", 0.1),
                charm("droplet", "lid_anchor", 0.2),
                bad,
                big,
                charm("Bad id!", "neck_anchor", 0.0),
            ],
            points: (0..6)
                .map(|i| HookPoint { id: format!("p{i}"), label: " P ".into(), at: [0.1, 0.2, 0.3] })
                .collect(),
            look: Look {
                parts: vec![
                    PartLook { part: "body".into(), color: Some("#FFAA00".into()), finish: None },
                    PartLook { part: "body".into(), color: Some("#000000".into()), finish: None },
                    PartLook {
                        part: "cap".into(),
                        color: Some("red".into()),
                        finish: Some("bad finish!".into()),
                    },
                    PartLook { part: "lid".into(), color: None, finish: Some("matte".into()) },
                ],
                stickers: (0..20)
                    .map(|i| StickerPlacement {
                        key: format!("s{i}"),
                        sticker_id: "heart".into(),
                        angle: -1.0,
                        y: 3.0,
                        rotation: if i == 1 { f32::NAN } else { 0.0 },
                        size: 9.0,
                    })
                    .collect(),
            },
        }
        .sanitized();
        // Colours lower-cased, duplicates and junk dropped, parts with nothing left removed.
        assert_eq!(set.look.parts.len(), 2);
        assert_eq!(set.look.parts[0].color.as_deref(), Some("#ffaa00"));
        assert_eq!(
            (set.look.parts[1].part.as_str(), set.look.parts[1].finish.as_deref()),
            ("lid", Some("matte"))
        );
        assert_eq!(set.look.stickers.len(), crate::core::model::MAX_STICKERS);
        assert!(set.look.stickers.iter().all(|s| s.key != "s1"), "the NaN sticker is dropped");
        let st = &set.look.stickers[0];
        assert!((st.angle - (std::f32::consts::TAU - 1.0)).abs() < 1e-5 && st.y == 1.0 && st.size == 2.5);
        let keys: Vec<_> = set.placements.iter().map(|p| p.key.as_str()).collect();
        assert_eq!(keys, ["droplet", "cloudy"]);
        assert_eq!(set.placements[1].scale, 1.6);
        assert_eq!(set.points.len(), crate::core::model::MAX_HOOK_POINTS);
        assert_eq!(set.points[0].label, "P");
    }

    #[test]
    fn goal_overwrite() {
        let db = Db::in_memory().unwrap();
        db.record_goal("d", 1000, false).unwrap();
        db.record_goal("d", 2000, false).unwrap();
        db.insert_drink(1500, "water", 0, "d").unwrap();
        assert!(db.day_stats(9).unwrap()[0].met);
        db.record_goal("d", 2000, true).unwrap();
        assert!(!db.day_stats(9).unwrap()[0].met);
    }
}
