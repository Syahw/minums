//! SQLite persistence. A single connection lives inside `Core` (behind a mutex),
//! so there is no concurrent writer to worry about.

use std::path::Path;

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Serialize, de::DeserializeOwned};

use crate::model::{DayStat, Drink, Lifetime};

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
];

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

    pub fn insert_drink(
        &self,
        amount_ml: u32,
        drink_type: &str,
        logged_at: i64,
        day: &str,
    ) -> DbResult<Drink> {
        self.conn.execute(
            "INSERT INTO drinks(amount_ml, drink_type, logged_at, day) VALUES (?1, ?2, ?3, ?4)",
            params![amount_ml, drink_type, logged_at, day],
        )?;
        Ok(Drink {
            id: self.conn.last_insert_rowid(),
            amount_ml,
            drink_type: drink_type.into(),
            logged_at,
            day: day.into(),
        })
    }

    pub fn delete_drink(&self, id: i64) -> DbResult<bool> {
        Ok(self.conn.execute("DELETE FROM drinks WHERE id = ?1", [id])? > 0)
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
            "SELECT id, amount_ml, drink_type, logged_at, day FROM drinks
             WHERE day = ?1 ORDER BY logged_at ASC, id ASC",
        )?;
        let rows = stmt.query_map([day], |r| {
            Ok(Drink {
                id: r.get(0)?,
                amount_ml: r.get(1)?,
                drink_type: r.get(2)?,
                logged_at: r.get(3)?,
                day: r.get(4)?,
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
}

#[cfg(test)]
mod tests {
    use super::*;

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
