//! Reminder scheduling as a pure state machine.
//!
//! The runtime (`runtime.rs`) calls [`tick`] every few seconds with the wall
//! clock and the platform idle time; this module decides *whether* to remind.
//! Keeping it free of I/O lets us unit-test tricky cases such as quiet hours,
//! windows that cross midnight, sleep/wake and "user is away".

use chrono::{DateTime, Datelike, Duration, Local, TimeZone};
use serde::{Deserialize, Serialize};

use crate::hydration::minute_of_day;
use crate::model::{ReminderState, ReminderStatus, Settings};

/// Persisted scheduler state (epoch milliseconds throughout).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SchedState {
    pub next_due_at: Option<i64>,
    /// Last moment the timer was reset: a drink, a dismissal or a fired reminder.
    pub last_reset_at: Option<i64>,
    pub snoozed_until: Option<i64>,
    /// `Some(i64::MAX)` pauses until manually resumed.
    pub paused_until: Option<i64>,
    pub pending: bool,
    pub away_since: Option<i64>,
    pub welcome_back: bool,
}

/// Grace period after launch / wake before a reminder may fire.
pub const SETTLE_MS: i64 = 2 * 60_000;
/// After the user returns from being away, wait this long before reminding.
pub const RETURN_GRACE_MS: i64 = 45_000;
/// After resuming from a manual pause, remind no later than this.
pub const RESUME_MAX_MS: i64 = 10 * 60_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Gate {
    Open,
    OutsideHours,
    DayOff,
    Quiet,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TickAction {
    None,
    Fire { welcome_back: bool },
}

fn ms(t: DateTime<Local>) -> i64 {
    t.timestamp_millis()
}

pub fn local(ms: i64) -> DateTime<Local> {
    Local.timestamp_millis_opt(ms).single().unwrap_or_else(Local::now)
}

/// Is `m` inside `[start, end)`? `start == end` means "all day"; `end < start`
/// wraps past midnight.
pub fn in_range(m: u32, start: u32, end: u32) -> bool {
    match start.cmp(&end) {
        std::cmp::Ordering::Equal => true,
        std::cmp::Ordering::Less => m >= start && m < end,
        std::cmp::Ordering::Greater => m >= start || m < end,
    }
}

/// Whether reminders are allowed at `t`.
pub fn gate(t: DateTime<Local>, s: &Settings) -> Gate {
    let m = minute_of_day(t);
    if !in_range(m, s.active_start_min, s.active_end_min) {
        return Gate::OutsideHours;
    }
    // A window crossing midnight belongs to the weekday on which it started.
    let mut weekday = t.weekday().num_days_from_monday() as u8;
    if s.active_end_min < s.active_start_min && m < s.active_end_min {
        weekday = (weekday + 6) % 7;
    }
    if !s.active_days.contains(&weekday) {
        return Gate::DayOff;
    }
    if s.quiet_enabled
        && s.quiet_start_min != s.quiet_end_min
        && in_range(m, s.quiet_start_min, s.quiet_end_min)
    {
        return Gate::Quiet;
    }
    Gate::Open
}

/// The first moment at or after `t` when reminders are allowed (minute precision),
/// or `None` if the schedule never opens (e.g. no active days).
pub fn next_open_at(t: DateTime<Local>, s: &Settings) -> Option<DateTime<Local>> {
    if gate(t, s) == Gate::Open {
        return Some(t);
    }
    if s.active_days.is_empty() {
        return None;
    }
    let start = t - Duration::seconds(i64::from(t.timestamp() as u32 % 60));
    (1..=8 * 24 * 60).map(|i| start + Duration::minutes(i)).find(|c| gate(*c, s) == Gate::Open)
}

/// Minutes from `t` until the current active window closes (0 when closed).
pub fn minutes_left_in_window(t: DateTime<Local>, s: &Settings) -> u32 {
    if gate(t, s) == Gate::OutsideHours {
        return 0;
    }
    let m = minute_of_day(t);
    if s.active_start_min == s.active_end_min {
        return 24 * 60 - m;
    }
    (s.active_end_min + 24 * 60 - m) % (24 * 60)
}

fn interval_ms(s: &Settings) -> i64 {
    i64::from(s.interval_min.max(1)) * 60_000
}

/// Advance the state machine. Returns whether a reminder should fire now.
pub fn tick(st: &mut SchedState, s: &Settings, now: DateTime<Local>, idle_secs: Option<u64>) -> TickAction {
    let now_ms = ms(now);
    if !s.reminders_enabled {
        return TickAction::None;
    }

    if let Some(until) = st.paused_until {
        if now_ms < until {
            return TickAction::None;
        }
        // Pause expired on its own.
        st.paused_until = None;
        st.next_due_at = Some(now_ms + interval_ms(s).min(RESUME_MAX_MS));
    }

    if st.snoozed_until.is_some_and(|u| now_ms >= u) {
        st.snoozed_until = None;
    }

    let due = *st.next_due_at.get_or_insert(now_ms + interval_ms(s));
    if now_ms < due {
        return TickAction::None;
    }

    if gate(now, s) != Gate::Open {
        // Defer to the moment the schedule opens again — never remind outside it.
        st.next_due_at = next_open_at(now, s).map(ms);
        return TickAction::None;
    }

    let idle = idle_secs.unwrap_or(0);
    if s.pause_when_idle && idle >= u64::from(s.idle_threshold_min) * 60 {
        st.away_since.get_or_insert(now_ms);
        return TickAction::None;
    }
    if st.away_since.take().is_some() {
        // The user just came back: give them a moment before nudging.
        st.next_due_at = Some(now_ms + RETURN_GRACE_MS);
        st.welcome_back = true;
        return TickAction::None;
    }

    st.pending = true;
    st.snoozed_until = None;
    st.last_reset_at = Some(now_ms);
    st.next_due_at = Some(now_ms + interval_ms(s));
    TickAction::Fire { welcome_back: std::mem::take(&mut st.welcome_back) }
}

/// A drink was logged, or the user said they already drank.
pub fn on_hydrated(st: &mut SchedState, s: &Settings, now_ms: i64) {
    st.pending = false;
    st.snoozed_until = None;
    st.away_since = None;
    st.welcome_back = false;
    st.last_reset_at = Some(now_ms);
    if st.paused_until.is_none() {
        st.next_due_at = Some(now_ms + interval_ms(s));
    }
}

pub fn on_snooze(st: &mut SchedState, minutes: u32, now_ms: i64) {
    let until = now_ms + i64::from(minutes.max(1)) * 60_000;
    st.pending = false;
    st.snoozed_until = Some(until);
    st.next_due_at = Some(until);
}

pub fn on_pause(st: &mut SchedState, minutes: Option<u32>, now_ms: i64) {
    st.pending = false;
    st.snoozed_until = None;
    st.paused_until = Some(match minutes {
        Some(m) => now_ms + i64::from(m) * 60_000,
        None => i64::MAX,
    });
}

pub fn on_resume(st: &mut SchedState, s: &Settings, now_ms: i64) {
    st.paused_until = None;
    st.next_due_at = Some(now_ms + interval_ms(s).min(RESUME_MAX_MS));
}

/// Re-plan after the schedule settings changed.
pub fn on_settings_changed(st: &mut SchedState, old: &Settings, new: &Settings, now_ms: i64) {
    if new.reminders_enabled && !old.reminders_enabled {
        st.next_due_at = Some(now_ms + interval_ms(new));
        st.pending = false;
        return;
    }
    if new.interval_min != old.interval_min {
        let base = st.last_reset_at.unwrap_or(now_ms);
        st.next_due_at = Some((base + interval_ms(new)).max(now_ms + 60_000));
    }
}

/// Called on launch and after the machine wakes from sleep. Never fires a
/// backlog of missed reminders; instead lets the user settle in first.
pub fn on_resume_from_gap(st: &mut SchedState, now_ms: i64, gap_ms: i64) {
    st.pending = false;
    st.away_since = None;
    st.welcome_back = gap_ms >= 30 * 60_000;
    if st.snoozed_until.is_some_and(|u| u <= now_ms) {
        st.snoozed_until = None;
    }
    match st.next_due_at {
        Some(due) if due >= now_ms + SETTLE_MS => {}
        _ => st.next_due_at = Some(now_ms + SETTLE_MS),
    }
}

/// Status for display. `next_at` is shifted forward into the active window.
pub fn status(st: &SchedState, s: &Settings, now: DateTime<Local>) -> ReminderStatus {
    let now_ms = ms(now);
    let mut out = ReminderStatus {
        state: ReminderState::Scheduled,
        next_at: None,
        paused_until: st.paused_until.filter(|u| *u > now_ms),
        snoozed_until: st.snoozed_until.filter(|u| *u > now_ms),
        pending: st.pending,
    };
    if !s.reminders_enabled {
        out.state = ReminderState::Disabled;
        out.pending = false;
        return out;
    }
    if out.paused_until.is_some() {
        out.state = ReminderState::Paused;
        out.pending = false;
        return out;
    }
    let due = st.next_due_at.unwrap_or(now_ms + interval_ms(s)).max(now_ms);
    out.next_at = next_open_at(local(due), s).map(ms);
    out.state = if st.pending {
        ReminderState::Due
    } else if st.away_since.is_some() {
        ReminderState::Away
    } else if out.snoozed_until.is_some() {
        ReminderState::Snoozed
    } else {
        match gate(now, s) {
            Gate::Open => ReminderState::Scheduled,
            Gate::Quiet => ReminderState::Quiet,
            Gate::OutsideHours | Gate::DayOff => ReminderState::OutsideHours,
        }
    };
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(h: u32, m: u32) -> DateTime<Local> {
        // 2026-03-11 is a Wednesday.
        Local.with_ymd_and_hms(2026, 3, 11, h, m, 0).unwrap()
    }

    fn settings() -> Settings {
        Settings { interval_min: 30, ..Settings::default() }
    }

    #[test]
    fn range_wraps_midnight() {
        assert!(in_range(23 * 60, 22 * 60, 2 * 60));
        assert!(in_range(60, 22 * 60, 2 * 60));
        assert!(!in_range(12 * 60, 22 * 60, 2 * 60));
        assert!(in_range(5, 0, 0));
    }

    #[test]
    fn fires_once_per_interval() {
        let s = settings();
        let mut st = SchedState::default();
        assert_eq!(tick(&mut st, &s, at(9, 0), Some(0)), TickAction::None);
        assert_eq!(st.next_due_at, Some(ms(at(9, 30))));
        assert_eq!(tick(&mut st, &s, at(9, 29), Some(0)), TickAction::None);
        assert_eq!(tick(&mut st, &s, at(9, 30), Some(0)), TickAction::Fire { welcome_back: false });
        // No duplicate on the next tick.
        assert_eq!(tick(&mut st, &s, at(9, 30), Some(0)), TickAction::None);
        assert!(st.pending);
        assert_eq!(st.next_due_at, Some(ms(at(10, 0))));
    }

    #[test]
    fn never_fires_outside_active_hours() {
        let s = settings();
        let mut st = SchedState { next_due_at: Some(ms(at(22, 10))), ..Default::default() };
        assert_eq!(tick(&mut st, &s, at(22, 10), Some(0)), TickAction::None);
        // Deferred to 08:00 the next morning.
        let next = local(st.next_due_at.unwrap());
        assert_eq!(minute_of_day(next), 8 * 60);
        assert_eq!(next.date_naive(), at(0, 0).date_naive() + Duration::days(1));
    }

    #[test]
    fn respects_quiet_hours() {
        let s = Settings { quiet_enabled: true, ..settings() };
        let mut st = SchedState { next_due_at: Some(ms(at(12, 15))), ..Default::default() };
        assert_eq!(tick(&mut st, &s, at(12, 15), Some(0)), TickAction::None);
        assert_eq!(st.next_due_at, Some(ms(at(13, 0))));
        assert_eq!(status(&st, &s, at(12, 20)).state, ReminderState::Quiet);
    }

    #[test]
    fn skips_inactive_weekdays() {
        // Wednesday is index 2.
        let s = Settings { active_days: vec![0, 1, 3, 4], ..settings() };
        assert_eq!(gate(at(10, 0), &s), Gate::DayOff);
        let next = next_open_at(at(10, 0), &s).unwrap();
        assert_eq!(next.weekday().num_days_from_monday(), 3);
        assert_eq!(minute_of_day(next), 8 * 60);
    }

    #[test]
    fn holds_while_away_then_waits_after_return() {
        let s = settings();
        let mut st = SchedState { next_due_at: Some(ms(at(10, 0))), ..Default::default() };
        assert_eq!(tick(&mut st, &s, at(10, 0), Some(600)), TickAction::None);
        assert!(st.away_since.is_some());
        assert_eq!(status(&st, &s, at(10, 1)).state, ReminderState::Away);
        // User is back: no instant ambush.
        assert_eq!(tick(&mut st, &s, at(10, 20), Some(2)), TickAction::None);
        assert_eq!(st.next_due_at, Some(ms(at(10, 20)) + RETURN_GRACE_MS));
        let later = at(10, 21);
        assert_eq!(tick(&mut st, &s, later, Some(5)), TickAction::Fire { welcome_back: true });
    }

    #[test]
    fn idle_ignored_when_disabled() {
        let s = Settings { pause_when_idle: false, ..settings() };
        let mut st = SchedState { next_due_at: Some(ms(at(10, 0))), ..Default::default() };
        assert!(matches!(tick(&mut st, &s, at(10, 0), Some(9999)), TickAction::Fire { .. }));
    }

    #[test]
    fn drinking_resets_the_timer() {
        let s = settings();
        let mut st = SchedState { pending: true, next_due_at: Some(ms(at(10, 0))), ..Default::default() };
        on_hydrated(&mut st, &s, ms(at(10, 5)));
        assert!(!st.pending);
        assert_eq!(st.next_due_at, Some(ms(at(10, 35))));
    }

    #[test]
    fn snooze_and_pause() {
        let s = settings();
        let mut st = SchedState::default();
        on_snooze(&mut st, 10, ms(at(10, 0)));
        assert_eq!(status(&st, &s, at(10, 1)).state, ReminderState::Snoozed);
        assert_eq!(tick(&mut st, &s, at(10, 9), Some(0)), TickAction::None);
        assert!(matches!(tick(&mut st, &s, at(10, 10), Some(0)), TickAction::Fire { .. }));

        on_pause(&mut st, Some(60), ms(at(10, 11)));
        assert_eq!(status(&st, &s, at(10, 30)).state, ReminderState::Paused);
        assert_eq!(tick(&mut st, &s, at(11, 0), Some(0)), TickAction::None);
        // Pause expires on its own and the next reminder comes soon after.
        assert_eq!(tick(&mut st, &s, at(11, 11), Some(0)), TickAction::None);
        assert!(st.paused_until.is_none());
        assert_eq!(st.next_due_at, Some(ms(at(11, 21))));

        on_pause(&mut st, None, ms(at(11, 30)));
        assert_eq!(tick(&mut st, &s, at(23, 59), Some(0)), TickAction::None);
        on_resume(&mut st, &s, ms(at(12, 0)));
        assert_eq!(status(&st, &s, at(12, 0)).state, ReminderState::Scheduled);
    }

    #[test]
    fn no_backlog_after_sleep() {
        let s = settings();
        let mut st = SchedState { next_due_at: Some(ms(at(9, 0))), pending: true, ..Default::default() };
        on_resume_from_gap(&mut st, ms(at(14, 0)), 5 * 3600 * 1000);
        assert!(!st.pending);
        assert!(st.welcome_back);
        assert_eq!(tick(&mut st, &s, at(14, 1), Some(0)), TickAction::None);
        assert_eq!(tick(&mut st, &s, at(14, 2), Some(0)), TickAction::Fire { welcome_back: true });
    }

    #[test]
    fn interval_change_replans_from_last_reset() {
        let old = settings();
        let new = Settings { interval_min: 15, ..old.clone() };
        let mut st = SchedState {
            last_reset_at: Some(ms(at(10, 0))),
            next_due_at: Some(ms(at(10, 30))),
            ..Default::default()
        };
        on_settings_changed(&mut st, &old, &new, ms(at(10, 5)));
        assert_eq!(st.next_due_at, Some(ms(at(10, 15))));
        // Never in the past.
        on_settings_changed(&mut st, &new, &Settings { interval_min: 5, ..new.clone() }, ms(at(10, 20)));
        assert_eq!(st.next_due_at, Some(ms(at(10, 21))));
    }

    #[test]
    fn status_shifts_next_into_window() {
        let s = settings();
        let st = SchedState { next_due_at: Some(ms(at(21, 50))), ..Default::default() };
        let stat = status(&st, &s, at(23, 0));
        assert_eq!(stat.state, ReminderState::OutsideHours);
        assert_eq!(minute_of_day(local(stat.next_at.unwrap())), 8 * 60);
    }

    #[test]
    fn disabled_never_fires() {
        let s = Settings { reminders_enabled: false, ..settings() };
        let mut st = SchedState { next_due_at: Some(0), ..Default::default() };
        assert_eq!(tick(&mut st, &s, at(10, 0), Some(0)), TickAction::None);
        assert_eq!(status(&st, &s, at(10, 0)).state, ReminderState::Disabled);
    }

    #[test]
    fn minutes_left() {
        let s = settings();
        assert_eq!(minutes_left_in_window(at(20, 0), &s), 120);
        assert_eq!(minutes_left_in_window(at(23, 0), &s), 0);
    }
}
