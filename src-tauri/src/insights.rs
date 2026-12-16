//! Hydration insights: period summaries, time-of-day patterns and plain-language
//! observations, computed from the drinks the user actually logged.
//!
//! Pure: callers pass drinks, per-day totals and "today"; nothing here touches
//! the database or the clock, so every rule is unit-tested.
//!
//! Counting rules (shared by every view so numbers always agree):
//! - A **tracked day** has at least one drink.
//! - A period's **counted days** are its past days since the first drink ever
//!   (days before someone started using Minums aren't held against them), plus
//!   today once something is logged. Future days never count.
//! - **Average intake** is per tracked day; **consistency** is tracked ÷ counted
//!   days; **goal rate** is goal days ÷ counted days, where today only counts
//!   once its goal is met (an unfinished day isn't a missed one).
//! - Times of day use the drink's local wall-clock time (DST-correct via
//!   chrono); days use the stored hydration day, which honours the
//!   day-start hour.
//!
//! Observations are only made from enough data (see the `MIN_*` constants), are
//! phrased as observations about logged drinks, and never as health advice.

use std::collections::{BTreeMap, HashMap};

use chrono::{DateTime, Datelike, Duration, Local, Months, NaiveDate, Timelike, Weekday};
use serde::{Deserialize, Serialize};

use crate::core::fmt_ml;
use crate::hydration::day_key;

/// One logged drink, as the insight rules need it.
#[derive(Debug, Clone)]
pub struct DrinkAt {
    pub at: DateTime<Local>,
    pub day: NaiveDate,
    pub ml: u32,
}

/// Total and goal for one hydration day (days without drinks are absent).
#[derive(Debug, Clone, Copy)]
pub struct DayTotal {
    pub ml: u32,
    pub drinks: u32,
    pub goal: u32,
}

// ── Output types (serialised for the UI, camelCase) ─────────────────────

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Period {
    Week,
    Month,
    /// Three months, in weeks.
    Quarter,
    /// Six months, in weeks.
    Half,
    /// Twelve months, in months.
    Year,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Tone {
    /// Something going well.
    Positive,
    /// A neutral fact.
    Info,
    /// A gentle pointer to a pattern worth knowing about.
    Nudge,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Insight {
    pub id: &'static str,
    pub tone: Tone,
    pub text: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum DayState {
    /// Before the first drink ever logged: not part of any average.
    Untracked,
    Past,
    Today,
    Future,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DayPoint {
    pub day: String,
    pub total_ml: u32,
    pub goal_ml: u32,
    pub drinks: u32,
    pub met: bool,
    pub state: DayState,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DayRef {
    pub day: String,
    pub total_ml: u32,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Summary {
    pub total_ml: u64,
    pub drinks: u32,
    /// Days that count towards rates (see the module docs).
    pub counted_days: u32,
    pub tracked_days: u32,
    pub goal_days: u32,
    /// Per tracked day; `None` without any.
    pub avg_ml: Option<u32>,
    /// Goal days ÷ counted days (today only once met), 0..1.
    pub goal_rate: Option<f64>,
    /// Tracked ÷ counted days, 0..1.
    pub consistency: Option<f64>,
    pub best: Option<DayRef>,
    /// Lowest *tracked* day; only with two or more tracked days.
    pub lowest: Option<DayRef>,
}

/// Intake in one clock hour.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HourStat {
    pub hour: u32,
    pub ml: u32,
    pub drinks: u32,
    /// Distinct days with a drink in this hour.
    pub days: u32,
}

/// One bar of the long-term view (a week or a month).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Bucket {
    pub start: String,
    pub end: String,
    pub summary: Summary,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PeriodReport {
    pub period: Period,
    pub start: String,
    pub end: String,
    pub today: String,
    /// Anchors for the neighbouring periods, when there is one to show.
    pub prev: Option<String>,
    pub next: Option<String>,
    /// Daily points (week and month views).
    pub days: Vec<DayPoint>,
    /// Weekly or monthly buckets (long-term views).
    pub buckets: Vec<Bucket>,
    pub summary: Summary,
    /// Intake by clock hour, starting at the day-start hour (week and month views).
    pub hours: Vec<HourStat>,
    pub insights: Vec<Insight>,
    /// No drink logged yet at all.
    pub empty: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Gap {
    pub from: i64,
    pub to: i64,
    pub minutes: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DayReport {
    pub day: String,
    pub today: String,
    pub state: DayState,
    pub total_ml: u32,
    pub goal_ml: u32,
    pub drinks: u32,
    pub met: bool,
    pub first_at: Option<i64>,
    pub last_at: Option<i64>,
    pub longest_gap: Option<Gap>,
    pub hours: Vec<HourStat>,
    /// Each drink's time and amount, for the day's strip.
    pub points: Vec<(i64, u32)>,
    pub prev: Option<String>,
    pub next: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Overview {
    pub empty: bool,
    pub first_day: Option<String>,
    pub total_ml: u64,
    pub drinks: u32,
    pub summary: Summary,
    pub current_streak: u32,
    pub longest_streak: u32,
    /// "morning" | "afternoon" | "evening" | "night", when the data shows one.
    pub steady_part: Option<&'static str>,
    /// "Your Hydration Patterns", from the last few weeks.
    pub patterns: Vec<Insight>,
    /// How many more tracked days until patterns appear (0 once they can).
    pub days_until_patterns: u32,
}

// ── Thresholds ───────────────────────────────────────────────────────────

/// Patterns look at this many days ending today.
pub const PATTERN_WINDOW: i64 = 28;
/// …and need at least this many tracked days and drinks in that window.
pub const MIN_PATTERN_DAYS: u32 = 7;
const MIN_PATTERN_DRINKS: usize = 15;
/// Typical first/last drink times need this many tracked days.
const MIN_TIME_DAYS: usize = 5;
/// An average gap needs this many gaps.
const MIN_GAPS: usize = 10;
/// Recent-vs-earlier comparisons need this many tracked days on each side.
const MIN_SIDE_DAYS: u32 = 4;

// ── Parts of the day ─────────────────────────────────────────────────────

/// Morning 05–12, afternoon 12–17, evening 17–22, night 22–05.
const PARTS: [(&str, u32, u32); 4] =
    [("morning", 5, 12), ("afternoon", 12, 17), ("evening", 17, 22), ("night", 22, 5)];

fn part_of(hour: u32) -> usize {
    PARTS
        .iter()
        .position(
            |&(_, from, to)| if from < to { (from..to).contains(&hour) } else { hour >= from || hour < to },
        )
        .unwrap_or(3)
}

// ── Small helpers ────────────────────────────────────────────────────────

fn ratio(n: u32, d: u32) -> Option<f64> {
    (d > 0).then(|| f64::from(n) / f64::from(d))
}

fn median(v: &mut [u32]) -> Option<u32> {
    if v.is_empty() {
        return None;
    }
    v.sort_unstable();
    let mid = v.len() / 2;
    Some(if v.len() % 2 == 0 { (v[mid - 1] + v[mid]) / 2 } else { v[mid] })
}

/// "08:30" from minutes since midnight.
fn hhmm(min: u32) -> String {
    let m = min % (24 * 60);
    format!("{:02}:{:02}", m / 60, m % 60)
}

/// "1 h 45 min", "40 min".
fn duration_text(min: u32) -> String {
    match (min / 60, min % 60) {
        (0, m) => format!("{m} min"),
        (h, 0) => format!("{h} h"),
        (h, m) => format!("{h} h {m} min"),
    }
}

fn plural(n: u32, one: &str, many: &str) -> String {
    format!("{n} {}", if n == 1 { one } else { many })
}

fn days_in(start: NaiveDate, end: NaiveDate) -> impl Iterator<Item = NaiveDate> {
    start.iter_days().take_while(move |d| *d <= end)
}

/// Monday of `d`'s week.
pub fn week_start(d: NaiveDate) -> NaiveDate {
    d - Duration::days(i64::from(d.weekday().num_days_from_monday()))
}

fn month_start(d: NaiveDate) -> NaiveDate {
    d.with_day(1).unwrap_or(d)
}

fn month_end(d: NaiveDate) -> NaiveDate {
    month_start(d) + Months::new(1) - Duration::days(1)
}

/// The days a period covers, for an anchor day inside it.
pub fn period_range(period: Period, anchor: NaiveDate) -> (NaiveDate, NaiveDate) {
    match period {
        Period::Week => {
            let s = week_start(anchor);
            (s, s + Duration::days(6))
        }
        Period::Month => (month_start(anchor), month_end(anchor)),
        Period::Quarter => (month_start(anchor) - Months::new(2), month_end(anchor)),
        Period::Half => (month_start(anchor) - Months::new(5), month_end(anchor)),
        Period::Year => (month_start(anchor) - Months::new(11), month_end(anchor)),
    }
}

/// The anchor for the period before or after this one.
fn shift(period: Period, anchor: NaiveDate, back: bool) -> NaiveDate {
    let months = match period {
        Period::Week => {
            return if back { anchor - Duration::days(7) } else { anchor + Duration::days(7) };
        }
        Period::Month => 1,
        Period::Quarter => 3,
        Period::Half => 6,
        Period::Year => 12,
    };
    let m = month_start(anchor);
    if back { m - Months::new(months) } else { m + Months::new(months) }
}

// ── Summaries ────────────────────────────────────────────────────────────

/// Summarise `[start, end]` from per-day totals.
pub fn summarise(
    totals: &HashMap<NaiveDate, DayTotal>,
    start: NaiveDate,
    end: NaiveDate,
    first: Option<NaiveDate>,
    today: NaiveDate,
) -> Summary {
    let mut s = Summary::default();
    let mut goal_den = 0u32;
    let mut best: Option<(NaiveDate, u32)> = None;
    let mut lowest: Option<(NaiveDate, u32)> = None;
    let Some(first) = first else { return s };
    for d in days_in(start.max(first), end.min(today)) {
        let t = totals.get(&d);
        let tracked = t.is_some_and(|t| t.drinks > 0);
        let met = t.is_some_and(|t| t.ml >= t.goal);
        if d < today || tracked {
            s.counted_days += 1;
        }
        if d < today || met {
            goal_den += 1;
        }
        let Some(t) = t.filter(|_| tracked) else { continue };
        s.tracked_days += 1;
        s.total_ml += u64::from(t.ml);
        s.drinks += t.drinks;
        if met {
            s.goal_days += 1;
        }
        if best.is_none_or(|(_, ml)| t.ml > ml) {
            best = Some((d, t.ml));
        }
        if lowest.is_none_or(|(_, ml)| t.ml < ml) {
            lowest = Some((d, t.ml));
        }
    }
    s.avg_ml = (s.tracked_days > 0).then(|| (s.total_ml / u64::from(s.tracked_days)) as u32);
    s.goal_rate = ratio(s.goal_days, goal_den);
    s.consistency = ratio(s.tracked_days, s.counted_days);
    s.best = best.map(|(d, ml)| DayRef { day: day_key(d), total_ml: ml });
    if s.tracked_days >= 2 {
        s.lowest = lowest.map(|(d, ml)| DayRef { day: day_key(d), total_ml: ml });
    }
    s
}

/// Intake per clock hour, listed from the day-start hour so a day reads left to right.
pub fn hours(drinks: &[DrinkAt], day_start_hour: u32) -> Vec<HourStat> {
    let mut ml = [0u32; 24];
    let mut n = [0u32; 24];
    let mut days: [Vec<NaiveDate>; 24] = Default::default();
    for d in drinks {
        let h = d.at.hour() as usize;
        ml[h] += d.ml;
        n[h] += 1;
        if !days[h].contains(&d.day) {
            days[h].push(d.day);
        }
    }
    (0..24)
        .map(|i| {
            let h = ((day_start_hour + i) % 24) as usize;
            HourStat { hour: h as u32, ml: ml[h], drinks: n[h], days: days[h].len() as u32 }
        })
        .collect()
}

/// Minutes since the day started (so 01:00 after a 04:00 day start sorts last).
fn rel_minute(t: DateTime<Local>, day_start_hour: u32) -> u32 {
    let m = t.hour() * 60 + t.minute();
    (m + 24 * 60 - day_start_hour * 60) % (24 * 60)
}

fn by_day(drinks: &[DrinkAt]) -> BTreeMap<NaiveDate, Vec<&DrinkAt>> {
    let mut m: BTreeMap<NaiveDate, Vec<&DrinkAt>> = BTreeMap::new();
    for d in drinks {
        m.entry(d.day).or_default().push(d);
    }
    for v in m.values_mut() {
        v.sort_by_key(|d| d.at);
    }
    m
}

/// Typical (median) first and last drink, as minutes since midnight.
fn typical_first_last(drinks: &[DrinkAt], day_start_hour: u32) -> Option<(u32, u32, usize)> {
    let days = by_day(drinks);
    let (mut firsts, mut lasts): (Vec<u32>, Vec<u32>) = days
        .values()
        .map(|v| (rel_minute(v[0].at, day_start_hour), rel_minute(v[v.len() - 1].at, day_start_hour)))
        .unzip();
    let n = firsts.len();
    let back = |m: u32| (m + day_start_hour * 60) % (24 * 60);
    Some((back(median(&mut firsts)?), back(median(&mut lasts)?), n))
}

/// Gaps between consecutive drinks of the same day: (start, minutes).
fn gaps(drinks: &[DrinkAt]) -> Vec<(DateTime<Local>, u32)> {
    by_day(drinks)
        .values()
        .flat_map(|v| v.windows(2).map(|w| (w[0].at, ((w[1].at - w[0].at).num_minutes().max(0)) as u32)))
        .collect()
}

/// For each part of the day: on how many tracked days there was a drink in it.
fn part_presence(drinks: &[DrinkAt]) -> ([u32; 4], u32) {
    let days = by_day(drinks);
    let mut p = [0u32; 4];
    for v in days.values() {
        let mut seen = [false; 4];
        for d in v {
            seen[part_of(d.at.hour())] = true;
        }
        for (i, s) in seen.iter().enumerate() {
            p[i] += u32::from(*s);
        }
    }
    (p, days.len() as u32)
}

// ── Reports ──────────────────────────────────────────────────────────────

pub struct Context<'a> {
    pub today: NaiveDate,
    /// First hydration day with a drink, ever.
    pub first: Option<NaiveDate>,
    pub day_start_hour: u32,
    pub default_goal: u32,
    pub totals: &'a HashMap<NaiveDate, DayTotal>,
}

impl Context<'_> {
    fn state(&self, d: NaiveDate) -> DayState {
        if d > self.today {
            DayState::Future
        } else if d == self.today {
            DayState::Today
        } else if self.first.is_none_or(|f| d < f) {
            DayState::Untracked
        } else {
            DayState::Past
        }
    }

    fn point(&self, d: NaiveDate) -> DayPoint {
        let t = self.totals.get(&d);
        let (ml, drinks, goal) = t.map_or((0, 0, self.default_goal), |t| (t.ml, t.drinks, t.goal));
        DayPoint {
            day: day_key(d),
            total_ml: ml,
            goal_ml: goal,
            drinks,
            met: drinks > 0 && ml >= goal,
            state: self.state(d),
        }
    }

    fn summary(&self, start: NaiveDate, end: NaiveDate) -> Summary {
        summarise(self.totals, start, end, self.first, self.today)
    }

    fn neighbours(
        &self,
        period: Period,
        anchor: NaiveDate,
        start: NaiveDate,
        end: NaiveDate,
    ) -> (Option<String>, Option<String>) {
        let prev = self.first.is_some_and(|f| f < start).then(|| day_key(shift(period, anchor, true)));
        let next = (end < self.today).then(|| day_key(shift(period, anchor, false)));
        (prev, next)
    }
}

/// A week or month (daily points + hours), or a longer stretch (buckets).
///
/// `drinks` must cover the period (week and month views) and, for the week
/// view's "earlier than usual" comparison, the three weeks before it.
pub fn period_report(ctx: &Context, period: Period, anchor: NaiveDate, drinks: &[DrinkAt]) -> PeriodReport {
    let (start, end) = period_range(period, anchor);
    let (prev, next) = ctx.neighbours(period, anchor, start, end);
    let summary = ctx.summary(start, end);
    let inside: Vec<DrinkAt> = drinks.iter().filter(|d| d.day >= start && d.day <= end).cloned().collect();

    let (days, buckets, hour_stats) = match period {
        Period::Week | Period::Month => (
            days_in(start, end).map(|d| ctx.point(d)).collect(),
            Vec::new(),
            hours(&inside, ctx.day_start_hour),
        ),
        Period::Quarter | Period::Half => {
            let mut b = Vec::new();
            let mut s = week_start(start);
            while s <= end {
                let (bs, be) = (s.max(start), (s + Duration::days(6)).min(end));
                b.push(Bucket { start: day_key(bs), end: day_key(be), summary: ctx.summary(bs, be) });
                s += Duration::days(7);
            }
            (Vec::new(), b, Vec::new())
        }
        Period::Year => {
            let mut b = Vec::new();
            let mut s = start;
            while s <= end {
                let be = month_end(s);
                b.push(Bucket { start: day_key(s), end: day_key(be), summary: ctx.summary(s, be) });
                s = be + Duration::days(1);
            }
            (Vec::new(), b, Vec::new())
        }
    };

    let insights = match period {
        Period::Week => week_insights(ctx, start, end, &summary, drinks),
        Period::Month => month_insights(ctx, start, &summary),
        _ => trend_insights(&buckets),
    };

    PeriodReport {
        period,
        start: day_key(start),
        end: day_key(end),
        today: day_key(ctx.today),
        prev,
        next,
        days,
        buckets,
        summary,
        hours: hour_stats,
        insights,
        empty: ctx.first.is_none(),
    }
}

fn this_or_that(ctx: &Context, start: NaiveDate, end: NaiveDate, this: &str, that: &str) -> String {
    if (start..=end).contains(&ctx.today) { this.into() } else { that.into() }
}

fn week_insights(
    ctx: &Context,
    start: NaiveDate,
    end: NaiveDate,
    s: &Summary,
    drinks: &[DrinkAt],
) -> Vec<Insight> {
    let mut out = Vec::new();
    let when = this_or_that(ctx, start, end, "this week", "that week");
    if s.goal_days > 0 {
        out.push(Insight {
            id: "week_goal_days",
            tone: Tone::Positive,
            text: format!("You reached your goal on {} {when}.", plural(s.goal_days, "day", "days")),
        });
    }
    // First drink earlier than in the three weeks before.
    let this_week: Vec<DrinkAt> = drinks.iter().filter(|d| d.day >= start && d.day <= end).cloned().collect();
    let before: Vec<DrinkAt> =
        drinks.iter().filter(|d| d.day >= start - Duration::days(21) && d.day < start).cloned().collect();
    if let (Some((now_first, _, n1)), Some((was_first, _, n0))) =
        (typical_first_last(&this_week, ctx.day_start_hour), typical_first_last(&before, ctx.day_start_hour))
    {
        let rel = |m: u32| (m + 24 * 60 - ctx.day_start_hour * 60) % (24 * 60);
        if n1 >= 3 && n0 >= 5 && rel(now_first) + 30 <= rel(was_first) {
            out.push(Insight {
                id: "week_earlier_start",
                tone: Tone::Positive,
                text: format!(
                    "You had your first drink earlier than usual {when}: around {} instead of {}.",
                    hhmm(now_first),
                    hhmm(was_first)
                ),
            });
        }
    }
    if s.counted_days >= 3 && s.tracked_days == s.counted_days {
        out.push(Insight {
            id: "week_every_day",
            tone: Tone::Positive,
            text: format!("You logged water on every day {when} so far."),
        });
    }
    out
}

fn month_insights(ctx: &Context, start: NaiveDate, s: &Summary) -> Vec<Insight> {
    let mut out = Vec::new();
    let when = this_or_that(ctx, start, month_end(start), "this month", "that month");
    if let Some(avg) = s.avg_ml.filter(|_| s.tracked_days >= 3) {
        out.push(Insight {
            id: "month_average",
            tone: Tone::Info,
            text: format!(
                "Your average daily intake {when} is {} ml, across {} you logged.",
                fmt_ml(avg),
                plural(s.tracked_days, "day", "days")
            ),
        });
    }
    if s.goal_days > 0 {
        out.push(Insight {
            id: "month_goal_days",
            tone: Tone::Positive,
            text: format!(
                "You reached your goal on {} of {} {when}.",
                s.goal_days,
                plural(s.counted_days, "day", "days")
            ),
        });
    }
    // Compared with the month before, when both have enough days.
    let prev_start = start - Months::new(1);
    let prev = ctx.summary(prev_start, month_end(prev_start));
    if let (Some(now), Some(was)) = (s.avg_ml, prev.avg_ml)
        && s.tracked_days >= 7
        && prev.tracked_days >= 7
        && f64::from(now) >= f64::from(was) * 1.05
    {
        out.push(Insight {
            id: "month_up",
            tone: Tone::Positive,
            text: format!("That's {} ml more per day than the month before.", fmt_ml(now - was)),
        });
    }
    out
}

fn trend_insights(buckets: &[Bucket]) -> Vec<Insight> {
    let mut out = Vec::new();
    let counted: Vec<&Summary> = buckets.iter().map(|b| &b.summary).filter(|s| s.counted_days > 0).collect();
    if counted.len() < 4 {
        return out;
    }
    let (early, late) = counted.split_at(counted.len() / 2);
    let agg = |side: &[&Summary]| {
        let (t, c, g): (u32, u32, u32) = side
            .iter()
            .fold((0, 0, 0), |(t, c, g), s| (t + s.tracked_days, c + s.counted_days, g + s.goal_days));
        (ratio(t, c), t, ratio(g, c))
    };
    let (Some(c0), t0, _) = agg(early) else { return out };
    let (Some(c1), t1, _) = agg(late) else { return out };
    if t0 >= MIN_SIDE_DAYS && t1 >= MIN_SIDE_DAYS {
        let pts = ((c1 - c0) * 100.0).round() as i32;
        if pts >= 10 {
            out.push(Insight {
                id: "trend_consistency_up",
                tone: Tone::Positive,
                text: format!(
                    "Your consistency is improving: you logged on {}% of days recently, up from {}% earlier in this period.",
                    (c1 * 100.0).round(),
                    (c0 * 100.0).round()
                ),
            });
        } else if pts <= -10 {
            out.push(Insight {
                id: "trend_consistency_down",
                tone: Tone::Nudge,
                text: format!(
                    "You've logged on fewer days recently ({}%) than earlier in this period ({}%).",
                    (c1 * 100.0).round(),
                    (c0 * 100.0).round()
                ),
            });
        }
    }
    out
}

/// One day in detail.
pub fn day_report(ctx: &Context, day: NaiveDate, drinks: &[DrinkAt]) -> DayReport {
    let mut ds: Vec<&DrinkAt> = drinks.iter().filter(|d| d.day == day).collect();
    ds.sort_by_key(|d| d.at);
    let p = ctx.point(day);
    let longest_gap =
        ds.windows(2).map(|w| (w[0].at, w[1].at)).max_by_key(|(a, b)| *b - *a).map(|(a, b)| Gap {
            from: a.timestamp_millis(),
            to: b.timestamp_millis(),
            minutes: (b - a).num_minutes().max(0) as u32,
        });
    let owned: Vec<DrinkAt> = ds.iter().map(|d| (*d).clone()).collect();
    DayReport {
        day: p.day,
        today: day_key(ctx.today),
        state: p.state,
        total_ml: p.total_ml,
        goal_ml: p.goal_ml,
        drinks: p.drinks,
        met: p.met,
        first_at: ds.first().map(|d| d.at.timestamp_millis()),
        last_at: ds.last().map(|d| d.at.timestamp_millis()),
        longest_gap,
        hours: hours(&owned, ctx.day_start_hour),
        points: ds.iter().map(|d| (d.at.timestamp_millis(), d.ml)).collect(),
        prev: ctx.first.is_some_and(|f| f < day).then(|| day_key(day - Duration::days(1))),
        next: (day < ctx.today).then(|| day_key(day + Duration::days(1))),
    }
}

/// All-time numbers plus "Your Hydration Patterns".
///
/// `recent` holds the drinks of the last `2 × PATTERN_WINDOW` days (the
/// earlier half is only used for "becoming more consistent" comparisons).
pub fn overview(ctx: &Context, streak: (u32, u32), recent: &[DrinkAt]) -> Overview {
    let summary = ctx.first.map(|f| ctx.summary(f, ctx.today)).unwrap_or_default();
    let window_start = ctx.today - Duration::days(PATTERN_WINDOW - 1);
    let window: Vec<DrinkAt> =
        recent.iter().filter(|d| d.day >= window_start && d.day <= ctx.today).cloned().collect();
    let tracked = by_day(&window).len() as u32;
    let enough = tracked >= MIN_PATTERN_DAYS && window.len() >= MIN_PATTERN_DRINKS;
    let patterns = if enough { patterns(ctx, &window, recent) } else { Vec::new() };
    let steady_part = enough.then(|| steadiest_part(&window)).flatten().map(|(i, _, _)| PARTS[i].0);
    Overview {
        empty: ctx.first.is_none(),
        first_day: ctx.first.map(day_key),
        total_ml: summary.total_ml,
        drinks: summary.drinks,
        summary,
        current_streak: streak.0,
        longest_streak: streak.1,
        steady_part,
        patterns,
        days_until_patterns: if enough { 0 } else { MIN_PATTERN_DAYS.saturating_sub(tracked).max(1) },
    }
}

/// The part of the day with a drink on the most tracked days: (part, days, of).
/// Only when it clearly leads: on 60%+ of days, and more often than any other part.
fn steadiest_part(window: &[DrinkAt]) -> Option<(usize, u32, u32)> {
    let (p, n) = part_presence(window);
    let (i, days) = p.iter().copied().enumerate().max_by_key(|&(i, d)| (d, std::cmp::Reverse(i)))?;
    let runner_up = p.iter().enumerate().filter(|&(j, _)| j != i).map(|(_, d)| *d).max().unwrap_or(0);
    (n > 0 && f64::from(days) / f64::from(n) >= 0.6 && days > runner_up).then_some((i, days, n))
}

fn patterns(ctx: &Context, window: &[DrinkAt], recent: &[DrinkAt]) -> Vec<Insight> {
    let mut out = Vec::new();

    // Busiest two-hour stretch by volume.
    let mut ml = [0u32; 24];
    let mut days_in_hour: [Vec<NaiveDate>; 24] = Default::default();
    for d in window {
        let h = d.at.hour() as usize;
        ml[h] += d.ml;
        if !days_in_hour[h].contains(&d.day) {
            days_in_hour[h].push(d.day);
        }
    }
    let total: u32 = ml.iter().sum();
    if let Some((h, sum)) =
        (0..24).map(|h| (h, ml[h] + ml[(h + 1) % 24])).max_by_key(|&(h, s)| (s, std::cmp::Reverse(h)))
    {
        let mut days = days_in_hour[h].clone();
        for d in &days_in_hour[(h + 1) % 24] {
            if !days.contains(d) {
                days.push(*d);
            }
        }
        if total > 0 && f64::from(sum) / f64::from(total) >= 0.2 && days.len() >= 3 {
            out.push(Insight {
                id: "peak_hours",
                tone: Tone::Info,
                text: format!(
                    "You usually drink the most water between {} and {}.",
                    hhmm(h as u32 * 60),
                    hhmm(((h as u32 + 2) % 24) * 60)
                ),
            });
        }
    }

    // The part of the day you drink in most reliably.
    if let Some((i, days, n)) = steadiest_part(window) {
        out.push(Insight {
            id: "steady_part",
            tone: Tone::Positive,
            text: format!(
                "Your hydration is most consistent in the {}: you drink then on {days} of {n} days you log.",
                PARTS[i].0
            ),
        });
    }

    // Typical first and last drink.
    if let Some((first, last, n)) = typical_first_last(window, ctx.day_start_hour)
        && n >= MIN_TIME_DAYS
    {
        out.push(Insight {
            id: "first_last",
            tone: Tone::Info,
            text: format!(
                "Your first drink is usually around {}, and your last around {}.",
                hhmm(first),
                hhmm(last)
            ),
        });
    }

    // Time between drinks, and where the long gaps are.
    let gs = gaps(window);
    if gs.len() >= MIN_GAPS {
        let avg = gs.iter().map(|g| g.1).sum::<u32>() / gs.len() as u32;
        out.push(Insight {
            id: "average_gap",
            tone: Tone::Info,
            text: format!("On average, there are {} between your drinks.", duration_text(avg)),
        });
        let mut by_part = [(0u32, 0u32); 4];
        for (at, m) in &gs {
            let p = &mut by_part[part_of(at.hour())];
            p.0 += m;
            p.1 += 1;
        }
        let worst = by_part
            .iter()
            .enumerate()
            .filter(|(_, (_, n))| *n >= 4)
            .map(|(i, (s, n))| (i, s / n))
            .max_by_key(|&(_, m)| m);
        if let Some((i, m)) = worst
            && f64::from(m) >= f64::from(avg) * 1.35
        {
            out.push(Insight {
                id: "long_gaps",
                tone: Tone::Nudge,
                text: format!(
                    "You tend to go longer between drinks in the {} (about {}).",
                    PARTS[i].0,
                    duration_text(m)
                ),
            });
        }
    }

    // Weekdays versus weekends, over the whole window (four of each weekend day).
    let first = ctx.first.unwrap_or(ctx.today);
    let start = (ctx.today - Duration::days(PATTERN_WINDOW - 1)).max(first);
    let (mut wd, mut wd_n, mut we, mut we_n) = (0u32, 0u32, 0u32, 0u32);
    for d in days_in(start, ctx.today - Duration::days(1)) {
        let tracked = ctx.totals.get(&d).is_some_and(|t| t.drinks > 0);
        if matches!(d.weekday(), Weekday::Sat | Weekday::Sun) {
            we_n += 1;
            we += u32::from(tracked);
        } else {
            wd_n += 1;
            wd += u32::from(tracked);
        }
    }
    if we_n >= 4
        && wd_n >= 10
        && let (Some(a), Some(b)) = (ratio(wd, wd_n), ratio(we, we_n))
    {
        if a - b >= 0.25 {
            out.push(Insight {
                id: "weekday_weekend",
                tone: Tone::Info,
                text: "You're more consistent on weekdays than at weekends.".into(),
            });
        } else if b - a >= 0.25 {
            out.push(Insight {
                id: "weekday_weekend",
                tone: Tone::Info,
                text: "You're more consistent at weekends than on weekdays.".into(),
            });
        }
    }

    // Recent two weeks versus the two before: is a part of the day changing?
    let split = ctx.today - Duration::days(13);
    let late: Vec<DrinkAt> =
        recent.iter().filter(|d| d.day >= split && d.day <= ctx.today).cloned().collect();
    let early: Vec<DrinkAt> =
        recent.iter().filter(|d| d.day >= split - Duration::days(14) && d.day < split).cloned().collect();
    let (p1, n1) = part_presence(&late);
    let (p0, n0) = part_presence(&early);
    if n1 >= MIN_SIDE_DAYS && n0 >= MIN_SIDE_DAYS {
        let change = |i: usize| f64::from(p1[i]) / f64::from(n1) - f64::from(p0[i]) / f64::from(n0);
        let (up_i, up) =
            (0..4).map(|i| (i, change(i))).fold((0, f64::MIN), |a, b| if b.1 > a.1 { b } else { a });
        let (down_i, down) =
            (0..4).map(|i| (i, change(i))).fold((0, f64::MAX), |a, b| if b.1 < a.1 { b } else { a });
        if up >= 0.2 {
            out.push(Insight {
                id: "part_improving",
                tone: Tone::Positive,
                text: format!("Your {} hydration habit is becoming more consistent.", PARTS[up_i].0),
            });
        }
        if down <= -0.2 {
            out.push(Insight {
                id: "part_slipping",
                tone: Tone::Nudge,
                text: format!(
                    "Your {} hydration has been less consistent over the last two weeks.",
                    PARTS[down_i].0
                ),
            });
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    fn date(s: &str) -> NaiveDate {
        NaiveDate::parse_from_str(s, "%Y-%m-%d").unwrap()
    }

    fn at(day: &str, h: u32, m: u32) -> DateTime<Local> {
        Local.from_local_datetime(&date(day).and_hms_opt(h, m, 0).unwrap()).earliest().unwrap()
    }

    fn drink(day: &str, h: u32, m: u32, ml: u32) -> DrinkAt {
        DrinkAt { at: at(day, h, m), day: date(day), ml }
    }

    fn totals(drinks: &[DrinkAt], goal: u32) -> HashMap<NaiveDate, DayTotal> {
        let mut t: HashMap<NaiveDate, DayTotal> = HashMap::new();
        for d in drinks {
            let e = t.entry(d.day).or_insert(DayTotal { ml: 0, drinks: 0, goal });
            e.ml += d.ml;
            e.drinks += 1;
        }
        t
    }

    fn ctx<'a>(today: &str, t: &'a HashMap<NaiveDate, DayTotal>) -> Context<'a> {
        Context {
            today: date(today),
            first: t.keys().min().copied(),
            day_start_hour: 4,
            default_goal: 2000,
            totals: t,
        }
    }

    #[test]
    fn ranges() {
        // 2026-12-16 is a Wednesday.
        assert_eq!(period_range(Period::Week, date("2026-12-16")), (date("2026-12-14"), date("2026-12-20")));
        assert_eq!(period_range(Period::Month, date("2026-02-10")), (date("2026-02-01"), date("2026-02-28")));
        assert_eq!(
            period_range(Period::Quarter, date("2026-12-16")),
            (date("2026-10-01"), date("2026-12-31"))
        );
        assert_eq!(period_range(Period::Year, date("2026-12-16")), (date("2026-01-01"), date("2026-12-31")));
        assert_eq!(shift(Period::Month, date("2026-03-31"), true), date("2026-02-01"));
    }

    #[test]
    fn summary_counts_only_since_first_drink_and_not_future() {
        let d = vec![drink("2026-12-14", 9, 0, 2000), drink("2026-12-16", 9, 0, 500)];
        let t = totals(&d, 2000);
        let c = ctx("2026-12-16", &t);
        let s = c.summary(date("2026-12-07"), date("2026-12-20"));
        // Counted: 14th, 15th (missed) and today (tracked); not the 7th–13th or the future.
        assert_eq!(s.counted_days, 3);
        assert_eq!(s.tracked_days, 2);
        assert_eq!(s.goal_days, 1);
        assert_eq!(s.avg_ml, Some(1250));
        // Today isn't met yet, so it isn't a missed goal: 1 of 2.
        assert_eq!(s.goal_rate, Some(0.5));
        assert!((s.consistency.unwrap() - 2.0 / 3.0).abs() < 1e-9);
        assert_eq!(s.best.unwrap().day, "2026-12-14");
        assert_eq!(s.lowest.unwrap().day, "2026-12-16");
    }

    #[test]
    fn empty_history_has_no_numbers() {
        let t = HashMap::new();
        let c = ctx("2026-12-16", &t);
        let s = c.summary(date("2026-12-01"), date("2026-12-31"));
        assert_eq!((s.counted_days, s.avg_ml, s.goal_rate, s.consistency), (0, None, None, None));
        let r = period_report(&c, Period::Month, date("2026-12-16"), &[]);
        assert!(r.empty && r.prev.is_none() && r.next.is_none() && r.insights.is_empty());
        let o = overview(&c, (0, 0), &[]);
        assert!(o.empty && o.patterns.is_empty());
        assert_eq!(o.days_until_patterns, MIN_PATTERN_DAYS);
    }

    #[test]
    fn single_tracked_day_has_no_lowest() {
        let d = vec![drink("2026-12-16", 9, 0, 500)];
        let t = totals(&d, 2000);
        let s = ctx("2026-12-16", &t).summary(date("2026-12-14"), date("2026-12-20"));
        assert!(s.lowest.is_none() && s.best.is_some());
    }

    #[test]
    fn week_report_days_and_navigation() {
        let d = vec![
            drink("2026-12-01", 9, 0, 2100),
            drink("2026-12-15", 9, 0, 2100),
            drink("2026-12-16", 13, 30, 300),
        ];
        let t = totals(&d, 2000);
        let c = ctx("2026-12-16", &t);
        let r = period_report(&c, Period::Week, date("2026-12-16"), &d);
        assert_eq!(r.days.len(), 7);
        assert_eq!(r.days[0].state, DayState::Past);
        assert_eq!(r.days[2].state, DayState::Today);
        assert_eq!(r.days[3].state, DayState::Future);
        assert!(r.days[1].met);
        assert_eq!(r.prev.as_deref(), Some("2026-12-09"));
        assert!(r.next.is_none());
        assert!(r.insights.iter().any(|i| i.id == "week_goal_days" && i.text.contains("1 day this week")));
        // Hours start at the day-start hour (04:00).
        assert_eq!(r.hours[0].hour, 4);
        assert_eq!(r.hours.iter().find(|h| h.hour == 13).unwrap().ml, 300);
    }

    #[test]
    fn month_view_before_first_drink_is_untracked() {
        let d = vec![drink("2026-12-10", 9, 0, 1000)];
        let t = totals(&d, 2000);
        let r = period_report(&ctx("2026-12-16", &t), Period::Month, date("2026-12-16"), &d);
        assert_eq!(r.days.len(), 31);
        assert_eq!(r.days[0].state, DayState::Untracked);
        assert_eq!(r.days[9].state, DayState::Past);
        assert_eq!(r.summary.counted_days, 6); // 10th–15th; today has nothing yet
        assert!(r.prev.is_none());
    }

    #[test]
    fn year_buckets_are_months() {
        let d = vec![drink("2026-03-03", 9, 0, 1000)];
        let t = totals(&d, 2000);
        let r = period_report(&ctx("2026-12-16", &t), Period::Year, date("2026-12-16"), &d);
        assert_eq!(r.buckets.len(), 12);
        assert_eq!(r.buckets[2].start, "2026-03-01");
        assert_eq!(r.buckets[2].summary.tracked_days, 1);
        assert_eq!(r.buckets[0].summary.counted_days, 0);
        let q = period_report(&ctx("2026-12-16", &t), Period::Quarter, date("2026-12-16"), &d);
        assert!(q.buckets.len() >= 13 && q.buckets.len() <= 14);
        assert_eq!(q.buckets[0].start, "2026-10-01");
    }

    #[test]
    fn day_report_gap_and_after_midnight_drink() {
        // Day starts at 04:00: a 01:00 drink belongs to the previous hydration day.
        let d = vec![
            drink("2026-12-15", 8, 0, 300),
            drink("2026-12-15", 12, 30, 300),
            drink("2026-12-15", 13, 0, 200),
        ];
        let mut late = drink("2026-12-16", 1, 0, 200);
        late.day = date("2026-12-15");
        let mut all = d.clone();
        all.push(late);
        let t = totals(&all, 2000);
        let r = day_report(&ctx("2026-12-16", &t), date("2026-12-15"), &all);
        assert_eq!(r.drinks, 4);
        assert_eq!(r.longest_gap.as_ref().unwrap().minutes, 12 * 60);
        assert_eq!(r.points.len(), 4);
        assert_eq!(r.last_at, Some(at("2026-12-16", 1, 0).timestamp_millis()));
        assert_eq!(r.next.as_deref(), Some("2026-12-16"));
    }

    /// Three weeks of mornings and early afternoons, with long gaps after lunch.
    fn routine(today: &str, days: i64) -> Vec<DrinkAt> {
        let t = date(today);
        let mut v = Vec::new();
        for i in 1..=days {
            let d = day_key(t - Duration::days(i));
            v.push(drink(&d, 8, 15, 300));
            v.push(drink(&d, 10, 0, 400));
            v.push(drink(&d, 11, 0, 400));
            v.push(drink(&d, 12, 30, 250));
            v.push(drink(&d, 17, 30, 250));
            v.push(drink(&d, 21, 0, 200));
        }
        v
    }

    #[test]
    fn patterns_from_a_routine() {
        let d = routine("2026-12-16", 21);
        let t = totals(&d, 2000);
        let o = overview(&ctx("2026-12-16", &t), (3, 9), &d);
        let ids: Vec<&str> = o.patterns.iter().map(|i| i.id).collect();
        assert!(ids.contains(&"peak_hours"), "{ids:?}");
        let peak = o.patterns.iter().find(|i| i.id == "peak_hours").unwrap();
        assert!(peak.text.contains("10:00 and 12:00"), "{}", peak.text);
        let fl = o.patterns.iter().find(|i| i.id == "first_last").unwrap();
        assert!(fl.text.contains("08:15") && fl.text.contains("21:00"), "{}", fl.text);
        let gap = o.patterns.iter().find(|i| i.id == "long_gaps").unwrap();
        assert!(gap.text.contains("afternoon"), "{}", gap.text);
        // Morning, afternoon and evening are equally regular: no "most consistent" claim.
        assert_eq!(o.steady_part, None);
        assert!(!ids.contains(&"steady_part"));
        assert_eq!(o.days_until_patterns, 0);
        assert_eq!((o.current_streak, o.longest_streak), (3, 9));
    }

    #[test]
    fn steadiest_part_needs_a_clear_lead() {
        let today = date("2026-12-16");
        let mut d = Vec::new();
        for i in 1..=10 {
            let k = day_key(today - Duration::days(i));
            d.push(drink(&k, 9, 0, 400));
            d.push(drink(&k, 9, 40, 300));
            if i % 2 == 0 {
                d.push(drink(&k, 15, 0, 400));
            }
        }
        let t = totals(&d, 2000);
        let o = overview(&ctx("2026-12-16", &t), (0, 0), &d);
        assert_eq!(o.steady_part, Some("morning"));
        let s = o.patterns.iter().find(|i| i.id == "steady_part").unwrap();
        assert!(s.text.contains("10 of 10 days"), "{}", s.text);
    }

    #[test]
    fn no_patterns_from_too_little_data() {
        let d = routine("2026-12-16", 4);
        let t = totals(&d, 2000);
        let o = overview(&ctx("2026-12-16", &t), (0, 0), &d);
        assert!(o.patterns.is_empty());
        assert_eq!(o.days_until_patterns, 3);
        assert!(o.steady_part.is_none());
    }

    #[test]
    fn weekdays_vs_weekends() {
        let today = date("2026-12-16");
        let mut d = Vec::new();
        for i in 1..=27 {
            let day = today - Duration::days(i);
            if !matches!(day.weekday(), Weekday::Sat | Weekday::Sun) {
                let k = day_key(day);
                d.push(drink(&k, 9, 0, 500));
                d.push(drink(&k, 14, 0, 500));
            }
        }
        let t = totals(&d, 2000);
        let o = overview(&ctx("2026-12-16", &t), (0, 0), &d);
        assert!(
            o.patterns.iter().any(
                |i| i.id == "weekday_weekend" && i.text.starts_with("You're more consistent on weekdays")
            )
        );
    }

    #[test]
    fn morning_becoming_more_consistent() {
        let today = date("2026-12-16");
        let mut d = Vec::new();
        for i in 1..=27 {
            let k = day_key(today - Duration::days(i));
            d.push(drink(&k, 14, 0, 500));
            d.push(drink(&k, 19, 0, 500));
            if i <= 13 {
                d.push(drink(&k, 8, 0, 300));
            }
        }
        let t = totals(&d, 2000);
        let o = overview(&ctx("2026-12-16", &t), (0, 0), &d);
        assert!(
            o.patterns.iter().any(|i| i.id == "part_improving" && i.text.contains("morning")),
            "{:?}",
            o.patterns
        );
    }

    #[test]
    fn earlier_first_drink_this_week() {
        let today = date("2026-12-16"); // Wednesday; week starts Monday the 14th
        let mut d = Vec::new();
        for i in 3..=23 {
            let k = day_key(today - Duration::days(i));
            d.push(drink(&k, 9, 30, 400));
        }
        for k in ["2026-12-14", "2026-12-15", "2026-12-16"] {
            d.push(drink(k, 7, 45, 400));
        }
        let t = totals(&d, 2000);
        let r = period_report(&ctx("2026-12-16", &t), Period::Week, today, &d);
        let i = r.insights.iter().find(|i| i.id == "week_earlier_start").expect("earlier start");
        assert!(i.text.contains("07:45") && i.text.contains("09:30"), "{}", i.text);
    }

    #[test]
    fn trend_consistency() {
        let today = date("2026-12-16");
        let mut d = Vec::new();
        // Oct–Nov: every third day; December: every day.
        for i in 1..=76 {
            let day = today - Duration::days(i);
            if day.month() == 12 || i % 3 == 0 {
                d.push(drink(&day_key(day), 9, 0, 500));
            }
        }
        let t = totals(&d, 2000);
        let r = period_report(&ctx("2026-12-16", &t), Period::Quarter, today, &d);
        assert!(r.insights.iter().any(|i| i.id == "trend_consistency_up"), "{:?}", r.insights);
    }

    #[test]
    fn helpers() {
        assert_eq!(duration_text(105), "1 h 45 min");
        assert_eq!(duration_text(40), "40 min");
        assert_eq!(duration_text(120), "2 h");
        assert_eq!(hhmm(8 * 60 + 5), "08:05");
        assert_eq!(part_of(4), 3);
        assert_eq!(part_of(5), 0);
        assert_eq!(part_of(12), 1);
        assert_eq!(part_of(22), 3);
        assert_eq!(median(&mut [3, 1, 2]), Some(2));
        assert_eq!(median(&mut []), None);
    }
}
