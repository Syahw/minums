//! Charm rewards: which achievement earns which charm. The catalog itself
//! (names, artwork, rarity) ships with the UI (`src/charms/catalog.ts`); a test
//! there checks that this table and the catalog agree.

/// `(charm id, achievement id)`. A charm is granted once, the first time its
/// achievement is earned (including achievements earned before charms existed).
pub const CHARM_REWARDS: [(&str, &str); 5] = [
    ("droplet", "hydration_hero"),
    ("berry", "consistency"),
    ("cloudy", "water_warrior"),
    ("moonlight", "fortnight"),
    ("teddy", "monthly"),
];

/// Accessories everyone has (no achievement needed). The catalog marks them
/// with `unlock: null`; a test there checks the two lists agree.
pub const FREE_CHARMS: [&str; 4] = ["bow", "tassel", "carabiner", "beads"];

/// Can this charm go on a bottle, given the charms the user has earned?
pub fn usable(charm: &str, earned: &[String]) -> bool {
    FREE_CHARMS.contains(&charm) || earned.iter().any(|e| e == charm)
}

/// The charms an achievement earns.
pub fn rewards_for(achievement: &str) -> impl Iterator<Item = &'static str> + '_ {
    CHARM_REWARDS.iter().filter(move |(_, a)| *a == achievement).map(|(c, _)| *c)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::hydration::ACHIEVEMENTS;

    #[test]
    fn every_reward_comes_from_a_real_achievement_once() {
        for (charm, achievement) in CHARM_REWARDS {
            assert!(ACHIEVEMENTS.contains(&achievement), "{charm}: unknown achievement {achievement}");
            assert_eq!(CHARM_REWARDS.iter().filter(|(c, _)| *c == charm).count(), 1, "{charm} listed twice");
        }
        assert_eq!(rewards_for("monthly").collect::<Vec<_>>(), ["teddy"]);
        assert_eq!(rewards_for("first_sip").count(), 0);
    }

    #[test]
    fn accessories_are_free_and_never_rewards() {
        for free in FREE_CHARMS {
            assert!(!CHARM_REWARDS.iter().any(|(c, _)| *c == free), "{free} is both free and a reward");
            assert!(usable(free, &[]));
        }
        assert!(!usable("teddy", &[]));
        assert!(usable("teddy", &["teddy".to_string()]));
    }
}
