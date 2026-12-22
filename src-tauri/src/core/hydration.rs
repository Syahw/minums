//! Pure hydration domain logic: day keys, streaks, achievements and
//! suggested amounts. No I/O lives here, which keeps it trivially testable.

use std::collections::HashMap;

use chrono::{DateTime, Duration, Local, NaiveDate, Timelike};

use super::model::{DayStat, Streak};

/// The hydration "day" a moment belongs to. With `day_start_hour = 4`, a drink
/// at 01:30 still counts towards the previous day — handy for night owls.
pub fn day_of(t: DateTime<Local>, day_start_hour: u32) -> NaiveDate {
    (t - Duration::hours(i64::from(day_start_hour))).date_naive()
}

pub fn day_key(d: NaiveDate) -> String {
    d.format("%Y-%m-%d").to_string()
}

pub fn parse_day(s: &str) -> Option<NaiveDate> {
    NaiveDate::parse_from_str(s, "%Y-%m-%d").ok()
}

/// Compute the current and longest goal streak.
///
/// The current streak stays alive through *today* while today's goal is not
/// met yet — users shouldn't see their streak reset to 0 every morning.
pub fn compute_streak(stats: &[DayStat], today: NaiveDate) -> Streak {
    let met: HashMap<NaiveDate, bool> =
        stats.iter().filter_map(|s| parse_day(&s.day).map(|d| (d, s.met))).collect();
    let is_met = |d: NaiveDate| met.get(&d).copied().unwrap_or(false);

    let today_met = is_met(today);
    let mut cursor = if today_met { today } else { today - Duration::days(1) };
    let mut current = 0;
    while is_met(cursor) {
        current += 1;
        cursor -= Duration::days(1);
    }

    let mut days: Vec<NaiveDate> = met.iter().filter(|(_, m)| **m).map(|(d, _)| *d).collect();
    days.sort_unstable();
    let (mut longest, mut run) = (0u32, 0u32);
    let mut prev: Option<NaiveDate> = None;
    for d in days {
        run = match prev {
            Some(p) if d - p == Duration::days(1) => run + 1,
            _ => 1,
        };
        longest = longest.max(run);
        prev = Some(d);
    }

    Streak { current, longest: longest.max(current), today_met }
}

/// Achievement identifiers, in display order. Titles and artwork live in the UI.
pub const ACHIEVEMENTS: [&str; 11] = [
    "first_sip",
    "halfway",
    "hydration_hero",
    "early_bird",
    "steady_flow",
    "consistency",
    "water_warrior",
    "overflow",
    "fortnight",
    "monthly",
    "ocean",
];

/// The streak medals and the streak each needs (for showing progress toward them).
pub const STREAK_MEDALS: [(&str, u32); 4] =
    [("consistency", 3), ("water_warrior", 7), ("fortnight", 14), ("monthly", 30)];

#[derive(Debug, Clone, Default)]
pub struct AchievementInput {
    pub today_total_ml: u32,
    pub today_goal_ml: u32,
    pub today_drinks: u32,
    pub current_streak: u32,
    pub lifetime_ml: u64,
    pub lifetime_drinks: u32,
    /// Local hour of the drink that was just logged.
    pub drink_hour: Option<u32>,
}

/// Every achievement the given stats qualify for (already-unlocked ones included;
/// the caller filters).
pub fn qualifying_achievements(i: &AchievementInput) -> Vec<&'static str> {
    let pct =
        if i.today_goal_ml == 0 { 0.0 } else { f64::from(i.today_total_ml) / f64::from(i.today_goal_ml) };
    let mut out = Vec::new();
    if i.lifetime_drinks >= 1 {
        out.push("first_sip");
    }
    if pct >= 0.5 {
        out.push("halfway");
    }
    if pct >= 1.0 {
        out.push("hydration_hero");
    }
    if matches!(i.drink_hour, Some(h) if (5..9).contains(&h)) {
        out.push("early_bird");
    }
    if i.today_drinks >= 8 {
        out.push("steady_flow");
    }
    if i.current_streak >= 3 {
        out.push("consistency");
    }
    if i.current_streak >= 7 {
        out.push("water_warrior");
    }
    if pct >= 1.5 {
        out.push("overflow");
    }
    if i.current_streak >= 14 {
        out.push("fortnight");
    }
    if i.current_streak >= 30 {
        out.push("monthly");
    }
    if i.lifetime_ml >= 100_000 {
        out.push("ocean");
    }
    out
}

/// How much to drink at the next reminder so the goal is spread evenly across
/// the remaining active hours. Rounded to friendly 50 ml steps.
pub fn suggested_amount(remaining_ml: u32, minutes_left_in_window: u32, interval_min: u32) -> u32 {
    if remaining_ml == 0 {
        return 150;
    }
    let reminders_left = (minutes_left_in_window / interval_min.max(1)).max(1);
    let raw = remaining_ml / reminders_left;
    let rounded = ((raw + 25) / 50) * 50;
    rounded.clamp(100, 400).min(remaining_ml.max(100).div_ceil(50) * 50)
}

/// Minutes since local midnight.
pub fn minute_of_day(t: DateTime<Local>) -> u32 {
    t.hour() * 60 + t.minute()
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    fn stat(day: &str, met: bool) -> DayStat {
        DayStat { day: day.into(), total_ml: 0, goal_ml: 2000, drinks: 1, met }
    }

    fn d(s: &str) -> NaiveDate {
        parse_day(s).unwrap()
    }

    #[test]
    fn day_rolls_over_at_configured_hour() {
        let t = Local.with_ymd_and_hms(2026, 3, 10, 1, 30, 0).unwrap();
        assert_eq!(day_key(day_of(t, 0)), "2026-03-10");
        assert_eq!(day_key(day_of(t, 4)), "2026-03-09");
    }

    #[test]
    fn streak_survives_unfinished_today() {
        let stats = vec![stat("2026-03-07", true), stat("2026-03-08", true), stat("2026-03-09", true)];
        let s = compute_streak(&stats, d("2026-03-10"));
        assert_eq!(s.current, 3);
        assert!(!s.today_met);
    }

    #[test]
    fn streak_includes_today_when_met() {
        let stats = vec![stat("2026-03-09", true), stat("2026-03-10", true)];
        assert_eq!(compute_streak(&stats, d("2026-03-10")).current, 2);
    }

    #[test]
    fn streak_breaks_on_gap_and_tracks_longest() {
        let stats = vec![
            stat("2026-03-01", true),
            stat("2026-03-02", true),
            stat("2026-03-03", true),
            stat("2026-03-04", true),
            stat("2026-03-05", false),
            stat("2026-03-09", true),
        ];
        let s = compute_streak(&stats, d("2026-03-10"));
        assert_eq!(s.current, 1);
        assert_eq!(s.longest, 4);
    }

    #[test]
    fn missing_yesterday_resets_current() {
        let stats = vec![stat("2026-03-07", true), stat("2026-03-08", true)];
        assert_eq!(compute_streak(&stats, d("2026-03-10")).current, 0);
    }

    #[test]
    fn achievements_follow_progress() {
        let base = AchievementInput {
            today_total_ml: 1000,
            today_goal_ml: 2000,
            today_drinks: 4,
            lifetime_drinks: 4,
            lifetime_ml: 1000,
            ..Default::default()
        };
        let got = qualifying_achievements(&base);
        assert!(got.contains(&"first_sip") && got.contains(&"halfway"));
        assert!(!got.contains(&"hydration_hero"));

        let hero = AchievementInput { today_total_ml: 3000, current_streak: 7, ..base };
        let got = qualifying_achievements(&hero);
        for id in ["hydration_hero", "overflow", "consistency", "water_warrior"] {
            assert!(got.contains(&id), "{id}");
        }
        assert!(!got.contains(&"fortnight"));
        let month = qualifying_achievements(&AchievementInput { current_streak: 30, ..base.clone() });
        assert!(month.contains(&"monthly") && month.contains(&"fortnight"));
        let almost = qualifying_achievements(&AchievementInput { current_streak: 29, ..base });
        assert!(!almost.contains(&"monthly"));
    }

    #[test]
    fn early_bird_window() {
        let mk = |h| AchievementInput { drink_hour: Some(h), ..Default::default() };
        assert!(qualifying_achievements(&mk(7)).contains(&"early_bird"));
        assert!(!qualifying_achievements(&mk(9)).contains(&"early_bird"));
        assert!(!qualifying_achievements(&mk(2)).contains(&"early_bird"));
    }

    #[test]
    fn suggestion_is_friendly() {
        // 1500 ml left, 5 h left, every 45 min → 6 reminders → 250 ml.
        assert_eq!(suggested_amount(1500, 300, 45), 250);
        // Lots left late in the day is capped.
        assert_eq!(suggested_amount(2000, 30, 45), 400);
        // Almost done: never suggest more than what's left (rounded up).
        assert_eq!(suggested_amount(120, 600, 30), 100);
        assert_eq!(suggested_amount(230, 30, 30), 250);
        assert_eq!(suggested_amount(0, 600, 30), 150);
        assert_eq!(suggested_amount(3000, 900, 15), 100);
    }

    #[test]
    fn streak_medal_targets_match_the_rules() {
        for (id, n) in STREAK_MEDALS {
            let at = |current_streak| AchievementInput { current_streak, ..Default::default() };
            assert!(qualifying_achievements(&at(n)).contains(&id), "{id} at {n}");
            assert!(!qualifying_achievements(&at(n - 1)).contains(&id), "{id} below {n}");
        }
    }
}
