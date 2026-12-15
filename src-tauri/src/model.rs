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
    pub created_at: i64,
    pub updated_at: i64,
    /// The shape measured from its 3D model (scans and imports), for 2D drawings.
    pub profile: Option<BottleProfile>,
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
    /// Drinks are taken from this bottle unless logged as "not from my bottle".
    pub active_bottle_id: Option<i64>,
    pub platform: &'static str,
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
    } else {
        "linux"
    }
}
