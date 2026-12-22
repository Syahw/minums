//! Challenges: daily, weekly, monthly and seasonal goals, measured from the
//! drinks you actually logged. Pure (no database, no Tauri): `Core` gathers
//! the period's days and drinks, this module says how far along each
//! challenge is. Completions are recorded by the caller, once per challenge
//! and period, so a reward can never be granted twice.
//!
//! Everything is configuration: the challenge pool, the seasons and their
//! dates. Days are hydration days (local time, honouring `day_start_hour`),
//! so a season that ends on 28 February ends at the user's own rollover on
//! that date, wherever they are.

use std::collections::HashMap;

use chrono::{Datelike, Duration, NaiveDate};
use serde::Serialize;

use super::insights::week_start;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Cadence {
    Daily,
    Weekly,
    Monthly,
    Season,
}

/// What a challenge measures over its period.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Metric {
    /// Millilitres against the day's goal (target = that goal).
    DayGoal,
    /// Drinks logged.
    Drinks(u32),
    /// Different clock hours with a drink.
    Hours(u32),
    /// Any drink before this hour (local, 0–23).
    DrinkBefore(u32),
    /// This share (%) of the day's goal before this hour.
    ShareBy { pct: u32, hour: u32 },
    /// Days the goal was met.
    GoalDays(u32),
    /// Days with drinks in at least this many different clock hours: how
    /// drinking is spread, never how much.
    SteadyDays { days: u32, hours: u32 },
    /// Days with at least one drink.
    TrackedDays(u32),
    /// Millilitres in the period.
    Volume(u32),
    /// Daily challenges finished in the period.
    Dailies(u32),
}

/// Units the UI shows progress in.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Unit {
    Ml,
    Drinks,
    Hours,
    Days,
    Challenges,
    /// Charms in a collection.
    Charms,
}

#[derive(Debug, Clone, Copy)]
pub struct ChallengeDef {
    pub id: &'static str,
    pub cadence: Cadence,
    pub title: &'static str,
    pub description: &'static str,
    pub metric: Metric,
}

const fn def(
    id: &'static str,
    cadence: Cadence,
    title: &'static str,
    description: &'static str,
    metric: Metric,
) -> ChallengeDef {
    ChallengeDef { id, cadence, title, description, metric }
}

/// The daily pool. Each day shows `DAILY_COUNT` of these, picked from the date.
pub const DAILY_POOL: [ChallengeDef; 6] = [
    def("d_goal", Cadence::Daily, "Goal getter", "Reach your daily goal.", Metric::DayGoal),
    def("d_morning", Cadence::Daily, "Morning sip", "Log a drink before 10:00.", Metric::DrinkBefore(10)),
    def("d_steady", Cadence::Daily, "Steady sipper", "Log 6 drinks today.", Metric::Drinks(6)),
    def("d_spread", Cadence::Daily, "Spread it out", "Drink in 4 different hours today.", Metric::Hours(4)),
    def(
        "d_half_noon",
        Cadence::Daily,
        "Halfway by lunch",
        "Reach half your goal by 13:00.",
        Metric::ShareBy { pct: 50, hour: 13 },
    ),
    def(
        "d_early_most",
        Cadence::Daily,
        "Ahead of the day",
        "Reach 75% of your goal by 17:00.",
        Metric::ShareBy { pct: 75, hour: 17 },
    ),
];
pub const DAILY_COUNT: usize = 3;

pub const WEEKLY: [ChallengeDef; 3] = [
    def(
        "w_goal5",
        Cadence::Weekly,
        "Five-goal week",
        "Reach your goal on 5 days this week.",
        Metric::GoalDays(5),
    ),
    def(
        "w_every_day",
        Cadence::Weekly,
        "Every single day",
        "Log a drink on all 7 days this week.",
        Metric::TrackedDays(7),
    ),
    def(
        "w_dailies5",
        Cadence::Weekly,
        "Challenge chaser",
        "Finish 5 daily challenges this week.",
        Metric::Dailies(5),
    ),
];

/// The weekly mystery: earns a surprise charm (see `charms::due`) for drinking
/// steadily. It is measured in hours and days so that more water never helps.
pub const MYSTERY: ChallengeDef = def(
    "w_mystery",
    Cadence::Weekly,
    "Mystery charm",
    "Sip in 4 different hours on 5 days this week.",
    Metric::SteadyDays { days: 5, hours: 4 },
);

pub const MONTHLY: [ChallengeDef; 3] = [
    def(
        "m_goal20",
        Cadence::Monthly,
        "Twenty goals",
        "Reach your goal on 20 days this month.",
        Metric::GoalDays(20),
    ),
    def("m_volume", Cadence::Monthly, "Forty litres", "Drink 40 litres this month.", Metric::Volume(40_000)),
    def(
        "m_dailies20",
        Cadence::Monthly,
        "Daily devotion",
        "Finish 20 daily challenges this month.",
        Metric::Dailies(20),
    ),
];

/// A limited-time season. Dates are inclusive hydration days.
#[derive(Debug, Clone, Copy)]
pub struct SeasonDef {
    pub id: &'static str,
    pub name: &'static str,
    pub blurb: &'static str,
    pub start: (i32, u32, u32),
    pub end: (i32, u32, u32),
    pub challenges: &'static [ChallengeDef],
}

impl SeasonDef {
    pub fn range(&self) -> (NaiveDate, NaiveDate) {
        let d =
            |(y, m, d): (i32, u32, u32)| NaiveDate::from_ymd_opt(y, m, d).expect("season dates are valid");
        (d(self.start), d(self.end))
    }
}

pub const SEASONS: [SeasonDef; 1] = [SeasonDef {
    id: "winter-2026",
    name: "Winter Sips",
    blurb: "Stay warm and hydrated through the cold months.",
    start: (2026, 12, 1),
    end: (2027, 2, 28),
    challenges: &[
        def(
            "s_winter_goal",
            Cadence::Season,
            "Warm and watered",
            "Reach your goal on 15 days during Winter Sips.",
            Metric::GoalDays(15),
        ),
        def(
            "s_winter_days",
            Cadence::Season,
            "Snow day sipper",
            "Log drinks on 30 days during Winter Sips.",
            Metric::TrackedDays(30),
        ),
    ],
}];

/// Every challenge, for looking one up by id.
pub fn all() -> impl Iterator<Item = &'static ChallengeDef> {
    DAILY_POOL
        .iter()
        .chain(WEEKLY.iter())
        .chain(std::iter::once(&MYSTERY))
        .chain(MONTHLY.iter())
        .chain(SEASONS.iter().flat_map(|s| s.challenges.iter()))
}

pub fn by_id(id: &str) -> Option<&'static ChallengeDef> {
    all().find(|c| c.id == id)
}

/// The seasons running on `day`.
pub fn active_seasons(day: NaiveDate) -> impl Iterator<Item = &'static SeasonDef> {
    SEASONS.iter().filter(move |s| {
        let (a, b) = s.range();
        a <= day && day <= b
    })
}

pub fn season_of(challenge: &str) -> Option<&'static SeasonDef> {
    SEASONS.iter().find(|s| s.challenges.iter().any(|c| c.id == challenge))
}

/// Today's daily challenges: the same for everyone on the same date, different from day to day.
pub fn dailies_for(day: NaiveDate) -> Vec<&'static ChallengeDef> {
    // A small deterministic shuffle seeded by the date (FNV-1a over the day number).
    let mut seed: u64 = 0xcbf2_9ce4_8422_2325;
    for b in day.num_days_from_ce().to_le_bytes() {
        seed ^= u64::from(b);
        seed = seed.wrapping_mul(0x0100_0000_01b3);
    }
    let mut idx: Vec<usize> = (0..DAILY_POOL.len()).collect();
    for i in (1..idx.len()).rev() {
        seed ^= seed >> 33;
        seed = seed.wrapping_mul(0xff51_afd7_ed55_8ccd);
        seed ^= seed >> 29;
        let j = (seed % (i as u64 + 1)) as usize;
        idx.swap(i, j);
    }
    let mut picked: Vec<usize> = idx.into_iter().take(DAILY_COUNT).collect();
    picked.sort_unstable();
    picked.into_iter().map(|i| &DAILY_POOL[i]).collect()
}

/// The period a challenge runs over, containing `day`, and its key for records.
pub fn period(c: &ChallengeDef, day: NaiveDate) -> (NaiveDate, NaiveDate, String) {
    match c.cadence {
        Cadence::Daily => (day, day, day_key(day)),
        Cadence::Weekly => {
            let s = week_start(day);
            (s, s + Duration::days(6), day_key(s))
        }
        Cadence::Monthly => {
            let s = day.with_day(1).unwrap_or(day);
            let next = if s.month() == 12 {
                NaiveDate::from_ymd_opt(s.year() + 1, 1, 1)
            } else {
                NaiveDate::from_ymd_opt(s.year(), s.month() + 1, 1)
            }
            .unwrap_or(s);
            (s, next - Duration::days(1), format!("{:04}-{:02}", s.year(), s.month()))
        }
        Cadence::Season => {
            let s = season_of(c.id).expect("season challenges belong to a season");
            let (a, b) = s.range();
            (a, b, s.id.to_string())
        }
    }
}

fn day_key(d: NaiveDate) -> String {
    d.format("%Y-%m-%d").to_string()
}

/// One day's totals.
#[derive(Debug, Clone, Copy, Default)]
pub struct Day {
    pub ml: u32,
    pub drinks: u32,
    pub goal: u32,
}

/// A drink: its hydration day, local clock hour and amount.
#[derive(Debug, Clone, Copy)]
pub struct Sip {
    pub day: NaiveDate,
    pub hour: u32,
    pub ml: u32,
}

/// What progress is measured from.
pub struct Data<'a> {
    pub days: &'a HashMap<NaiveDate, Day>,
    /// This week's drinks (only needed by metrics about hours).
    pub sips: &'a [Sip],
    /// Daily challenges finished, by the day they were for.
    pub dailies_done: &'a [NaiveDate],
    /// The goal for days without a record yet (today before the first drink).
    pub default_goal: u32,
    pub today: NaiveDate,
}

/// Progress towards a challenge over `[from, to]` (clipped to today).
pub fn progress(c: &ChallengeDef, from: NaiveDate, to: NaiveDate, data: &Data) -> (u32, u32, Unit) {
    let to = to.min(data.today);
    let days = || data.days.iter().filter(move |(d, _)| **d >= from && **d <= to).map(|(_, v)| *v);
    let goal_of = |d: NaiveDate| data.days.get(&d).map_or(data.default_goal, |x| x.goal).max(1);
    let sips = || data.sips.iter().filter(move |s| s.day >= from && s.day <= to);
    match c.metric {
        Metric::DayGoal => {
            let ml = days().map(|d| d.ml).sum();
            (ml, goal_of(from), Unit::Ml)
        }
        Metric::Drinks(n) => (days().map(|d| d.drinks).sum(), n, Unit::Drinks),
        Metric::Hours(n) => {
            let mut hours: Vec<u32> = sips().map(|s| s.hour).collect();
            hours.sort_unstable();
            hours.dedup();
            (hours.len() as u32, n, Unit::Hours)
        }
        Metric::DrinkBefore(h) => {
            (u32::from(sips().any(|s| (EARLIEST_HOUR..h).contains(&s.hour))), 1, Unit::Drinks)
        }
        Metric::ShareBy { pct, hour } => {
            let target = (goal_of(from) * pct).div_ceil(100);
            let ml = sips().filter(|s| (EARLIEST_HOUR..hour).contains(&s.hour)).map(|s| s.ml).sum();
            (ml, target, Unit::Ml)
        }
        Metric::GoalDays(n) => (days().filter(|d| d.ml >= d.goal.max(1)).count() as u32, n, Unit::Days),
        Metric::SteadyDays { days: n, hours } => {
            let mut slots: Vec<(NaiveDate, u32)> = sips().map(|s| (s.day, s.hour)).collect();
            slots.sort_unstable();
            slots.dedup();
            let steady = slots.chunk_by(|a, b| a.0 == b.0).filter(|day| day.len() >= hours as usize);
            (steady.count() as u32, n, Unit::Days)
        }
        Metric::TrackedDays(n) => (days().filter(|d| d.drinks > 0).count() as u32, n, Unit::Days),
        Metric::Volume(ml) => (days().map(|d| d.ml).sum(), ml, Unit::Ml),
        Metric::Dailies(n) => (
            data.dailies_done.iter().filter(|d| **d >= from && **d <= to).count() as u32,
            n,
            Unit::Challenges,
        ),
    }
}

/// Hours are wall-clock. Drinks in the small hours (before 4:00, on a late
/// rollover) belong to the night before, never to "the morning".
const EARLIEST_HOUR: u32 = 4;

/// The challenges running on `today`, with each one's period.
pub fn running(today: NaiveDate) -> Vec<(&'static ChallengeDef, NaiveDate, NaiveDate, String)> {
    let mut out = Vec::new();
    let mut add = |c: &'static ChallengeDef| {
        let (a, b, key) = period(c, today);
        out.push((c, a, b, key));
    };
    dailies_for(today).into_iter().for_each(&mut add);
    WEEKLY.iter().for_each(&mut add);
    add(&MYSTERY);
    MONTHLY.iter().for_each(&mut add);
    active_seasons(today).flat_map(|s| s.challenges.iter()).for_each(&mut add);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn d(s: &str) -> NaiveDate {
        NaiveDate::parse_from_str(s, "%Y-%m-%d").unwrap()
    }

    #[test]
    fn ids_are_unique_and_tidy() {
        let ids: Vec<_> = all().map(|c| c.id).collect();
        let mut sorted = ids.clone();
        sorted.sort_unstable();
        sorted.dedup();
        assert_eq!(sorted.len(), ids.len(), "duplicate challenge id");
        for id in ids {
            assert!(id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_'), "{id}");
        }
    }

    #[test]
    fn dailies_are_deterministic_and_vary() {
        let a = dailies_for(d("2026-12-16"));
        assert_eq!(a.len(), DAILY_COUNT);
        assert_eq!(
            a.iter().map(|c| c.id).collect::<Vec<_>>(),
            dailies_for(d("2026-12-16")).iter().map(|c| c.id).collect::<Vec<_>>()
        );
        let mut distinct = std::collections::HashSet::new();
        let mut seen = std::collections::HashSet::new();
        for i in 0..30 {
            let day = d("2026-12-01") + Duration::days(i);
            let ids: Vec<_> = dailies_for(day).iter().map(|c| c.id).collect();
            let mut u = ids.clone();
            u.dedup();
            assert_eq!(u.len(), DAILY_COUNT, "no repeats within a day");
            seen.extend(ids.iter().copied());
            distinct.insert(ids);
        }
        assert!(distinct.len() > 5, "the mix changes from day to day");
        assert_eq!(seen.len(), DAILY_POOL.len(), "every daily comes up in a month");
    }

    #[test]
    fn known_picks_for_the_preview_copy() {
        // `src/lib/mockRewards.test.ts` expects the same picks.
        let ids = |day: &str| dailies_for(d(day)).iter().map(|c| c.id).collect::<Vec<_>>().join(",");
        assert_eq!(ids("2026-12-16"), "d_steady,d_spread,d_half_noon");
        assert_eq!(ids("2027-01-01"), "d_goal,d_steady,d_early_most");
        assert_eq!(d("1970-01-01").num_days_from_ce(), 719_163);
    }

    #[test]
    fn periods_line_up_with_the_calendar() {
        let wed = d("2026-12-16");
        let (a, b, k) = period(&WEEKLY[0], wed);
        assert_eq!((a, b, k.as_str()), (d("2026-12-14"), d("2026-12-20"), "2026-12-14"));
        let (a, b, k) = period(&MONTHLY[0], wed);
        assert_eq!((a, b, k.as_str()), (d("2026-12-01"), d("2026-12-31"), "2026-12"));
        let (a, b, k) = period(&MONTHLY[0], d("2027-02-10"));
        assert_eq!((a, b, k.as_str()), (d("2027-02-01"), d("2027-02-28"), "2027-02"));
        let (a, b, k) = period(&SEASONS[0].challenges[0], wed);
        assert_eq!((a, b, k.as_str()), (d("2026-12-01"), d("2027-02-28"), "winter-2026"));
    }

    #[test]
    fn seasons_run_between_their_dates() {
        assert_eq!(active_seasons(d("2026-11-30")).count(), 0);
        assert_eq!(active_seasons(d("2026-12-01")).count(), 1);
        assert_eq!(active_seasons(d("2027-02-28")).count(), 1);
        assert_eq!(active_seasons(d("2027-03-01")).count(), 0);
        let on = running(d("2026-12-16"));
        assert!(on.iter().any(|(c, ..)| c.id == "s_winter_goal"));
        assert!(!running(d("2027-03-02")).iter().any(|(c, ..)| c.cadence == Cadence::Season));
    }

    #[test]
    fn progress_is_measured_from_real_days_and_drinks() {
        let today = d("2026-12-16");
        let mut days = HashMap::new();
        days.insert(d("2026-12-14"), Day { ml: 2000, drinks: 6, goal: 2000 });
        days.insert(d("2026-12-15"), Day { ml: 900, drinks: 3, goal: 2000 });
        days.insert(today, Day { ml: 1200, drinks: 4, goal: 2000 });
        let sips = [
            Sip { day: today, hour: 2, ml: 300 }, // after midnight: not "morning"
            Sip { day: today, hour: 8, ml: 300 },
            Sip { day: today, hour: 11, ml: 300 },
            Sip { day: today, hour: 15, ml: 300 },
        ];
        let dailies = [d("2026-12-14"), d("2026-12-15"), d("2026-12-15")];
        let data = Data { days: &days, sips: &sips, dailies_done: &dailies, default_goal: 2000, today };
        let get = |id: &str| {
            let c = by_id(id).unwrap();
            let (a, b, _) = period(c, today);
            progress(c, a, b, &data)
        };
        assert_eq!(get("d_goal"), (1200, 2000, Unit::Ml));
        assert_eq!(get("d_morning"), (1, 1, Unit::Drinks));
        assert_eq!(get("d_steady"), (4, 6, Unit::Drinks));
        assert_eq!(get("d_spread"), (4, 4, Unit::Hours));
        assert_eq!(get("d_half_noon"), (600, 1000, Unit::Ml));
        assert_eq!(get("w_goal5"), (1, 5, Unit::Days));
        assert_eq!(get("w_every_day"), (3, 7, Unit::Days));
        assert_eq!(get("w_dailies5"), (3, 5, Unit::Challenges));
        assert_eq!(get("m_volume"), (4100, 40_000, Unit::Ml));
        assert_eq!(get("s_winter_days"), (3, 30, Unit::Days));
    }

    #[test]
    fn the_future_never_counts() {
        let today = d("2026-12-16");
        let mut days = HashMap::new();
        days.insert(d("2026-12-18"), Day { ml: 3000, drinks: 9, goal: 2000 });
        let data = Data { days: &days, sips: &[], dailies_done: &[], default_goal: 2000, today };
        let (a, b, _) = period(&WEEKLY[0], today);
        assert_eq!(progress(&WEEKLY[0], a, b, &data).0, 0);
    }
}
