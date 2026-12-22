//! Rewards: how every charm is unlocked, the collections they belong to, and
//! which unlocks are due. One table for every source — achievements,
//! challenges, a count of daily challenges, finished collections, or free —
//! so all rewards follow the same rules: deterministic, granted once, dated
//! when they were earned, never taken back.
//!
//! The catalog itself (names, artwork, rarity) ships with the UI
//! (`src/charms/catalog.ts`); a test there checks it agrees with this table.

use super::challenges::{self, Cadence};

/// How a charm is unlocked.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Unlock {
    /// Everyone has it (accessories).
    Free,
    /// Earning this achievement.
    Achievement(&'static str),
    /// Finishing this challenge (the first time).
    Challenge(&'static str),
    /// Finishing this many daily challenges in all.
    Dailies(u32),
    /// Completing this collection.
    Collection(&'static str),
    /// A surprise from the weekly mystery (`challenges::MYSTERY`).
    Mystery,
}

pub const CHARMS: [(&str, Unlock); 21] = [
    ("droplet", Unlock::Achievement("hydration_hero")),
    ("berry", Unlock::Achievement("consistency")),
    ("cloudy", Unlock::Achievement("water_warrior")),
    ("moonlight", Unlock::Achievement("fortnight")),
    ("teddy", Unlock::Achievement("monthly")),
    ("little_sun", Unlock::Dailies(10)),
    ("frog", Unlock::Challenge("w_goal5")),
    ("starry", Unlock::Challenge("m_goal20")),
    ("penguin", Unlock::Challenge("s_winter_goal")),
    ("cocoa", Unlock::Challenge("s_winter_days")),
    ("rainbow", Unlock::Collection("sky")),
    ("whale", Unlock::Mystery),
    ("mushroom", Unlock::Mystery),
    ("donut", Unlock::Mystery),
    ("cactus", Unlock::Mystery),
    ("ghost", Unlock::Mystery),
    ("duck", Unlock::Mystery),
    ("bow", Unlock::Free),
    ("tassel", Unlock::Free),
    ("carabiner", Unlock::Free),
    ("beads", Unlock::Free),
];

/// A set of charms worth completing.
#[derive(Debug, Clone, Copy)]
pub struct CollectionDef {
    pub id: &'static str,
    pub name: &'static str,
    pub items: &'static [&'static str],
    /// A charm for completing it (every completion is also recorded as a badge).
    pub reward: Option<&'static str>,
    /// The season it belongs to: its items can only be earned while the season runs.
    pub season: Option<&'static str>,
}

pub const COLLECTIONS: [CollectionDef; 3] = [
    CollectionDef {
        id: "sky",
        name: "Sky Friends",
        items: &["cloudy", "moonlight", "starry", "little_sun"],
        reward: Some("rainbow"),
        season: None,
    },
    CollectionDef {
        id: "critters",
        name: "Little Critters",
        items: &["teddy", "frog", "penguin"],
        reward: None,
        season: None,
    },
    CollectionDef {
        id: "winter-2026",
        name: "Winter Sips",
        items: &["penguin", "cocoa"],
        reward: None,
        season: Some("winter-2026"),
    },
];

pub fn unlock_of(charm: &str) -> Option<Unlock> {
    CHARMS.iter().find(|(c, _)| *c == charm).map(|(_, u)| *u)
}

#[cfg(test)]
fn collection(id: &str) -> Option<&'static CollectionDef> {
    COLLECTIONS.iter().find(|c| c.id == id)
}

/// Can this charm go on a bottle, given the charms the user has earned?
pub fn usable(charm: &str, earned: &[String]) -> bool {
    unlock_of(charm) == Some(Unlock::Free) || earned.iter().any(|e| e == charm)
}

/// The source recorded with a granted charm. Achievement charms keep the
/// achievement id alone (as before challenges existed).
pub fn source_key(u: Unlock) -> String {
    match u {
        Unlock::Free => "free".into(),
        Unlock::Achievement(a) => a.into(),
        Unlock::Challenge(c) => format!("challenge:{c}"),
        Unlock::Dailies(n) => format!("dailies:{n}"),
        Unlock::Collection(c) => format!("collection:{c}"),
        // Granted per week, with the week in the source (see `mysteries`).
        Unlock::Mystery => "mystery".into(),
    }
}

/// A finished challenge, as recorded.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Completion {
    pub challenge: String,
    pub period: String,
    pub at: i64,
}

/// Everything earned so far, with when.
pub struct Earned<'a> {
    pub achievements: &'a [(String, i64)],
    pub completions: &'a [Completion],
    pub collections: &'a [(String, i64)],
    /// Charms already granted, with their recorded sources.
    pub granted: &'a [(String, String)],
}

/// A charm that's due, with where it came from and when it was earned.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Grant {
    pub charm: &'static str,
    pub source: String,
    pub at: i64,
}

/// Every charm whose unlock has been met (the caller skips ones already granted).
pub fn due(e: &Earned) -> Vec<Grant> {
    let mut dailies: Vec<i64> = e
        .completions
        .iter()
        .filter(|c| challenges::by_id(&c.challenge).is_some_and(|d| d.cadence == Cadence::Daily))
        .map(|c| c.at)
        .collect();
    dailies.sort_unstable();
    let mut out = Vec::new();
    for (charm, unlock) in CHARMS {
        let at = match unlock {
            Unlock::Free | Unlock::Mystery => None,
            Unlock::Achievement(a) => e.achievements.iter().find(|(id, _)| id == a).map(|(_, at)| *at),
            Unlock::Challenge(c) => e.completions.iter().filter(|x| x.challenge == c).map(|x| x.at).min(),
            Unlock::Dailies(n) => dailies.get(n as usize - 1).copied(),
            Unlock::Collection(c) => e.collections.iter().find(|(id, _)| id == c).map(|(_, at)| *at),
        };
        if let Some(at) = at {
            out.push(Grant { charm, source: source_key(unlock), at });
        }
    }
    out.extend(mysteries(e));
    out
}

/// The source recorded with the charm a week's mystery earned.
pub fn mystery_source(period: &str) -> String {
    format!("mystery:{period}")
}

/// One surprise for every finished weekly mystery that hasn't given one yet.
/// The week decides which of the charms still missing it is, so asking again
/// gives the same answer, and the pool can grow in later versions.
fn mysteries(e: &Earned) -> Vec<Grant> {
    let mut pool: Vec<&'static str> = CHARMS
        .iter()
        .filter(|(c, u)| *u == Unlock::Mystery && !e.granted.iter().any(|(g, _)| g == c))
        .map(|(c, _)| *c)
        .collect();
    let mut weeks: Vec<&Completion> =
        e.completions.iter().filter(|c| c.challenge == challenges::MYSTERY.id).collect();
    weeks.sort_by(|a, b| a.period.cmp(&b.period));
    let mut out = Vec::new();
    for w in weeks {
        let source = mystery_source(&w.period);
        if pool.is_empty() || e.granted.iter().any(|(_, s)| *s == source) {
            continue;
        }
        // FNV-1a over the week's key.
        let hash = w
            .period
            .bytes()
            .fold(0xcbf2_9ce4_8422_2325_u64, |h, b| (h ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3));
        let charm = pool.remove((hash % pool.len() as u64) as usize);
        out.push(Grant { charm, source, at: w.at });
    }
    out
}

/// Collections now complete, given the charms owned `(id, unlocked_at)`, dated
/// when their last item arrived. Free charms count as owned from the start.
pub fn complete_collections(owned: &[(String, i64)]) -> Vec<(&'static str, i64)> {
    COLLECTIONS
        .iter()
        .filter_map(|c| {
            let mut last = 0;
            for item in c.items {
                let at = owned.iter().find(|(id, _)| id == item).map(|(_, at)| *at)?;
                last = last.max(at);
            }
            Some((c.id, last))
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::super::hydration::ACHIEVEMENTS;
    use super::*;

    #[test]
    fn every_unlock_points_at_something_real() {
        for (charm, unlock) in CHARMS {
            assert_eq!(CHARMS.iter().filter(|(c, _)| *c == charm).count(), 1, "{charm} listed twice");
            match unlock {
                Unlock::Achievement(a) => {
                    assert!(ACHIEVEMENTS.contains(&a), "{charm}: unknown achievement {a}")
                }
                Unlock::Challenge(c) => {
                    assert!(challenges::by_id(c).is_some(), "{charm}: unknown challenge {c}")
                }
                Unlock::Collection(c) => assert!(collection(c).is_some(), "{charm}: unknown collection {c}"),
                Unlock::Dailies(n) => assert!(n > 0),
                Unlock::Free | Unlock::Mystery => {}
            }
        }
        for c in COLLECTIONS {
            for item in c.items {
                let u = unlock_of(item).unwrap_or_else(|| panic!("{}: unknown charm {item}", c.id));
                assert_ne!(u, Unlock::Free, "{}: free charms make a collection meaningless", c.id);
                assert_ne!(u, Unlock::Collection(c.id), "{}: can't contain its own reward", c.id);
            }
            if let Some(r) = c.reward {
                assert_eq!(
                    unlock_of(r),
                    Some(Unlock::Collection(c.id)),
                    "{}: reward must be unlocked by it",
                    c.id
                );
            }
            if let Some(s) = c.season {
                assert!(challenges::SEASONS.iter().any(|x| x.id == s));
            }
        }
    }

    #[test]
    fn rewards_follow_what_was_earned_once_and_dated() {
        let ach = [("monthly".to_string(), 50), ("first_sip".to_string(), 1)];
        let comp = |c: &str, p: &str, at| Completion { challenge: c.into(), period: p.into(), at };
        let mut completions: Vec<Completion> =
            (0..9).map(|i| comp("d_goal", &format!("day{i}"), 100 + i)).collect();
        completions.push(comp("w_goal5", "2026-12-07", 300));
        completions.push(comp("w_goal5", "2026-12-14", 400));
        let e = Earned { achievements: &ach, completions: &completions, collections: &[], granted: &[] };
        let got: Vec<_> = due(&e).into_iter().map(|g| (g.charm, g.source, g.at)).collect();
        assert_eq!(
            got,
            [("teddy", "monthly".to_string(), 50), ("frog", "challenge:w_goal5".to_string(), 300)],
            "first completion only; 9 dailies isn't 10"
        );

        completions.push(comp("d_spread", "day10", 500));
        let e = Earned { achievements: &ach, completions: &completions, collections: &[], granted: &[] };
        assert!(due(&e).iter().any(|g| g.charm == "little_sun" && g.at == 500 && g.source == "dailies:10"));
    }

    #[test]
    fn each_mystery_week_gives_one_new_surprise() {
        let week =
            |p: &str, at| Completion { challenge: challenges::MYSTERY.id.into(), period: p.into(), at };
        let all = [
            "2026-12-07",
            "2026-12-14",
            "2026-12-21",
            "2026-12-28",
            "2027-01-04",
            "2027-01-11",
            "2027-01-18",
        ];
        let mut granted: Vec<(String, String)> = Vec::new();
        let mut completions = Vec::new();
        for (i, p) in all.iter().enumerate() {
            completions.push(week(p, i as i64));
            let e =
                Earned { achievements: &[], completions: &completions, collections: &[], granted: &granted };
            let got = due(&e);
            assert_eq!(due(&e), got, "the same answer every time");
            let left = CHARMS.iter().filter(|(_, u)| *u == Unlock::Mystery).count() - granted.len();
            assert_eq!(got.len(), left.min(1), "one a week until all are found");
            granted.extend(got.into_iter().map(|g| (g.charm.to_string(), g.source)));
        }
        // Catching up on all of them at once gives different charms too.
        let e = Earned { achievements: &[], completions: &completions, collections: &[], granted: &[] };
        let mut ids: Vec<_> = due(&e).into_iter().map(|g| g.charm).collect();
        ids.sort_unstable();
        ids.dedup();
        assert_eq!(ids.len(), granted.len());
    }

    /// The preview's copy (`mockRewards.test.ts`) checks the same picks.
    #[test]
    fn known_mystery_for_the_preview_copy() {
        let c = [Completion { challenge: "w_mystery".into(), period: "2026-12-21".into(), at: 1 }];
        let e = Earned { achievements: &[], completions: &c, collections: &[], granted: &[] };
        assert_eq!(due(&e)[0].charm, "mushroom");
    }

    #[test]
    fn collections_complete_when_every_item_is_owned() {
        let own = |ids: &[(&str, i64)]| ids.iter().map(|(i, a)| (i.to_string(), *a)).collect::<Vec<_>>();
        assert!(complete_collections(&own(&[("cloudy", 1), ("moonlight", 2), ("starry", 3)])).is_empty());
        let done =
            complete_collections(&own(&[("cloudy", 1), ("moonlight", 9), ("starry", 3), ("little_sun", 4)]));
        assert_eq!(done, [("sky", 9)]);
        let e =
            Earned { achievements: &[], completions: &[], collections: &[("sky".into(), 9)], granted: &[] };
        assert_eq!(due(&e), [Grant { charm: "rainbow", source: "collection:sky".into(), at: 9 }]);
    }

    #[test]
    fn accessories_are_free() {
        for (charm, u) in CHARMS {
            assert_eq!(usable(charm, &[]), u == Unlock::Free);
        }
        assert!(usable("teddy", &["teddy".to_string()]));
    }
}
