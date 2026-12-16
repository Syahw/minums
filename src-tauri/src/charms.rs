//! Rewards: how every charm is unlocked, the collections they belong to, and
//! which unlocks are due. One table for every source — achievements,
//! challenges, a count of daily challenges, finished collections, or free —
//! so all rewards follow the same rules: deterministic, granted once, dated
//! when they were earned, never taken back.
//!
//! The catalog itself (names, artwork, rarity) ships with the UI
//! (`src/charms/catalog.ts`); a test there checks it agrees with this table.

use crate::challenges::{self, Cadence};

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
}

pub const CHARMS: [(&str, Unlock); 15] = [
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
            Unlock::Free => None,
            Unlock::Achievement(a) => e.achievements.iter().find(|(id, _)| id == a).map(|(_, at)| *at),
            Unlock::Challenge(c) => e.completions.iter().filter(|x| x.challenge == c).map(|x| x.at).min(),
            Unlock::Dailies(n) => dailies.get(n as usize - 1).copied(),
            Unlock::Collection(c) => e.collections.iter().find(|(id, _)| id == c).map(|(_, at)| *at),
        };
        if let Some(at) = at {
            out.push(Grant { charm, source: source_key(unlock), at });
        }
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
    use super::*;
    use crate::hydration::ACHIEVEMENTS;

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
                Unlock::Free => {}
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
        let e = Earned { achievements: &ach, completions: &completions, collections: &[] };
        let got: Vec<_> = due(&e).into_iter().map(|g| (g.charm, g.source, g.at)).collect();
        assert_eq!(
            got,
            [("teddy", "monthly".to_string(), 50), ("frog", "challenge:w_goal5".to_string(), 300)],
            "first completion only; 9 dailies isn't 10"
        );

        completions.push(comp("d_spread", "day10", 500));
        let e = Earned { achievements: &ach, completions: &completions, collections: &[] };
        assert!(due(&e).iter().any(|g| g.charm == "little_sun" && g.at == 500 && g.source == "dailies:10"));
    }

    #[test]
    fn collections_complete_when_every_item_is_owned() {
        let own = |ids: &[(&str, i64)]| ids.iter().map(|(i, a)| (i.to_string(), *a)).collect::<Vec<_>>();
        assert!(complete_collections(&own(&[("cloudy", 1), ("moonlight", 2), ("starry", 3)])).is_empty());
        let done =
            complete_collections(&own(&[("cloudy", 1), ("moonlight", 9), ("starry", 3), ("little_sun", 4)]));
        assert_eq!(done, [("sky", 9)]);
        let e = Earned { achievements: &[], completions: &[], collections: &[("sky".into(), 9)] };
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
