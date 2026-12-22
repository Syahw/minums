//! `Core` ties persistence, hydration logic and the scheduler together.
//! It knows nothing about windows or Tauri, so it is tested end-to-end
//! against an in-memory database.

use std::collections::HashMap;

use chrono::{DateTime, Duration, Local, NaiveDate, TimeZone, Timelike};

use super::challenges::{self, Cadence};
use super::charms::{self, Earned};
use super::db::{BottleSource, Db, DbResult};
use super::hydration::{self, AchievementInput, day_key, day_of};
use super::insights;
use super::messages::{Context, MessagePicker};
use super::model::{drink_type as drink_type_of, *};
use super::scheduler::{self, Gate, SchedState, TickAction};

const K_SETTINGS: &str = "settings";
const K_SCHED: &str = "scheduler";
const K_LAST_ALIVE: &str = "lastAlive";
const K_LAST_SUMMARY: &str = "lastSummaryDay";
const K_ACTIVE_BOTTLE: &str = "activeBottle";

/// Idle seconds after which a "focus session" is considered over.
const FOCUS_BREAK_SECS: u64 = 5 * 60;
const FOCUS_LONG_MS: i64 = 90 * 60_000;

#[derive(Debug, Default)]
pub struct TickOutcome {
    pub reminder: Option<ReminderPayload>,
    pub summary: Option<DailySummary>,
    pub day_changed: bool,
    /// Status or day changed; the UI should get a fresh snapshot.
    pub dirty: bool,
}

pub struct Core {
    pub db: Db,
    pub settings: Settings,
    pub sched: SchedState,
    picker: MessagePicker,
    /// `Some(i64::MAX)` hides the island until shown manually.
    pub widget_hidden_until: Option<i64>,
    active_since: Option<i64>,
    last_seen_day: String,
    last_summary_day: Option<String>,
    last_alive_saved: i64,
    last_status: Option<ReminderStatus>,
}

/// Bottle names: trimmed, at most 60 characters, never empty.
fn clean_name(name: &str) -> String {
    let n: String = name.trim().chars().take(60).collect();
    if n.is_empty() { "My bottle".into() } else { n }
}

fn ms(t: DateTime<Local>) -> i64 {
    t.timestamp_millis()
}

pub fn fmt_ml(ml: u32) -> String {
    let s = ml.to_string();
    let mut out = String::new();
    for (i, c) in s.chars().enumerate() {
        if i > 0 && (s.len() - i) % 3 == 0 {
            out.push(',');
        }
        out.push(c);
    }
    out
}

impl Core {
    pub fn load(db: Db, now: DateTime<Local>) -> Self {
        let settings: Settings = db.get_json::<Settings>(K_SETTINGS).unwrap_or_default().sanitized();
        let mut sched: SchedState = db.get_json(K_SCHED).unwrap_or_default();
        let last_alive: i64 = db.get_json(K_LAST_ALIVE).unwrap_or(ms(now));
        scheduler::on_resume_from_gap(&mut sched, ms(now), ms(now) - last_alive);
        // A fresh launch is not a "welcome back" moment.
        sched.welcome_back = false;
        let last_summary_day = db.get_json(K_LAST_SUMMARY);
        let mut core = Self {
            db,
            settings,
            sched,
            picker: MessagePicker::default(),
            widget_hidden_until: None,
            active_since: Some(ms(now)),
            last_seen_day: String::new(),
            last_summary_day,
            last_alive_saved: 0,
            last_status: None,
        };
        core.last_seen_day = core.today_key(now);
        // Achievements earned before charms existed (or before an update added
        // a reward) still earn their charms. Nothing is granted for launching.
        // Challenges finished while the app was closed count too.
        let _ = core.progress_challenges(now);
        let _ = core.grant_earned_charms();
        let _ = core.db.record_goal(&core.last_seen_day, core.settings.daily_goal_ml, false);
        core.persist_sched();
        core
    }

    pub fn today_key(&self, now: DateTime<Local>) -> String {
        day_key(day_of(now, self.settings.day_start_hour))
    }

    fn persist_sched(&self) {
        let _ = self.db.set_json(K_SCHED, &self.sched);
    }

    // ── read model ───────────────────────────────────────────────────────

    fn stats_and_streak(&self, now: DateTime<Local>) -> (Vec<DayStat>, Streak) {
        let stats = self.db.day_stats(self.settings.daily_goal_ml).unwrap_or_default();
        let today = day_of(now, self.settings.day_start_hour);
        (stats.clone(), hydration::compute_streak(&stats, today))
    }

    pub fn suggested_ml(&self, total: u32, now: DateTime<Local>) -> u32 {
        let remaining = self.settings.daily_goal_ml.saturating_sub(total);
        let mut left = scheduler::minutes_left_in_window(now, &self.settings);
        if left == 0 {
            left = self.settings.interval_min;
        }
        hydration::suggested_amount(remaining, left, self.settings.interval_min)
    }

    pub fn snapshot(&self, now: DateTime<Local>) -> Snapshot {
        let day = self.today_key(now);
        let drinks = self.db.drinks_for_day(&day).unwrap_or_default();
        let total: u32 = drinks.iter().map(|d| d.amount_ml).sum();
        let (stats, streak) = self.stats_and_streak(now);

        let today = day_of(now, self.settings.day_start_hour);
        let week = (0..7)
            .rev()
            .map(|i| {
                let key = day_key(today - Duration::days(i));
                stats.iter().find(|s| s.day == key).cloned().unwrap_or(DayStat {
                    day: key,
                    total_ml: 0,
                    goal_ml: self.settings.daily_goal_ml,
                    drinks: 0,
                    met: false,
                })
            })
            .collect();

        let unlocked = self.db.achievements().unwrap_or_default();
        let achievements = hydration::ACHIEVEMENTS
            .iter()
            .map(|id| AchievementState {
                id: (*id).into(),
                unlocked_at: unlocked.iter().find(|(u, _)| u == id).map(|(_, at)| *at),
            })
            .collect();

        Snapshot {
            today: Today { day, goal_ml: self.settings.daily_goal_ml, total_ml: total, drinks },
            settings: self.settings.clone(),
            reminder: scheduler::status(&self.sched, &self.settings, now),
            streak,
            week,
            achievements,
            lifetime: self.db.lifetime().unwrap_or_default(),
            suggested_ml: self.suggested_ml(total, now),
            widget_hidden: self.widget_hidden_until.is_some_and(|u| u > ms(now)),
            bottles: self.db.bottles().unwrap_or_default(),
            charms: self.db.user_charms().unwrap_or_default(),
            active_bottle_id: self.active_bottle(),
            platform: platform(),
            capabilities: capabilities(),
            version: env!("CARGO_PKG_VERSION"),
        }
    }

    pub fn summary_for(&self, day: &str, now: DateTime<Local>) -> DailySummary {
        let (stats, streak) = self.stats_and_streak(now);
        let stat = stats.iter().find(|s| s.day == day);
        DailySummary {
            day: day.into(),
            total_ml: stat.map_or(0, |s| s.total_ml),
            goal_ml: stat.map_or(self.settings.daily_goal_ml, |s| s.goal_ml),
            drinks: stat.map_or(0, |s| s.drinks),
            met: stat.is_some_and(|s| s.met),
            current_streak: streak.current,
            longest_streak: streak.longest,
            is_today: day == self.today_key(now),
        }
    }

    // ── insights ─────────────────────────────────────────────────────────

    fn insight_totals(&self, from: NaiveDate, to: NaiveDate) -> HashMap<NaiveDate, insights::DayTotal> {
        let stats = if from == NaiveDate::MIN {
            self.db.day_stats(self.settings.daily_goal_ml)
        } else {
            self.db.day_stats_between(&day_key(from), &day_key(to), self.settings.daily_goal_ml)
        };
        stats
            .unwrap_or_default()
            .into_iter()
            .filter_map(|s| {
                let d = hydration::parse_day(&s.day)?;
                Some((d, insights::DayTotal { ml: s.total_ml, drinks: s.drinks, goal: s.goal_ml }))
            })
            .collect()
    }

    fn insight_drinks(&self, from: NaiveDate, to: NaiveDate) -> Vec<insights::DrinkAt> {
        self.db
            .drink_times_between(&day_key(from), &day_key(to))
            .unwrap_or_default()
            .into_iter()
            .filter_map(|(day, at, ml)| {
                Some(insights::DrinkAt {
                    at: Local.timestamp_millis_opt(at).single()?,
                    day: hydration::parse_day(&day)?,
                    ml,
                })
            })
            .collect()
    }

    fn first_day(&self) -> Option<NaiveDate> {
        self.db.first_day().ok().flatten().and_then(|d| hydration::parse_day(&d))
    }

    /// A week, month or longer stretch around `anchor` (default: today).
    pub fn insights_period(
        &self,
        period: insights::Period,
        anchor: Option<&str>,
        now: DateTime<Local>,
    ) -> insights::PeriodReport {
        let today = day_of(now, self.settings.day_start_hour);
        let anchor = anchor.and_then(hydration::parse_day).unwrap_or(today);
        let (start, end) = insights::period_range(period, anchor);
        // A month back covers the month view's comparison; three weeks the week view's.
        let totals = self.insight_totals(start - chrono::Months::new(1), end);
        let drinks = match period {
            insights::Period::Week => self.insight_drinks(start - Duration::days(21), end),
            insights::Period::Month => self.insight_drinks(start, end),
            _ => Vec::new(),
        };
        let ctx = self.insight_ctx(today, &totals);
        insights::period_report(&ctx, period, anchor, &drinks)
    }

    /// One day in detail (default: today).
    pub fn insights_day(&self, day: Option<&str>, now: DateTime<Local>) -> insights::DayReport {
        let today = day_of(now, self.settings.day_start_hour);
        let day = day.and_then(hydration::parse_day).filter(|d| *d <= today).unwrap_or(today);
        let totals = self.insight_totals(day, day);
        let drinks = self.insight_drinks(day, day);
        insights::day_report(&self.insight_ctx(today, &totals), day, &drinks)
    }

    /// All-time numbers and "Your Hydration Patterns".
    pub fn insights_overview(&self, now: DateTime<Local>) -> insights::Overview {
        let today = day_of(now, self.settings.day_start_hour);
        let totals = self.insight_totals(NaiveDate::MIN, today);
        let stats = self.db.day_stats(self.settings.daily_goal_ml).unwrap_or_default();
        let streak = hydration::compute_streak(&stats, today);
        let recent = self.insight_drinks(today - Duration::days(2 * insights::PATTERN_WINDOW - 1), today);
        insights::overview(&self.insight_ctx(today, &totals), (streak.current, streak.longest), &recent)
    }

    fn insight_ctx<'a>(
        &self,
        today: NaiveDate,
        totals: &'a HashMap<NaiveDate, insights::DayTotal>,
    ) -> insights::Context<'a> {
        insights::Context {
            today,
            first: self.first_day(),
            day_start_hour: self.settings.day_start_hour,
            default_goal: self.settings.daily_goal_ml,
            totals,
        }
    }

    // ── commands ─────────────────────────────────────────────────────────

    #[cfg(test)]
    pub fn log_drink(
        &mut self,
        amount_ml: u32,
        drink_type: &str,
        now: DateTime<Local>,
    ) -> DbResult<LoggedPayload> {
        self.log_drink_from(amount_ml, drink_type, true, now)
    }

    /// Log a drink. With `from_bottle`, it's taken from the active bottle (if
    /// any) and is whatever that bottle holds, wherever it was logged from.
    pub fn log_drink_from(
        &mut self,
        amount_ml: u32,
        drink_type: &str,
        from_bottle: bool,
        now: DateTime<Local>,
    ) -> DbResult<LoggedPayload> {
        let amount_ml = amount_ml.clamp(1, 5_000);
        let day = self.today_key(now);
        let goal = self.settings.daily_goal_ml;
        self.db.record_goal(&day, goal, false)?;
        let before: u32 = self.db.drinks_for_day(&day)?.iter().map(|d| d.amount_ml).sum();
        let bottle = if from_bottle { self.active_bottle() } else { None };
        let held = match bottle {
            Some(id) => self.db.bottle(id)?.map(|b| b.drink_type),
            None => None,
        };
        let drink_type = drink_type_of(held.as_deref().unwrap_or(drink_type));
        let drink = self.db.insert_drink_from(amount_ml, drink_type, ms(now), &day, bottle)?;
        let total = before + amount_ml;

        scheduler::on_hydrated(&mut self.sched, &self.settings, ms(now));
        self.persist_sched();

        let (_, streak) = self.stats_and_streak(now);
        let lifetime = self.db.lifetime()?;
        let today_drinks = self.db.drinks_for_day(&day)?.len() as u32;
        let input = AchievementInput {
            today_total_ml: total,
            today_goal_ml: goal,
            today_drinks,
            current_streak: streak.current,
            lifetime_ml: lifetime.total_ml,
            lifetime_drinks: lifetime.drinks,
            drink_hour: Some(hydration::minute_of_day(now) / 60),
        };
        let mut unlocked = Vec::new();
        for id in hydration::qualifying_achievements(&input) {
            if self.db.unlock(id, ms(now))? {
                unlocked.push(id.to_string());
            }
        }
        let challenges = self.progress_challenges(now)?;
        let charms = self.grant_earned_charms()?;

        Ok(LoggedPayload {
            drink,
            total_ml: total,
            goal_ml: goal,
            goal_reached: before < goal && total >= goal,
            unlocked,
            charms,
            challenges,
            streak,
        })
    }

    /// Grant every charm whose unlock has been met and that hasn't been
    /// granted yet (achievements, challenges, daily counts, collections),
    /// dated when it was earned, and record collections as they complete.
    /// Returns the newly granted charms. Idempotent.
    fn grant_earned_charms(&mut self) -> DbResult<Vec<String>> {
        let mut granted = Vec::new();
        let achievements = self.db.achievements()?;
        let completions = self.db.completions()?;
        // A collection's reward can complete nothing further, but loop until settled anyway.
        for _ in 0..4 {
            let collections = self.db.collections_done()?;
            let sources: Vec<(String, String)> =
                self.db.user_charms()?.into_iter().map(|c| (c.charm_id, c.achievement)).collect();
            let e = Earned {
                achievements: &achievements,
                completions: &completions,
                collections: &collections,
                granted: &sources,
            };
            let mut changed = false;
            for g in charms::due(&e) {
                if self.db.grant_charm(g.charm, &g.source, g.at)? {
                    granted.push(g.charm.to_string());
                    changed = true;
                }
            }
            let owned: Vec<(String, i64)> =
                self.db.user_charms()?.into_iter().map(|c| (c.charm_id, c.unlocked_at)).collect();
            for (id, at) in charms::complete_collections(&owned) {
                changed |= self.db.complete_collection(id, at)?;
            }
            if !changed {
                break;
            }
        }
        Ok(granted)
    }

    // ── challenges ───────────────────────────────────────────────────────

    /// Everything challenge progress is measured from, for the challenges running today.
    fn challenge_data(
        &self,
        today: NaiveDate,
    ) -> (HashMap<NaiveDate, challenges::Day>, Vec<challenges::Sip>) {
        let from = challenges::running(today).iter().map(|(_, a, ..)| *a).min().unwrap_or(today);
        let days = self
            .db
            .day_stats_between(&day_key(from), &day_key(today), self.settings.daily_goal_ml)
            .unwrap_or_default()
            .into_iter()
            .filter_map(|s| {
                Some((
                    hydration::parse_day(&s.day)?,
                    challenges::Day { ml: s.total_ml, drinks: s.drinks, goal: s.goal_ml },
                ))
            })
            .collect();
        let sips = self
            .db
            .drink_times_between(&day_key(insights::week_start(today)), &day_key(today))
            .unwrap_or_default()
            .into_iter()
            .filter_map(|(day, at, ml)| {
                Some(challenges::Sip {
                    day: hydration::parse_day(&day)?,
                    hour: Local.timestamp_millis_opt(at).single()?.hour(),
                    ml,
                })
            })
            .collect();
        (days, sips)
    }

    /// Days whose daily challenges were finished (one entry per challenge).
    fn dailies_done(completions: &[charms::Completion]) -> Vec<NaiveDate> {
        completions
            .iter()
            .filter(|c| challenges::by_id(&c.challenge).is_some_and(|d| d.cadence == Cadence::Daily))
            .filter_map(|c| hydration::parse_day(&c.period))
            .collect()
    }

    /// Record the challenges running today that are now finished. Dailies
    /// first, since weekly and monthly ones count them. Returns the newly
    /// finished challenge ids.
    pub fn progress_challenges(&mut self, now: DateTime<Local>) -> DbResult<Vec<FinishedChallenge>> {
        let today = day_of(now, self.settings.day_start_hour);
        let (days, sips) = self.challenge_data(today);
        let mut done = Vec::new();
        let mut running = challenges::running(today);
        running.sort_by_key(|(c, ..)| c.cadence != Cadence::Daily);
        let mut completions = self.db.completions()?;
        for (c, from, to, period) in running {
            if completions.iter().any(|x| x.challenge == c.id && x.period == period) {
                continue;
            }
            let dailies = Self::dailies_done(&completions);
            let data = challenges::Data {
                days: &days,
                sips: &sips,
                dailies_done: &dailies,
                default_goal: self.settings.daily_goal_ml,
                today,
            };
            let (got, target, _) = challenges::progress(c, from, to, &data);
            if got >= target && self.db.complete_challenge(c.id, &period, ms(now))? {
                completions.push(charms::Completion { challenge: c.id.into(), period, at: ms(now) });
                done.push(FinishedChallenge { id: c.id.into(), title: c.title.into() });
            }
        }
        Ok(done)
    }

    /// Challenges, seasons, collections and history for the Awards tab.
    pub fn rewards_board(&self, now: DateTime<Local>) -> DbResult<RewardsBoard> {
        let today = day_of(now, self.settings.day_start_hour);
        let (days, sips) = self.challenge_data(today);
        let completions = self.db.completions()?;
        let dailies = Self::dailies_done(&completions);
        let charms = self.db.user_charms()?;
        let owned: Vec<String> = charms.iter().map(|c| c.charm_id.clone()).collect();
        let data = challenges::Data {
            days: &days,
            sips: &sips,
            dailies_done: &dailies,
            default_goal: self.settings.daily_goal_ml,
            today,
        };
        let view = |c: &challenges::ChallengeDef| {
            let (from, to, period) = challenges::period(c, today);
            let (progress, target, unit) = challenges::progress(c, from, to, &data);
            let reward = charms::CHARMS
                .iter()
                .find(|(_, u)| *u == charms::Unlock::Challenge(c.id))
                .map(|(id, _)| id.to_string());
            ChallengeView {
                id: c.id.into(),
                cadence: c.cadence,
                title: c.title.into(),
                description: c.description.into(),
                progress: progress.min(target),
                target,
                unit,
                start: day_key(from),
                end: day_key(to),
                completed_at: completions
                    .iter()
                    .find(|x| x.challenge == c.id && x.period == period)
                    .map(|x| x.at),
                reward_owned: reward.as_ref().is_some_and(|r| owned.contains(r)),
                reward,
            }
        };
        let seasons = challenges::active_seasons(today)
            .map(|s| {
                let (a, b) = s.range();
                SeasonView {
                    id: s.id.into(),
                    name: s.name.into(),
                    blurb: s.blurb.into(),
                    start: day_key(a),
                    end: day_key(b),
                    days_left: ((b - today).num_days() + 1).max(0) as u32,
                    challenges: s.challenges.iter().map(view).collect(),
                }
            })
            .collect();
        let pool = || charms::CHARMS.iter().filter(|(_, u)| *u == charms::Unlock::Mystery);
        let this_week = charms::mystery_source(&challenges::period(&challenges::MYSTERY, today).2);
        let mystery = MysteryView {
            challenge: view(&challenges::MYSTERY),
            charm: charms.iter().find(|c| c.achievement == this_week).map(|c| c.charm_id.clone()),
            found: pool().filter(|(id, _)| owned.iter().any(|o| o == id)).count() as u32,
            total: pool().count() as u32,
        };
        let finished = self.db.collections_done()?;
        let collections = charms::COLLECTIONS
            .iter()
            .map(|c| CollectionView {
                id: c.id.into(),
                name: c.name.into(),
                items: c.items.iter().map(|s| s.to_string()).collect(),
                owned: c
                    .items
                    .iter()
                    .filter(|i| owned.iter().any(|o| o == *i))
                    .map(|s| s.to_string())
                    .collect(),
                reward: c.reward.map(Into::into),
                season: c.season.map(Into::into),
                closed: c.season.is_some_and(|s| {
                    challenges::SEASONS.iter().find(|x| x.id == s).is_some_and(|x| x.range().1 < today)
                }),
                completed_at: finished.iter().find(|(id, _)| id == c.id).map(|(_, at)| *at),
            })
            .collect();
        let history = completions
            .iter()
            .rev()
            .take(40)
            .filter_map(|x| {
                let c = challenges::by_id(&x.challenge)?;
                Some(CompletionView {
                    challenge: x.challenge.clone(),
                    title: c.title.into(),
                    cadence: c.cadence,
                    period: x.period.clone(),
                    completed_at: x.at,
                })
            })
            .collect();
        Ok(RewardsBoard {
            today: day_key(today),
            daily: challenges::dailies_for(today).into_iter().map(view).collect(),
            weekly: challenges::WEEKLY.iter().map(view).collect(),
            monthly: challenges::MONTHLY.iter().map(view).collect(),
            mystery,
            seasons,
            collections,
            history,
            dailies_done: dailies.len() as u32,
            charms: self.charm_statuses(today, now, &data, &owned),
        })
    }

    /// Progress toward each earnable charm not owned yet, and whether its season is open.
    fn charm_statuses(
        &self,
        today: NaiveDate,
        now: DateTime<Local>,
        data: &challenges::Data,
        owned: &[String],
    ) -> Vec<CharmStatus> {
        use challenges::Unit;
        let streak = self.stats_and_streak(now).1.current;
        charms::CHARMS
            .iter()
            .filter(|(id, _)| !owned.iter().any(|o| o == id))
            .filter_map(|(id, unlock)| {
                let mut season = None;
                let (progress, target, unit) = match *unlock {
                    charms::Unlock::Free => return None,
                    charms::Unlock::Achievement(a) => {
                        match hydration::STREAK_MEDALS.iter().find(|(m, _)| *m == a) {
                            Some((_, n)) => (streak, *n, Unit::Days),
                            None => (0, 1, Unit::Days),
                        }
                    }
                    charms::Unlock::Challenge(c) => {
                        let def = challenges::by_id(c)?;
                        season = challenges::season_of(c);
                        let (from, to, _) = challenges::period(def, today);
                        challenges::progress(def, from, to, data)
                    }
                    charms::Unlock::Mystery => {
                        let (from, to, _) = challenges::period(&challenges::MYSTERY, today);
                        challenges::progress(&challenges::MYSTERY, from, to, data)
                    }
                    charms::Unlock::Dailies(n) => (data.dailies_done.len() as u32, n, Unit::Challenges),
                    charms::Unlock::Collection(c) => {
                        let col = charms::COLLECTIONS.iter().find(|x| x.id == c)?;
                        let have = col.items.iter().filter(|i| owned.iter().any(|o| o == *i)).count();
                        (have as u32, col.items.len() as u32, Unit::Charms)
                    }
                };
                let range = season.map(|s| s.range());
                let availability = match range {
                    Some((_, end)) if today > end => Availability::Ended,
                    Some((start, _)) if today < start => Availability::Upcoming,
                    _ => Availability::Open,
                };
                Some(CharmStatus {
                    id: id.to_string(),
                    progress: progress.min(target),
                    target,
                    unit,
                    availability,
                    season: season.map(|s| s.name.into()),
                    season_start: range.map(|r| day_key(r.0)),
                    season_end: range.map(|r| day_key(r.1)),
                })
            })
            .collect()
    }

    pub fn mark_charms_seen(&mut self, ids: &[String]) -> DbResult<()> {
        self.db.mark_charms_seen(ids)
    }

    /// Removes today's most recent drink.
    pub fn undo_last(&mut self, now: DateTime<Local>) -> DbResult<bool> {
        match self.db.last_drink_id(&self.today_key(now))? {
            Some(id) => self.db.delete_drink(id),
            None => Ok(false),
        }
    }

    pub fn delete_drink(&mut self, id: i64) -> DbResult<bool> {
        self.db.delete_drink(id)
    }

    // ── bottles ──────────────────────────────────────────────────────────

    /// The active bottle, if it still exists.
    pub fn active_bottle(&self) -> Option<i64> {
        let id: i64 = self.db.get_json(K_ACTIVE_BOTTLE)?;
        self.db.bottle(id).ok().flatten().map(|b| b.id)
    }

    pub fn set_active_bottle(&mut self, id: Option<i64>) -> DbResult<()> {
        let id = match id {
            Some(i) => self.db.bottle(i)?.map(|b| b.id),
            None => None,
        };
        self.db.set_json(K_ACTIVE_BOTTLE, &id)
    }

    /// Create a bottle. The first one becomes active, so drinks start counting against it.
    pub fn create_bottle(
        &mut self,
        name: &str,
        source: &BottleSource,
        capacity_ml: u32,
        current_ml: Option<u32>,
        now: DateTime<Local>,
    ) -> DbResult<Bottle> {
        let name = clean_name(name);
        let capacity = capacity_ml.clamp(50, 5_000);
        let b = self.db.create_bottle(&name, source, capacity, current_ml.unwrap_or(capacity), ms(now))?;
        if self.active_bottle().is_none() {
            self.set_active_bottle(Some(b.id))?;
        }
        Ok(b)
    }

    pub fn update_bottle(
        &mut self,
        id: i64,
        name: Option<&str>,
        capacity_ml: Option<u32>,
        current_ml: Option<u32>,
        now: DateTime<Local>,
    ) -> DbResult<Option<Bottle>> {
        let name = name.map(clean_name);
        self.db.update_bottle(
            id,
            name.as_deref(),
            capacity_ml.map(|c| c.clamp(50, 5_000)),
            current_ml,
            ms(now),
        )
    }

    pub fn set_bottle_contents(
        &mut self,
        id: i64,
        drink_type: Option<&str>,
        ice: Option<bool>,
    ) -> DbResult<bool> {
        self.db.set_bottle_contents(id, drink_type.map(drink_type_of), ice)
    }

    pub fn refill_bottle(&mut self, id: i64, now: DateTime<Local>) -> DbResult<Option<Bottle>> {
        let Some(b) = self.db.bottle(id)? else { return Ok(None) };
        self.db.update_bottle(id, None, None, Some(b.capacity_ml), ms(now))
    }

    /// "Not from my bottle": the drink stays, its water goes back.
    pub fn detach_drink(&mut self, id: i64) -> DbResult<bool> {
        self.db.detach_drink(id)
    }

    pub fn set_bottle_profile(&mut self, id: i64, profile: BottleProfile) -> DbResult<bool> {
        match profile.sanitized() {
            Some(p) => self.db.set_bottle_profile(id, &p),
            None => Ok(false),
        }
    }

    /// Delete a bottle (its drinks still count). If it was active, none is.
    pub fn delete_bottle(&mut self, id: i64) -> DbResult<Option<Bottle>> {
        let was_active = self.active_bottle() == Some(id);
        let b = self.db.delete_bottle(id)?;
        if was_active {
            self.set_active_bottle(None)?;
        }
        Ok(b)
    }

    // ── charm designs ────────────────────────────────────────────────────

    pub fn designs(&self, bottle_id: i64) -> DbResult<Vec<CharmDesign>> {
        self.db.designs(bottle_id)
    }

    /// Save charms: into design `id`, or a new design (worn by the bottle) when `id` is None.
    pub fn save_design(
        &mut self,
        bottle_id: i64,
        id: Option<i64>,
        name: Option<&str>,
        set: CharmSet,
        now: DateTime<Local>,
    ) -> DbResult<Option<CharmDesign>> {
        let mut set = set.sanitized();
        // Only charms you've earned (or free accessories) can go on a bottle.
        let earned: Vec<String> = self.db.user_charms()?.into_iter().map(|c| c.charm_id).collect();
        set.placements.retain(|p| super::charms::usable(&p.charm_id, &earned));
        match id {
            Some(id) => {
                if self.db.design(id)?.is_none_or(|d| d.bottle_id != bottle_id) {
                    return Ok(None);
                }
                if let Some(n) = name {
                    self.db.rename_design(id, &self.design_name(bottle_id, n, Some(id))?, ms(now))?;
                }
                self.db.update_design(id, &set, ms(now))
            }
            None => {
                let name = self.design_name(bottle_id, name.unwrap_or(""), None)?;
                self.db.create_design(bottle_id, &name, &set, true, ms(now))
            }
        }
    }

    pub fn rename_design(
        &mut self,
        id: i64,
        name: &str,
        now: DateTime<Local>,
    ) -> DbResult<Option<CharmDesign>> {
        let Some(d) = self.db.design(id)? else { return Ok(None) };
        let name = self.design_name(d.bottle_id, name, Some(id))?;
        self.db.rename_design(id, &name, ms(now))
    }

    /// A copy of a design (not worn), named "… copy".
    pub fn duplicate_design(&mut self, id: i64, now: DateTime<Local>) -> DbResult<Option<CharmDesign>> {
        let Some(d) = self.db.design(id)? else { return Ok(None) };
        let base: String = d.name.chars().take(34).collect();
        let name = self.design_name(d.bottle_id, &format!("{base} copy"), None)?;
        self.db.create_design(d.bottle_id, &name, &d.set, false, ms(now))
    }

    pub fn delete_design(&mut self, id: i64) -> DbResult<Option<CharmDesign>> {
        self.db.delete_design(id)
    }

    pub fn activate_design(&mut self, bottle_id: i64, id: Option<i64>) -> DbResult<bool> {
        self.db.activate_design(bottle_id, id)
    }

    /// A tidy name, "Design N" when blank, made unique among the bottle's other designs.
    fn design_name(&self, bottle_id: i64, wanted: &str, own: Option<i64>) -> DbResult<String> {
        let taken: Vec<String> =
            self.db.designs(bottle_id)?.into_iter().filter(|d| Some(d.id) != own).map(|d| d.name).collect();
        let wanted: String =
            wanted.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(40).collect();
        if !wanted.is_empty() && !taken.contains(&wanted) {
            return Ok(wanted);
        }
        let stem = if wanted.is_empty() { "Design".to_string() } else { wanted };
        let mut n = if stem == "Design" { taken.len() + 1 } else { 2 };
        loop {
            let name = format!("{stem} {n}");
            if !taken.contains(&name) {
                return Ok(name);
            }
            n += 1;
        }
    }

    /// Returns the previous settings.
    pub fn update_settings(&mut self, new: Settings, now: DateTime<Local>) -> DbResult<Settings> {
        let new = new.sanitized();
        let old = std::mem::replace(&mut self.settings, new.clone());
        self.db.set_json(K_SETTINGS, &new)?;
        if old.daily_goal_ml != new.daily_goal_ml {
            self.db.record_goal(&self.today_key(now), new.daily_goal_ml, true)?;
        }
        scheduler::on_settings_changed(&mut self.sched, &old, &new, ms(now));
        self.persist_sched();
        Ok(old)
    }

    pub fn snooze(&mut self, minutes: Option<u32>, now: DateTime<Local>) {
        scheduler::on_snooze(&mut self.sched, minutes.unwrap_or(self.settings.snooze_min), ms(now));
        self.persist_sched();
    }

    pub fn dismiss(&mut self, now: DateTime<Local>) {
        scheduler::on_hydrated(&mut self.sched, &self.settings, ms(now));
        self.persist_sched();
    }

    pub fn pause(&mut self, minutes: Option<u32>, now: DateTime<Local>) {
        scheduler::on_pause(&mut self.sched, minutes, ms(now));
        self.persist_sched();
    }

    pub fn resume(&mut self, now: DateTime<Local>) {
        scheduler::on_resume(&mut self.sched, &self.settings, ms(now));
        self.persist_sched();
    }

    pub fn on_wake(&mut self, now: DateTime<Local>, gap_ms: i64) {
        scheduler::on_resume_from_gap(&mut self.sched, ms(now), gap_ms);
        self.active_since = Some(ms(now));
        self.persist_sched();
    }

    fn mark_summary_shown(&mut self, day: &str) {
        self.last_summary_day = Some(day.to_string());
        let _ = self.db.set_json(K_LAST_SUMMARY, &day);
    }

    // ── heartbeat ────────────────────────────────────────────────────────

    pub fn tick(&mut self, now: DateTime<Local>, idle_secs: Option<u64>) -> TickOutcome {
        let now_ms = ms(now);
        let mut out = TickOutcome::default();
        let idle = idle_secs.unwrap_or(0);

        // Focus tracking for context-aware copy.
        if idle >= FOCUS_BREAK_SECS {
            self.active_since = None;
        } else if self.active_since.is_none() {
            self.active_since = Some(now_ms - (idle as i64) * 1000);
        }

        if now_ms - self.last_alive_saved > 60_000 {
            let _ = self.db.set_json(K_LAST_ALIVE, &now_ms);
            self.last_alive_saved = now_ms;
        }

        // Day rollover.
        let today = self.today_key(now);
        if today != self.last_seen_day {
            self.last_seen_day = today.clone();
            let _ = self.db.record_goal(&today, self.settings.daily_goal_ml, false);
            out.day_changed = true;
            out.dirty = true;
        }

        if self.settings.daily_summary && idle < 120 {
            out.summary = self.due_summary(now, &today);
        }

        let before = self.sched.clone();
        if let TickAction::Fire { welcome_back } =
            scheduler::tick(&mut self.sched, &self.settings, now, idle_secs)
        {
            out.reminder = Some(self.build_reminder(now, welcome_back));
        }
        if self.sched != before {
            self.persist_sched();
        }

        let status = scheduler::status(&self.sched, &self.settings, now);
        if self.last_status.as_ref() != Some(&status) {
            self.last_status = Some(status);
            out.dirty = true;
        }
        out
    }

    fn due_summary(&mut self, now: DateTime<Local>, today: &str) -> Option<DailySummary> {
        let s = &self.settings;
        let shown = self.last_summary_day.clone().unwrap_or_default();
        // End-of-day wrap-up once the active window closes for the evening.
        let m = hydration::minute_of_day(now);
        let evening = s.active_start_min < s.active_end_min
            && m >= s.active_end_min
            && scheduler::gate(now, s) == Gate::OutsideHours;
        if evening && shown.as_str() < today {
            let sum = self.summary_for(today, now);
            if sum.drinks > 0 {
                self.mark_summary_shown(today);
                return Some(sum);
            }
        }
        // Morning recap of yesterday if the evening one was missed.
        let yesterday = day_key(day_of(now, s.day_start_hour) - Duration::days(1));
        if shown.as_str() < yesterday.as_str() {
            let sum = self.summary_for(&yesterday, now);
            // Mark either way so we don't re-check every tick.
            self.mark_summary_shown(&yesterday);
            if sum.drinks > 0 {
                return Some(sum);
            }
        }
        None
    }

    fn build_reminder(&mut self, now: DateTime<Local>, welcome_back: bool) -> ReminderPayload {
        let day = self.today_key(now);
        let drinks = self.db.drinks_for_day(&day).unwrap_or_default();
        let total: u32 = drinks.iter().map(|d| d.amount_ml).sum();
        let goal = self.settings.daily_goal_ml;
        let suggested = self.suggested_ml(total, now);
        let since_start = hydration::minute_of_day(now).saturating_sub(self.settings.active_start_min);
        let focused = self.active_since.is_some_and(|a| ms(now) - a >= FOCUS_LONG_MS);

        let ctx = if welcome_back {
            Context::WelcomeBack
        } else if total >= goal {
            Context::GoalMet
        } else if drinks.is_empty() && since_start < 120 {
            Context::Morning
        } else if focused {
            Context::Focus
        } else if goal - total <= 400 {
            Context::AlmostThere
        } else {
            Context::Regular
        };
        if ctx == Context::Focus {
            // Reset so the "focused for a while" line doesn't repeat every reminder.
            self.active_since = Some(ms(now));
        }

        let body = if total >= goal {
            format!("{} ml today — goal reached. A bonus {} ml?", fmt_ml(total), suggested)
        } else {
            format!("{} of {} ml today · try {} ml", fmt_ml(total), fmt_ml(goal), suggested)
        };
        ReminderPayload {
            title: self.picker.pick(ctx).into(),
            body,
            suggested_ml: suggested,
            kind: ctx.kind(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    fn at(d: u32, h: u32, m: u32) -> DateTime<Local> {
        Local.with_ymd_and_hms(2026, 3, d, h, m, 0).unwrap()
    }

    fn core(now: DateTime<Local>) -> Core {
        Core::load(Db::in_memory().unwrap(), now)
    }

    #[test]
    fn formats_ml() {
        assert_eq!(fmt_ml(750), "750");
        assert_eq!(fmt_ml(2000), "2,000");
        assert_eq!(fmt_ml(1234567), "1,234,567");
    }

    #[test]
    fn insights_agree_with_the_snapshot() {
        let mut c = core(at(2, 8, 0));
        let mut s = c.settings.clone();
        s.day_start_hour = 4;
        c.update_settings(s, at(2, 8, 0)).unwrap();
        c.log_drink(2100, "water", at(2, 9, 0)).unwrap();
        c.log_drink(500, "water", at(3, 9, 0)).unwrap();
        c.log_drink(300, "water", at(3, 15, 0)).unwrap();
        // 01:30 on the 4th still belongs to the 3rd.
        c.log_drink(200, "water", at(4, 1, 30)).unwrap();
        c.log_drink(400, "water", at(4, 10, 0)).unwrap();
        let now = at(4, 12, 0);

        let day = c.insights_day(Some("2026-03-03"), now);
        assert_eq!((day.total_ml, day.drinks), (1000, 3));
        // 15:00 → 01:30, across midnight but within the same hydration day.
        assert_eq!(day.longest_gap.unwrap().minutes, 10 * 60 + 30);
        assert_eq!(day.last_at, Some(at(4, 1, 30).timestamp_millis()));
        // A future day falls back to today.
        assert_eq!(c.insights_day(Some("2030-01-01"), now).day, "2026-03-04");

        let week = c.insights_period(insights::Period::Week, None, now);
        let snap = c.snapshot(now);
        for p in &week.days {
            if let Some(s) = snap.week.iter().find(|s| s.day == p.day) {
                assert_eq!((p.total_ml, p.met), (s.total_ml, s.met), "{}", p.day);
            }
        }
        assert_eq!(week.summary.tracked_days, 3);
        assert_eq!(week.summary.goal_days, 1);

        let o = c.insights_overview(now);
        assert_eq!(o.total_ml, snap.lifetime.total_ml);
        assert_eq!(o.summary.tracked_days, snap.lifetime.days_tracked);
        assert_eq!(o.drinks, snap.lifetime.drinks);
        assert_eq!((o.current_streak, o.longest_streak), (snap.streak.current, snap.streak.longest));
        assert_eq!(o.first_day.as_deref(), Some("2026-03-02"));
    }

    #[test]
    fn logging_updates_progress_and_unlocks() {
        let mut c = core(at(10, 9, 0));
        let first = c.log_drink(500, "water", at(10, 9, 0)).unwrap();
        assert_eq!(first.unlocked, vec!["first_sip".to_string()]);
        let second = c.log_drink(600, "water", at(10, 9, 30)).unwrap();
        assert!(second.unlocked.contains(&"halfway".to_string()));
        assert!(!second.goal_reached);
        let third = c.log_drink(1000, "water", at(10, 10, 0)).unwrap();
        assert!(third.goal_reached);
        assert!(third.unlocked.contains(&"hydration_hero".to_string()));
        assert_eq!(third.streak.current, 1);

        let snap = c.snapshot(at(10, 10, 1));
        assert_eq!(snap.today.total_ml, 2100);
        assert_eq!(snap.today.drinks.len(), 3);
        assert_eq!(snap.week.len(), 7);
        assert!(snap.week[6].met);
        assert!(!snap.reminder.pending);
    }

    #[test]
    fn a_drink_is_whatever_its_bottle_holds() {
        let now = at(10, 9, 0);
        let mut c = core(now);
        let b = c.create_bottle("B", &BottleSource::Sample("s".into()), 750, None, now).unwrap();
        assert_eq!((b.drink_type.as_str(), b.ice), ("water", false));
        assert!(c.set_bottle_contents(b.id, Some("tea"), Some(true)).unwrap());
        // Quick logging doesn't know what's in the bottle; the bottle does.
        assert_eq!(c.log_drink(200, "water", now).unwrap().drink.drink_type, "tea");
        // From somewhere else, it's what the user said, if that's a drink we know.
        assert_eq!(c.log_drink_from(200, "coffee", false, now).unwrap().drink.drink_type, "coffee");
        assert_eq!(c.log_drink_from(200, "<b>", false, now).unwrap().drink.drink_type, "water");
        // One at a time leaves the other; refilling keeps both.
        c.set_bottle_contents(b.id, Some("juice"), None).unwrap();
        let b = c.refill_bottle(b.id, now).unwrap().unwrap();
        assert_eq!((b.drink_type.as_str(), b.ice, b.current_ml), ("juice", true, 750));
        assert!(!c.set_bottle_contents(999, Some("tea"), None).unwrap());
    }

    #[test]
    fn unknown_pets_are_sent_home() {
        let s = |pet: &str| Settings { pet: pet.into(), ..Settings::default() }.sanitized().pet;
        assert_eq!((s("axolotl"), s("shark")), ("axolotl".to_string(), "none".to_string()));
    }

    #[test]
    fn drinks_count_against_the_active_bottle() {
        let now = at(10, 9, 0);
        let mut c = core(now);
        let a = c.create_bottle("  ", &BottleSource::Sample("trail".into()), 750, None, now).unwrap();
        assert_eq!(a.name, "My bottle");
        assert_eq!(c.active_bottle(), Some(a.id), "the first bottle becomes active");
        let b =
            c.create_bottle("Spare", &BottleSource::Sample("carafe".into()), 500, Some(100), now).unwrap();
        assert_eq!(c.active_bottle(), Some(a.id), "later bottles don't steal it");

        c.log_drink(250, "water", now).unwrap();
        c.log_drink_from(300, "water", false, now).unwrap();
        let snap = c.snapshot(now);
        assert_eq!(snap.today.total_ml, 550, "intake counts every drink");
        assert_eq!(snap.bottles.iter().find(|x| x.id == a.id).unwrap().current_ml, 500);
        assert_eq!(snap.active_bottle_id, Some(a.id));

        // Undo the bottle drink (the last one wasn't from the bottle).
        c.undo_last(now).unwrap();
        c.undo_last(now).unwrap();
        assert_eq!(c.snapshot(now).bottles[0].current_ml, 750);

        c.set_active_bottle(Some(b.id)).unwrap();
        c.log_drink(250, "water", now).unwrap();
        assert_eq!(c.db.bottle(b.id).unwrap().unwrap().current_ml, 0, "never below empty");
        c.refill_bottle(b.id, now).unwrap();
        assert_eq!(c.db.bottle(b.id).unwrap().unwrap().current_ml, 500);
        assert_eq!(c.snapshot(now).today.total_ml, 250, "refilling doesn't change intake");

        c.delete_bottle(b.id).unwrap();
        assert_eq!(c.active_bottle(), None);
        c.set_active_bottle(Some(999)).unwrap();
        assert_eq!(c.active_bottle(), None, "unknown bottles can't be activated");
    }

    #[test]
    fn undo_removes_latest_only_today() {
        let mut c = core(at(10, 9, 0));
        c.log_drink(200, "water", at(10, 9, 0)).unwrap();
        c.log_drink(300, "water", at(10, 9, 5)).unwrap();
        assert!(c.undo_last(at(10, 9, 6)).unwrap());
        assert_eq!(c.snapshot(at(10, 9, 6)).today.total_ml, 200);
        // Nothing to undo on a new day.
        assert!(!c.undo_last(at(11, 9, 0)).unwrap());
    }

    #[test]
    fn daily_reset_and_streak_across_days() {
        let mut c = core(at(8, 9, 0));
        for d in 8..=10 {
            c.log_drink(2000, "water", at(d, 12, 0)).unwrap();
        }
        let snap = c.snapshot(at(11, 9, 0));
        assert_eq!(snap.today.total_ml, 0, "new day starts empty");
        assert_eq!(snap.streak.current, 3);
        assert!(c.db.achievements().unwrap().iter().any(|(id, _)| id == "consistency"));
    }

    #[test]
    fn goal_change_applies_to_today_only() {
        let mut c = core(at(9, 9, 0));
        c.log_drink(1600, "water", at(9, 12, 0)).unwrap();
        let s = Settings { daily_goal_ml: 1500, ..c.settings.clone() };
        c.update_settings(s, at(10, 8, 0)).unwrap();
        // Yesterday was judged against 2000 and stays unmet.
        assert!(!c.summary_for("2026-03-09", at(10, 8, 0)).met);
        assert_eq!(c.snapshot(at(10, 8, 0)).today.goal_ml, 1500);
    }

    #[test]
    fn tick_fires_reminder_with_copy() {
        let mut c = core(at(10, 9, 0));
        let s = Settings { interval_min: 30, ..c.settings.clone() };
        c.update_settings(s, at(10, 9, 0)).unwrap();
        c.sched.next_due_at = Some(ms(at(10, 9, 30)));
        assert!(c.tick(at(10, 9, 29), Some(0)).reminder.is_none());
        let r = c.tick(at(10, 9, 30), Some(0)).reminder.expect("reminder");
        assert!(!r.title.is_empty());
        assert!(r.body.contains("of 2,000 ml"));
        assert_eq!(r.kind, "morning", "no drinks yet, early in the window");
        assert!(c.tick(at(10, 9, 30), Some(0)).reminder.is_none(), "no duplicate");
    }

    #[test]
    fn evening_summary_once() {
        let mut c = core(at(10, 9, 0));
        c.log_drink(500, "water", at(10, 9, 0)).unwrap();
        // Prevent the morning recap path from interfering.
        c.mark_summary_shown("2026-03-09");
        assert!(c.tick(at(10, 21, 0), Some(0)).summary.is_none());
        let s = c.tick(at(10, 22, 1), Some(0)).summary.expect("summary");
        assert!(s.is_today && s.total_ml == 500);
        assert!(c.tick(at(10, 22, 2), Some(0)).summary.is_none());
    }

    #[test]
    fn morning_recap_for_missed_evening() {
        let mut c = core(at(9, 9, 0));
        c.log_drink(900, "water", at(9, 9, 0)).unwrap();
        c.mark_summary_shown("2026-03-08");
        let s = c.tick(at(10, 8, 30), Some(0)).summary.expect("recap");
        assert_eq!(s.day, "2026-03-09");
        assert!(!s.is_today);
        assert!(c.tick(at(10, 8, 31), Some(0)).summary.is_none());
    }

    #[test]
    fn charm_design_names_and_ownership() {
        let now = at(10, 9, 0);
        let mut c = core(now);
        let b = c.create_bottle("Trail", &BottleSource::Sample("trail".into()), 750, None, now).unwrap();
        let other =
            c.create_bottle("Summit", &BottleSource::Sample("summit".into()), 750, None, now).unwrap();
        let d1 = c.save_design(b.id, None, None, CharmSet::default(), now).unwrap().unwrap();
        let d2 =
            c.save_design(b.id, None, Some("  Weekend   fun "), CharmSet::default(), now).unwrap().unwrap();
        assert_eq!((d1.name.as_str(), d2.name.as_str()), ("Design 1", "Weekend fun"));
        let copy = c.duplicate_design(d2.id, now).unwrap().unwrap();
        assert_eq!(copy.name, "Weekend fun copy");
        assert!(!copy.active, "a copy isn't worn");
        assert_eq!(c.duplicate_design(d2.id, now).unwrap().unwrap().name, "Weekend fun copy 2");
        assert_eq!(c.rename_design(d1.id, "Weekend fun", now).unwrap().unwrap().name, "Weekend fun 2");
        assert_eq!(
            c.rename_design(d1.id, "Weekend fun 2", now).unwrap().unwrap().name,
            "Weekend fun 2",
            "its own name isn't taken"
        );
        // Saving into another bottle's design is refused.
        assert!(c.save_design(other.id, Some(d1.id), None, CharmSet::default(), now).unwrap().is_none());
    }

    #[test]
    fn charms_are_earned_with_their_achievements_once() {
        let mut c = core(at(1, 8, 0));
        assert!(c.snapshot(at(1, 8, 0)).charms.is_empty(), "nothing for launching");
        let first = c.log_drink(500, "water", at(1, 9, 0)).unwrap();
        assert!(first.charms.is_empty(), "first sip earns no charm");
        let goal = c.log_drink(2000, "water", at(1, 10, 0)).unwrap();
        assert_eq!(goal.charms, ["droplet"], "first daily goal → Droplet");
        let again = c.log_drink(500, "water", at(1, 11, 0)).unwrap();
        assert!(again.charms.is_empty(), "granted only once");

        let mut earned = Vec::new();
        for d in 2..=30 {
            earned.extend(c.log_drink(2500, "water", at(d, 12, 0)).unwrap().charms);
        }
        // The streak charms, plus what a month of goals earns through challenges:
        // a five-goal week (Frog), ten dailies (Little Sun), twenty goals in a
        // month (Starry), and the finished Sky Friends collection (Rainbow).
        assert_eq!(
            earned,
            ["berry", "frog", "cloudy", "little_sun", "moonlight", "starry", "rainbow", "teddy"]
        );
        let snap = c.snapshot(at(30, 13, 0));
        assert_eq!(snap.charms.len(), 9);
        let source = |id: &str| snap.charms.iter().find(|x| x.charm_id == id).unwrap().achievement.clone();
        assert_eq!(source("teddy"), "monthly");
        assert_eq!(source("frog"), "challenge:w_goal5");
        assert_eq!(source("rainbow"), "collection:sky");
        assert!(snap.charms.iter().all(|x| !x.seen));
        assert!(snap.achievements.iter().any(|a| a.id == "monthly" && a.unlocked_at.is_some()));
        c.mark_charms_seen(&["teddy".into()]).unwrap();
        assert!(c.snapshot(at(30, 13, 0)).charms.iter().find(|x| x.charm_id == "teddy").unwrap().seen);
    }

    #[test]
    fn achievements_earned_before_charms_existed_still_earn_them() {
        let db = Db::in_memory().unwrap();
        db.unlock("first_sip", 1).unwrap();
        db.unlock("consistency", 7).unwrap();
        db.unlock("fortnight", 9).unwrap();
        let c = core_with(db);
        let got: Vec<_> =
            c.snapshot(at(10, 9, 0)).charms.into_iter().map(|x| (x.charm_id, x.unlocked_at)).collect();
        assert_eq!(got, [("berry".to_string(), 7), ("moonlight".to_string(), 9)], "dated when earned");
    }

    #[test]
    fn locked_charms_cant_be_saved_on_a_bottle() {
        let now = at(10, 9, 0);
        let db = Db::in_memory().unwrap();
        db.unlock("consistency", 1).unwrap();
        let mut c = core_with(db);
        let b = c.create_bottle("B", &BottleSource::Sample("trail".into()), 750, None, now).unwrap();
        let p = |id: &str| CharmPlacement {
            key: id.into(),
            charm_id: id.into(),
            anchor_id: "neck_anchor".into(),
            position: [0.0, 0.8, 0.1],
            rotation: [0.0; 3],
            scale: 1.0,
            swing: None,
        };
        let set = CharmSet { placements: vec![p("berry"), p("teddy")], points: vec![], ..Default::default() };
        let d = c.save_design(b.id, None, None, set, now).unwrap().unwrap();
        let ids: Vec<_> = d.set.placements.iter().map(|x| x.charm_id.as_str()).collect();
        assert_eq!(ids, ["berry"]);
    }

    fn core_with(db: Db) -> Core {
        Core::load(db, at(10, 9, 0))
    }

    fn winter(d: u32, h: u32) -> DateTime<Local> {
        Local.with_ymd_and_hms(2026, 12, d, h, 0, 0).unwrap()
    }

    #[test]
    fn challenges_complete_once_per_period_and_show_on_the_board() {
        let mut c = core(winter(14, 8));
        let board = c.rewards_board(winter(14, 8)).unwrap();
        assert_eq!(board.daily.len(), challenges::DAILY_COUNT);
        assert!(board.daily.iter().all(|x| x.completed_at.is_none() && x.progress == 0));
        assert_eq!(board.seasons.len(), 1, "Winter Sips runs in December");
        assert_eq!(board.seasons[0].days_left, 77);

        // Reach the goal: the weekly five-goal challenge moves, d_goal (if picked today) finishes.
        let first = c.log_drink(2500, "water", winter(14, 9)).unwrap();
        let picked_goal = challenges::dailies_for(NaiveDate::from_ymd_opt(2026, 12, 14).unwrap())
            .iter()
            .any(|x| x.id == "d_goal");
        assert_eq!(first.challenges.iter().any(|x| x.id == "d_goal"), picked_goal);
        let again = c.log_drink(500, "water", winter(14, 10)).unwrap();
        assert!(!again.challenges.iter().any(|x| x.id == "d_goal"), "never twice in one day");

        for d in 15..=18 {
            c.log_drink(2500, "water", winter(d, 9)).unwrap();
        }
        let board = c.rewards_board(winter(18, 20)).unwrap();
        let w = board.weekly.iter().find(|x| x.id == "w_goal5").unwrap();
        assert_eq!((w.progress, w.target), (5, 5));
        assert!(w.completed_at.is_some());
        assert_eq!(w.reward.as_deref(), Some("frog"));
        assert!(w.reward_owned);
        assert_eq!(c.db.completions().unwrap().iter().filter(|x| x.challenge == "w_goal5").count(), 1);
        assert!(board.history.iter().any(|h| h.challenge == "w_goal5"));
        // Deleting drinks never takes a finished challenge or its charm back.
        for d in c.db.drinks_for_day("2026-12-18").unwrap() {
            c.delete_drink(d.id).unwrap();
        }
        let board = c.rewards_board(winter(18, 21)).unwrap();
        assert!(board.weekly.iter().find(|x| x.id == "w_goal5").unwrap().completed_at.is_some());
        assert!(c.snapshot(winter(18, 21)).charms.iter().any(|x| x.charm_id == "frog"));
        let winter_set = board.collections.iter().find(|x| x.id == "winter-2026").unwrap();
        assert!(!winter_set.closed);
    }

    /// The whole journey across features: drinks earn medals and finish
    /// challenges, those grant charms, charms complete collections (which
    /// grant more), earned charms and a full look are saved on a bottle, and
    /// all of it survives a restart, a new day and the end of the season.
    #[test]
    fn the_whole_journey_survives_a_restart_and_the_season_ending() {
        let path = std::env::temp_dir().join(format!("minums-journey-{}.db", std::process::id()));
        let clean = || {
            for ext in ["", "-wal", "-shm"] {
                let _ = std::fs::remove_file(format!("{}{ext}", path.display()));
            }
        };
        clean();
        let day = |y, m, d, h| Local.with_ymd_and_hms(y, m, d, h, 0, 0).unwrap();

        // December: a goal every day.
        let mut c = Core::load(Db::open(&path).unwrap(), day(2026, 12, 1, 8));
        let mut earned = Vec::new();
        let mut finished = Vec::new();
        for d in 1..=31 {
            let p = c.log_drink(2500, "water", day(2026, 12, d, 9)).unwrap();
            earned.extend(p.charms);
            finished.extend(p.challenges.into_iter().map(|x| x.id));
        }
        for id in ["droplet", "berry", "frog", "little_sun", "starry", "penguin", "cocoa", "rainbow", "teddy"]
        {
            assert!(earned.iter().any(|x| x == id), "{id} earned in December");
        }
        let mut unique = earned.clone();
        unique.sort();
        unique.dedup();
        assert_eq!(unique.len(), earned.len(), "no charm granted twice");
        assert!(
            finished.iter().any(|x| x == "s_winter_goal") && finished.iter().any(|x| x == "s_winter_days")
        );
        let now = day(2026, 12, 31, 20);
        let board = c.rewards_board(now).unwrap();
        let done = |id: &str| board.collections.iter().find(|x| x.id == id).unwrap().completed_at.is_some();
        assert!(done("sky") && done("critters") && done("winter-2026"), "every collection complete");
        assert!(board.dailies_done >= 10);

        // Wear what was earned, with a full look, on a bottle.
        let b = c.create_bottle("Trail", &BottleSource::Sample("trail".into()), 750, None, now).unwrap();
        let place = |id: &str| CharmPlacement {
            key: id.into(),
            charm_id: id.into(),
            anchor_id: "neck_anchor".into(),
            position: [0.1, 0.8, 0.2],
            rotation: [0.0, 0.5, 0.0],
            scale: 1.2,
            swing: Some(0.4),
        };
        let look = Look {
            parts: vec![
                PartLook { part: "body".into(), color: Some("#55ddf2".into()), finish: Some("matte".into()) },
                PartLook { part: "cap".into(), color: Some("#101c29".into()), finish: None },
            ],
            stickers: vec![StickerPlacement {
                key: "s1".into(),
                sticker_id: "star".into(),
                angle: 1.0,
                y: 0.4,
                rotation: 0.2,
                size: 1.1,
            }],
        };
        let set = CharmSet {
            placements: vec![place("penguin"), place("rainbow"), place("bow")],
            points: vec![],
            look,
        };
        let saved = c.save_design(b.id, None, Some("Winter"), set.clone(), now).unwrap().unwrap();
        assert_eq!(saved.set, set, "earned charms, free accessories and the look all kept");
        let charms_before = c.db.user_charms().unwrap();
        let completions_before = c.db.completions().unwrap().len();
        let achievements_before = c.db.achievements().unwrap();
        drop(c);

        // Restart: nothing lost, nothing granted again.
        let mut c = Core::load(Db::open(&path).unwrap(), day(2026, 12, 31, 21));
        assert_eq!(c.db.user_charms().unwrap(), charms_before);
        assert_eq!(c.db.completions().unwrap().len(), completions_before);
        assert_eq!(c.db.achievements().unwrap(), achievements_before);
        let designs = c.designs(b.id).unwrap();
        assert_eq!(designs.len(), 1);
        assert_eq!((designs[0].name.as_str(), designs[0].active), ("Winter", true));
        assert_eq!(designs[0].set, set);

        // A new day: fresh dailies, none done yet.
        let jan = c.rewards_board(day(2027, 1, 1, 8)).unwrap();
        assert!(jan.daily.iter().all(|x| x.completed_at.is_none() && x.progress == 0));
        assert_eq!(jan.seasons.len(), 1);

        // After the season: its challenges stop, its collection closes, its charms stay yours.
        let spring = day(2027, 3, 2, 9);
        c.log_drink(500, "water", spring).unwrap();
        let board = c.rewards_board(spring).unwrap();
        assert!(board.seasons.is_empty());
        let w = board.collections.iter().find(|x| x.id == "winter-2026").unwrap();
        assert!(w.closed && w.completed_at.is_some());
        assert_eq!(w.owned, ["penguin", "cocoa"]);
        let resaved = c.save_design(b.id, Some(saved.id), None, set.clone(), spring).unwrap().unwrap();
        assert_eq!(resaved.set, set, "seasonal charms still wearable after the season");
        drop(c);
        clean();
    }

    #[test]
    fn locked_charms_show_progress_and_whether_their_season_is_open() {
        let day = |y, m, d, h| Local.with_ymd_and_hms(y, m, d, h, 0, 0).unwrap();
        let status =
            |c: &Core, now, id: &str| c.rewards_board(now).unwrap().charms.into_iter().find(|x| x.id == id);
        // Before Winter Sips: its charms are coming, not open.
        let mut c = core(day(2026, 11, 20, 8));
        let p = status(&c, day(2026, 11, 20, 8), "penguin").unwrap();
        assert_eq!(p.availability, Availability::Upcoming);
        assert_eq!(p.season.as_deref(), Some("Winter Sips"));
        assert_eq!(p.season_start.as_deref(), Some("2026-12-01"));
        assert!(status(&c, day(2026, 11, 20, 8), "bow").is_none(), "free accessories aren't listed");

        // Two goal days: the 3-day streak charm is 2 of 3, Sky Friends 0 of 4.
        c.log_drink(2500, "water", day(2026, 11, 20, 9)).unwrap();
        c.log_drink(2500, "water", day(2026, 11, 21, 9)).unwrap();
        let now = day(2026, 11, 21, 12);
        let berry = status(&c, now, "berry").unwrap();
        assert_eq!((berry.progress, berry.target, berry.unit), (2, 3, challenges::Unit::Days));
        let rainbow = status(&c, now, "rainbow").unwrap();
        assert_eq!((rainbow.progress, rainbow.target, rainbow.unit), (0, 4, challenges::Unit::Charms));
        assert!(status(&c, now, "droplet").is_none(), "owned charms aren't listed");
        let sun = status(&c, now, "little_sun").unwrap();
        assert_eq!((sun.target, sun.unit), (10, challenges::Unit::Challenges));
        assert_eq!(sun.progress, c.rewards_board(now).unwrap().dailies_done);

        // During the season it's open; after it, ended.
        assert_eq!(status(&c, day(2027, 1, 10, 9), "penguin").unwrap().availability, Availability::Open);
        assert_eq!(status(&c, day(2027, 3, 1, 9), "cocoa").unwrap().availability, Availability::Ended);
    }
}
