//! Friendly, rotating reminder copy. Context-aware so the island feels like
//! it's paying attention rather than repeating itself.

use std::collections::VecDeque;
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Context {
    Regular,
    Morning,
    WelcomeBack,
    Focus,
    AlmostThere,
    GoalMet,
}

impl Context {
    pub fn kind(self) -> &'static str {
        match self {
            Context::Regular => "regular",
            Context::Morning => "morning",
            Context::WelcomeBack => "welcome_back",
            Context::Focus => "focus",
            Context::AlmostThere => "almost",
            Context::GoalMet => "bonus",
        }
    }
}

const REGULAR: &[&str] = &[
    "Hey, time to hydrate! 💧",
    "A little sip goes a long way.",
    "Your future self says thanks.",
    "Water break? Water break.",
    "Quick refill, then back to it.",
    "Psst — your glass misses you.",
    "Hydration check-in!",
    "Sip, sip, hooray.",
    "Stay fresh. Take a sip.",
    "Small sips, big difference.",
    "Your brain is ~75% water. Top it up.",
    "Time for a little hydration!",
];
const MORNING: &[&str] = &[
    "Good morning! Start with a glass of water.",
    "Rise and hydrate ☀️",
    "First sip of the day sets the tone.",
];
const WELCOME_BACK: &[&str] = &[
    "Welcome back! Perfect time for a sip.",
    "Good to see you. Water first?",
    "Back at it? Grab some water on the way.",
];
const FOCUS: &[&str] = &[
    "You've been focused for a while. Take a water break!",
    "Deep work deserves a refill.",
    "Great focus. Now stretch and sip.",
];
const ALMOST: &[&str] = &[
    "So close to your goal — one more glass!",
    "Final stretch. You've got this 💪",
    "Just a little more to hit today's goal.",
];
const GOAL_MET: &[&str] = &[
    "Goal done — a bonus sip never hurts.",
    "Already crushed it today. Keep it flowing.",
    "Hydration hero mode: maintain.",
];

/// Picks messages without repeating any of the last few.
#[derive(Default)]
pub struct MessagePicker {
    recent: VecDeque<&'static str>,
}

impl MessagePicker {
    pub fn pick(&mut self, ctx: Context) -> &'static str {
        let pool = match ctx {
            Context::Regular => REGULAR,
            Context::Morning => MORNING,
            Context::WelcomeBack => WELCOME_BACK,
            Context::Focus => FOCUS,
            Context::AlmostThere => ALMOST,
            Context::GoalMet => GOAL_MET,
        };
        let seed = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.subsec_nanos() as usize ^ d.as_secs() as usize)
            .unwrap_or(0);
        let fresh: Vec<&'static str> = pool.iter().copied().filter(|m| !self.recent.contains(m)).collect();
        let choices = if fresh.is_empty() { pool.to_vec() } else { fresh };
        let msg = choices[seed % choices.len()];
        self.recent.push_back(msg);
        while self.recent.len() > 4 {
            self.recent.pop_front();
        }
        msg
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn does_not_repeat_recent() {
        let mut p = MessagePicker::default();
        let mut last = Vec::new();
        for _ in 0..40 {
            let m = p.pick(Context::Regular);
            assert!(!last.iter().rev().take(4).any(|x| *x == m), "repeated {m}");
            last.push(m);
        }
    }
}
