//! Shared data types that cross the Rust ⇄ UI boundary.
//!
//! Everything here is serialised as camelCase JSON so the TypeScript side
//! (`src/lib/types.ts`) can mirror it one-to-one.

use serde::{Deserialize, Serialize};

/// User preferences. Every field has a default so that settings written by an
/// older version of Minums always deserialise cleanly.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    // ── Hydration ───────────────────────────────────────────────
    pub daily_goal_ml: u32,
    /// Amount logged by the one-click "+" button on the compact island.
    pub quick_amount_ml: u32,
    /// Local hour (0–23) at which a new hydration day begins.
    pub day_start_hour: u32,

    // ── Reminders ───────────────────────────────────────────────
    pub reminders_enabled: bool,
    pub interval_min: u32,
    /// Active window, minutes since local midnight. `end < start` crosses midnight.
    pub active_start_min: u32,
    pub active_end_min: u32,
    /// Active weekdays, 0 = Monday … 6 = Sunday.
    pub active_days: Vec<u8>,
    pub quiet_enabled: bool,
    pub quiet_start_min: u32,
    pub quiet_end_min: u32,
    pub snooze_min: u32,
    pub pause_when_idle: bool,
    pub idle_threshold_min: u32,
    /// Also post a native OS notification (always done while the island is hidden).
    pub system_notifications: bool,
    /// Play a soft chime with each reminder.
    pub reminder_sound: bool,

    // ── Appearance & behaviour ──────────────────────────────────
    /// "dark" | "light" | "system"
    pub theme: String,
    pub show_countdown: bool,
    pub launch_at_login: bool,
    pub daily_summary: bool,
    /// Quietly look for new versions (the only network request Minums makes).
    pub auto_check_updates: bool,
    /// Show the bottle in use in 3D on the dashboard (off: a flat drawing).
    pub bottle_3d: bool,
    /// The companion living in the bottle: one of `PETS`, or "none".
    pub pet: String,
    /// The 3D bottle reflects the day: a dusk tint, December snow, a streak glow.
    pub moods: bool,
    /// Soft water sounds that follow the bottle.
    pub water_sounds: bool,
}

/// What a bottle can hold and a drink can be (`src/look/drinks.ts` draws them).
pub const DRINK_TYPES: &[&str] = &["water", "sparkling", "tea", "coffee", "juice"];
pub const PETS: &[&str] = &["none", "fish", "axolotl"];

/// A known drink type, or water.
pub fn drink_type(s: &str) -> &'static str {
    DRINK_TYPES.iter().find(|t| **t == s).copied().unwrap_or("water")
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            daily_goal_ml: 2000,
            quick_amount_ml: 250,
            day_start_hour: 0,
            reminders_enabled: true,
            interval_min: 45,
            active_start_min: 8 * 60,
            active_end_min: 22 * 60,
            active_days: (0..7).collect(),
            quiet_enabled: false,
            quiet_start_min: 12 * 60,
            quiet_end_min: 13 * 60,
            snooze_min: 10,
            pause_when_idle: true,
            idle_threshold_min: 5,
            system_notifications: false,
            reminder_sound: true,
            theme: "dark".into(),
            show_countdown: true,
            launch_at_login: false,
            daily_summary: true,
            auto_check_updates: true,
            bottle_3d: true,
            pet: "none".into(),
            moods: true,
            water_sounds: true,
        }
    }
}

impl Settings {
    /// Clamp user-provided values into sane ranges so a malformed settings
    /// payload can never wedge the scheduler (e.g. a 0-minute interval).
    pub fn sanitized(mut self) -> Self {
        self.daily_goal_ml = self.daily_goal_ml.clamp(250, 10_000);
        self.quick_amount_ml = self.quick_amount_ml.clamp(25, 2_000);
        self.day_start_hour = self.day_start_hour.min(23);
        self.interval_min = self.interval_min.clamp(5, 24 * 60);
        self.active_start_min = self.active_start_min.min(24 * 60 - 1);
        self.active_end_min = self.active_end_min.min(24 * 60 - 1);
        self.quiet_start_min = self.quiet_start_min.min(24 * 60 - 1);
        self.quiet_end_min = self.quiet_end_min.min(24 * 60 - 1);
        self.active_days.retain(|d| *d < 7);
        self.active_days.sort_unstable();
        self.active_days.dedup();
        self.snooze_min = self.snooze_min.clamp(1, 240);
        self.idle_threshold_min = self.idle_threshold_min.clamp(1, 120);
        if !matches!(self.theme.as_str(), "dark" | "light" | "system") {
            self.theme = "dark".into();
        }
        if !PETS.contains(&self.pet.as_str()) {
            self.pet = "none".into();
        }
        self
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Drink {
    pub id: i64,
    pub amount_ml: u32,
    pub drink_type: String,
    /// Unix epoch milliseconds.
    pub logged_at: i64,
    /// Hydration day key, `YYYY-MM-DD` (respects `day_start_hour`).
    pub day: String,
    /// The bottle this drink came from, if any, and how much it took from it
    /// (less than `amount_ml` when the bottle ran out).
    pub bottle_id: Option<i64>,
    pub bottle_ml: u32,
}

/// A bottle the user owns. Its contents are separate from daily intake.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Bottle {
    pub id: i64,
    pub name: String,
    /// sample | scan | import
    pub kind: String,
    pub sample_id: Option<String>,
    pub scan_id: Option<String>,
    /// For imports: file name under `<app data>/models/`. Not sent to the UI.
    #[serde(skip)]
    pub model_file: Option<String>,
    pub capacity_ml: u32,
    pub current_ml: u32,
    /// What's in it (`DRINK_TYPES`), and whether there's ice.
    pub drink_type: String,
    pub ice: bool,
    pub created_at: i64,
    pub updated_at: i64,
    /// The shape measured from its 3D model (scans and imports), for 2D drawings.
    pub profile: Option<BottleProfile>,
    /// The charm design it's wearing, if any.
    pub charms: Option<CharmSet>,
}

/// A bottle's lathe profile in normalised units: `[radius, height]` points,
/// bottom to top. `cavity` is where water may be drawn.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct BottleProfile {
    pub outline: Vec<[f32; 2]>,
    pub cavity: Vec<[f32; 2]>,
    /// The rotation that stood the model up when it was measured (quaternion x, y, z, w).
    #[serde(default)]
    pub orientation: Option<[f32; 4]>,
}

/// One charm hanging on a bottle. Positions are in the bottle's normalised
/// space (base at 0, height 1), so they survive a rebuilt model.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CharmPlacement {
    pub key: String,
    pub charm_id: String,
    pub anchor_id: String,
    pub position: [f32; 3],
    pub rotation: [f32; 3],
    pub scale: f32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub swing: Option<f32>,
}

/// A hook point the user placed on the bottle.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HookPoint {
    pub id: String,
    pub label: String,
    pub at: [f32; 3],
}

/// What a design puts on the bottle.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CharmSet {
    pub placements: Vec<CharmPlacement>,
    pub points: Vec<HookPoint>,
    /// Colours, finishes and stickers. Designs saved before v6 have none.
    #[serde(default)]
    pub look: Look,
}

/// How a design restyles the bottle itself.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Look {
    #[serde(default)]
    pub parts: Vec<PartLook>,
    #[serde(default)]
    pub stickers: Vec<StickerPlacement>,
}

/// A recoloured or refinished part (`body`, `cap`, …; which exist depends on the model).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PartLook {
    pub part: String,
    /// `#rrggbb`
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub finish: Option<String>,
}

/// A sticker on the bottle surface, in cylindrical bottle coordinates, so it
/// lands on the surface again whatever the model's exact geometry.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StickerPlacement {
    pub key: String,
    pub sticker_id: String,
    /// Angle round the bottle (rad) and height (0 = base, 1 = top).
    pub angle: f32,
    pub y: f32,
    /// Turn on the surface (rad).
    pub rotation: f32,
    /// 1 = standard size.
    pub size: f32,
}

pub const MAX_STICKERS: usize = 12;
pub const MAX_PART_LOOKS: usize = 8;

fn is_hex_color(s: &str) -> bool {
    s.len() == 7 && s.starts_with('#') && s[1..].bytes().all(|c| c.is_ascii_hexdigit())
}

impl Look {
    /// Drop anything malformed and clamp numbers into range.
    pub fn sanitized(self) -> Self {
        let mut parts: Vec<PartLook> = Vec::new();
        for mut p in self.parts {
            if !is_slug(&p.part) || parts.iter().any(|q| q.part == p.part) {
                continue;
            }
            p.color = p.color.filter(|c| is_hex_color(c)).map(|c| c.to_ascii_lowercase());
            p.finish = p.finish.filter(|f| is_slug(f));
            if p.color.is_none() && p.finish.is_none() {
                continue;
            }
            parts.push(p);
            if parts.len() == MAX_PART_LOOKS {
                break;
            }
        }
        let mut stickers: Vec<StickerPlacement> = Vec::new();
        for mut st in self.stickers {
            let ok = is_slug(&st.key)
                && is_slug(&st.sticker_id)
                && finite_in(&[st.angle, st.y, st.rotation, st.size], 100.0)
                && !stickers.iter().any(|q| q.key == st.key);
            if !ok {
                continue;
            }
            st.angle = st.angle.rem_euclid(std::f32::consts::TAU);
            st.rotation = st.rotation.rem_euclid(std::f32::consts::TAU);
            st.y = st.y.clamp(0.0, 1.0);
            st.size = st.size.clamp(0.4, 2.5);
            stickers.push(st);
            if stickers.len() == MAX_STICKERS {
                break;
            }
        }
        Self { parts, stickers }
    }
}

pub const MAX_CHARMS: usize = 6;
pub const MAX_HOOK_POINTS: usize = 4;

fn is_slug(s: &str) -> bool {
    !s.is_empty() && s.len() <= 40 && s.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'_' || c == b'-')
}

fn finite_in(v: &[f32], lim: f32) -> bool {
    v.iter().all(|x| x.is_finite() && x.abs() <= lim)
}

impl CharmSet {
    /// Drop anything malformed (bad ids, non-finite numbers, duplicates, too many) and clamp sizes.
    pub fn sanitized(self) -> Self {
        let mut points: Vec<HookPoint> = Vec::new();
        for mut p in self.points {
            if !is_slug(&p.id) || !finite_in(&p.at, 2.0) || points.iter().any(|q| q.id == p.id) {
                continue;
            }
            p.label = p.label.trim().chars().take(40).collect();
            points.push(p);
            if points.len() == MAX_HOOK_POINTS {
                break;
            }
        }
        let mut placements: Vec<CharmPlacement> = Vec::new();
        for mut c in self.placements {
            let ok = is_slug(&c.key)
                && is_slug(&c.charm_id)
                && is_slug(&c.anchor_id)
                && finite_in(&c.position, 2.0)
                && finite_in(&c.rotation, 7.0)
                && c.scale.is_finite()
                && !placements.iter().any(|q| q.key == c.key || q.charm_id == c.charm_id);
            if !ok {
                continue;
            }
            c.scale = c.scale.clamp(0.6, 1.6);
            c.swing = c.swing.filter(|s| s.is_finite()).map(|s| s.clamp(0.0, 1.5));
            placements.push(c);
            if placements.len() == MAX_CHARMS {
                break;
            }
        }
        Self { placements, points, look: self.look.sanitized() }
    }
}

/// A charm the user has earned.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UserCharm {
    pub charm_id: String,
    pub unlocked_at: i64,
    /// What earned it: an achievement id, or `challenge:…`, `dailies:…`, `collection:…`.
    pub achievement: String,
    /// False until the user has seen it in Bottle Studio ("New").
    pub seen: bool,
}

/// A saved charm design for a bottle. A bottle wears at most one (`active`).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CharmDesign {
    pub id: i64,
    pub bottle_id: i64,
    pub name: String,
    pub active: bool,
    #[serde(flatten)]
    pub set: CharmSet,
    pub created_at: i64,
    pub updated_at: i64,
}

impl BottleProfile {
    /// Keep only finite points in range, at most 128 of each.
    pub fn sanitized(mut self) -> Option<Self> {
        let ok = |p: &[f32; 2]| p.iter().all(|v| v.is_finite() && (0.0..=2.0).contains(v));
        for v in [&mut self.outline, &mut self.cavity] {
            v.retain(ok);
            v.truncate(128);
        }
        if self.orientation.is_some_and(|q| !q.iter().all(|v| v.is_finite() && v.abs() <= 1.0001)) {
            self.orientation = None;
        }
        (self.outline.len() >= 2).then_some(self)
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DayStat {
    pub day: String,
    pub total_ml: u32,
    pub goal_ml: u32,
    pub drinks: u32,
    pub met: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Today {
    pub day: String,
    pub goal_ml: u32,
    pub total_ml: u32,
    pub drinks: Vec<Drink>,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Streak {
    pub current: u32,
    pub longest: u32,
    pub today_met: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AchievementState {
    pub id: String,
    pub unlocked_at: Option<i64>,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Lifetime {
    pub total_ml: u64,
    pub drinks: u32,
    pub days_tracked: u32,
}

/// Coarse reminder status shown in the island and dashboard.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ReminderState {
    Disabled,
    Scheduled,
    Snoozed,
    Paused,
    OutsideHours,
    Quiet,
    Away,
    Due,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReminderStatus {
    pub state: ReminderState,
    /// When the next reminder is expected (already shifted into the active window).
    pub next_at: Option<i64>,
    pub paused_until: Option<i64>,
    pub snoozed_until: Option<i64>,
    /// A reminder fired and the user hasn't responded yet.
    pub pending: bool,
}

/// What this platform supports. The UI uses this to hide controls that don't
/// apply (for example autostart, updater and island settings on mobile).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Capabilities {
    pub island: bool,
    pub tray: bool,
    pub autostart: bool,
    pub updater: bool,
    /// Whether this platform has a 3D reconstruction provider compiled in
    /// (hardware/OS support is still checked at runtime via `recon_providers`).
    pub reconstruction: bool,
    pub idle_detection: bool,
    pub chime: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub today: Today,
    pub settings: Settings,
    pub reminder: ReminderStatus,
    pub streak: Streak,
    pub week: Vec<DayStat>,
    pub achievements: Vec<AchievementState>,
    pub lifetime: Lifetime,
    pub suggested_ml: u32,
    pub widget_hidden: bool,
    pub bottles: Vec<Bottle>,
    /// Charms the user has earned.
    pub charms: Vec<UserCharm>,
    /// Drinks are taken from this bottle unless logged as "not from my bottle".
    pub active_bottle_id: Option<i64>,
    pub platform: &'static str,
    pub capabilities: Capabilities,
    pub version: &'static str,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReminderPayload {
    pub title: String,
    pub body: String,
    pub suggested_ml: u32,
    pub kind: &'static str,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoggedPayload {
    pub drink: Drink,
    pub total_ml: u32,
    pub goal_ml: u32,
    /// True only on the log that crossed the goal.
    pub goal_reached: bool,
    pub unlocked: Vec<String>,
    /// Charms this drink earned (achievements, challenges, collections).
    pub charms: Vec<String>,
    /// Challenges this drink finished.
    pub challenges: Vec<FinishedChallenge>,
    pub streak: Streak,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DailySummary {
    pub day: String,
    pub total_ml: u32,
    pub goal_ml: u32,
    pub drinks: u32,
    pub met: bool,
    pub current_streak: u32,
    pub longest_streak: u32,
    pub is_today: bool,
}

pub const fn platform() -> &'static str {
    if cfg!(target_os = "macos") {
        "macos"
    } else if cfg!(target_os = "windows") {
        "windows"
    } else if cfg!(target_os = "ios") {
        "ios"
    } else if cfg!(target_os = "android") {
        "android"
    } else {
        "linux"
    }
}

pub const fn capabilities() -> Capabilities {
    let desktop = !cfg!(any(target_os = "android", target_os = "ios"));
    Capabilities {
        island: desktop,
        tray: desktop,
        autostart: desktop,
        updater: desktop,
        reconstruction: cfg!(target_os = "macos"),
        idle_detection: cfg!(any(target_os = "macos", target_os = "windows")),
        chime: cfg!(any(target_os = "macos", target_os = "windows")),
    }
}

// ── challenges, collections and rewards (see `challenges.rs`, `charms.rs`) ──

/// A challenge a drink just finished (for the island's celebration).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FinishedChallenge {
    pub id: String,
    pub title: String,
}

/// A challenge as the Awards tab shows it.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChallengeView {
    pub id: String,
    pub cadence: super::challenges::Cadence,
    pub title: String,
    pub description: String,
    pub progress: u32,
    pub target: u32,
    pub unit: super::challenges::Unit,
    /// First and last day of its period (inclusive).
    pub start: String,
    pub end: String,
    pub completed_at: Option<i64>,
    /// The charm it earns the first time, and whether it's already yours.
    pub reward: Option<String>,
    pub reward_owned: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SeasonView {
    pub id: String,
    pub name: String,
    pub blurb: String,
    pub start: String,
    pub end: String,
    /// Days left including today.
    pub days_left: u32,
    pub challenges: Vec<ChallengeView>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectionView {
    pub id: String,
    pub name: String,
    pub items: Vec<String>,
    pub owned: Vec<String>,
    pub reward: Option<String>,
    pub season: Option<String>,
    /// Seasonal and its season is over (owned items stay yours).
    pub closed: bool,
    pub completed_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompletionView {
    pub challenge: String,
    pub title: String,
    pub cadence: super::challenges::Cadence,
    pub period: String,
    pub completed_at: i64,
}

/// The weekly mystery: a surprise charm for drinking steadily.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MysteryView {
    pub challenge: ChallengeView,
    /// The charm this week's mystery turned out to be, once earned.
    pub charm: Option<String>,
    /// Mystery charms found so far, of how many.
    pub found: u32,
    pub total: u32,
}

/// Everything the Awards tab shows besides medals.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RewardsBoard {
    pub today: String,
    pub daily: Vec<ChallengeView>,
    pub weekly: Vec<ChallengeView>,
    pub monthly: Vec<ChallengeView>,
    pub mystery: MysteryView,
    pub seasons: Vec<SeasonView>,
    pub collections: Vec<CollectionView>,
    /// Most recent first.
    pub history: Vec<CompletionView>,
    /// Daily challenges finished in all.
    pub dailies_done: u32,
    /// Where each charm you don't have yet stands.
    pub charms: Vec<CharmStatus>,
}

/// Whether a locked charm can be earned now.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Availability {
    Open,
    /// Its season hasn't started yet.
    Upcoming,
    /// Its season is over: it can't be earned any more.
    Ended,
}

/// Progress toward a charm you don't have yet. `target` 1 means a yes/no goal.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CharmStatus {
    pub id: String,
    pub progress: u32,
    pub target: u32,
    pub unit: super::challenges::Unit,
    pub availability: Availability,
    /// The season it belongs to, and when that runs.
    pub season: Option<String>,
    pub season_start: Option<String>,
    pub season_end: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn desktop_capabilities_match_platform() {
        let caps = capabilities();
        let desktop = !cfg!(any(target_os = "android", target_os = "ios"));
        assert_eq!(caps.island, desktop);
        assert_eq!(caps.tray, desktop);
        assert_eq!(caps.autostart, desktop);
        assert_eq!(caps.updater, desktop);
        assert_eq!(caps.reconstruction, cfg!(target_os = "macos"));
        assert_eq!(caps.idle_detection, cfg!(any(target_os = "macos", target_os = "windows")));
        assert_eq!(caps.chime, cfg!(any(target_os = "macos", target_os = "windows")));
    }
}
