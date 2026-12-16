// Display metadata for achievements. Unlock rules live in Rust
// (`hydration.rs::qualifying_achievements`); ids must match.

export type Glyph = "drop" | "half" | "crown" | "sun" | "waves" | "flame" | "shield" | "splash" | "moon" | "star" | "ocean";

export interface AchievementMeta {
  id: string;
  title: string;
  description: string;
  glyph: Glyph;
  /** Two-stop medal gradient. */
  colors: [string, string];
}

export const ACHIEVEMENTS: AchievementMeta[] = [
  { id: "first_sip", title: "First Sip", description: "Log your very first drink.", glyph: "drop", colors: ["#7fe6ff", "#3b82f6"] },
  { id: "halfway", title: "Halfway There", description: "Reach 50% of your daily goal.", glyph: "half", colors: ["#a5f3fc", "#06b6d4"] },
  { id: "hydration_hero", title: "Hydration Hero", description: "Reach 100% of your daily goal.", glyph: "crown", colors: ["#fde68a", "#f59e0b"] },
  { id: "early_bird", title: "Early Bird", description: "Log a drink between 5 and 9 am.", glyph: "sun", colors: ["#fed7aa", "#fb923c"] },
  { id: "steady_flow", title: "Steady Flow", description: "Log 8 drinks in a single day.", glyph: "waves", colors: ["#99f6e4", "#14b8a6"] },
  { id: "consistency", title: "Consistency", description: "Reach your goal 3 days in a row.", glyph: "flame", colors: ["#fecaca", "#f43f5e"] },
  { id: "water_warrior", title: "Water Warrior", description: "Reach your goal 7 days in a row.", glyph: "shield", colors: ["#c4b5fd", "#7c3aed"] },
  { id: "overflow", title: "Overflow", description: "Hit 150% of your goal in a day.", glyph: "splash", colors: ["#bae6fd", "#0284c7"] },
  { id: "fortnight", title: "Fortnight Flow", description: "Reach your goal 14 days in a row.", glyph: "moon", colors: ["#e9d5ff", "#a855f7"] },
  { id: "monthly", title: "Full Moon Month", description: "Reach your goal 30 days in a row.", glyph: "star", colors: ["#fde7f3", "#e879a6"] },
  { id: "ocean", title: "Ocean", description: "Drink 100 litres with Minums.", glyph: "ocean", colors: ["#93c5fd", "#1d4ed8"] },
];

export const achievementById = (id: string) => ACHIEVEMENTS.find((a) => a.id === id);

/** Streak lengths worth a little celebration. */
export const STREAK_MILESTONES = [3, 7, 14, 30, 50, 100, 365];
