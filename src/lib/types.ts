// Mirrors `src-tauri/src/core/model.rs`. Keep the two in sync.

export interface Settings {
  dailyGoalMl: number;
  quickAmountMl: number;
  dayStartHour: number;
  remindersEnabled: boolean;
  intervalMin: number;
  activeStartMin: number;
  activeEndMin: number;
  /** 0 = Monday … 6 = Sunday */
  activeDays: number[];
  quietEnabled: boolean;
  quietStartMin: number;
  quietEndMin: number;
  snoozeMin: number;
  pauseWhenIdle: boolean;
  idleThresholdMin: number;
  systemNotifications: boolean;
  theme: "dark" | "light" | "system";
  showCountdown: boolean;
  launchAtLogin: boolean;
  dailySummary: boolean;
  reminderSound: boolean;
  autoCheckUpdates: boolean;
  /** Show the bottle in use in 3D on the dashboard (off: a flat drawing). */
  bottle3d: boolean;
  /** The companion living in the bottle. */
  pet: PetKind | "none";
  /** The bottle's water reflects the day: dusk, snow in December, a glow on a long streak. */
  moods: boolean;
  /** Soft water sounds that follow the bottle's movement. */
  waterSounds: boolean;
}

export type PetKind = "fish" | "axolotl";
/** What a bottle can hold (see `look/drinks.ts`). */
export type DrinkType = "water" | "sparkling" | "tea" | "coffee" | "juice";

export interface UpdateInfo {
  version: string;
  current: string;
  notes: string | null;
}

/** Pushed by the shell while an update is found / installed. */
export type UpdateEvent =
  | { state: "available"; info: UpdateInfo }
  | { state: "downloading"; downloaded: number; total: number | null }
  | { state: "installing" }
  | { state: "upToDate" }
  | { state: "failed"; message: string };

export interface Drink {
  id: number;
  amountMl: number;
  drinkType: string;
  /** epoch ms */
  loggedAt: number;
  day: string;
  /** The bottle it came from, and how much it took (less when the bottle ran out). */
  bottleId: number | null;
  bottleMl: number;
}

/** A bottle the user owns. Its contents are separate from daily intake. */
export interface Bottle {
  id: number;
  name: string;
  kind: "sample" | "scan" | "import";
  sampleId: string | null;
  scanId: string | null;
  capacityMl: number;
  currentMl: number;
  /** What's in it: drinks taken from it are logged as this. */
  drinkType: DrinkType;
  ice: boolean;
  createdAt: number;
  updatedAt: number;
  /** Shape measured from its 3D model ([radius, height] points), for 2D drawings. */
  profile: BottleProfile | null;
  /** The charm design it's wearing, if any. */
  charms?: CharmSet | null;
}

type Vec3 = [number, number, number];

/** One charm on a bottle (normalised bottle space). */
export interface CharmPlacement {
  key: string;
  charmId: string;
  anchorId: string;
  position: Vec3;
  rotation: Vec3;
  scale: number;
  swing?: number;
}

/** A hook point the user placed on a bottle. */
export interface HookPoint {
  id: string;
  label: string;
  at: Vec3;
}

/** A recoloured or refinished part of the bottle (`body`, `cap`, …). */
export interface PartLook {
  part: string;
  /** `#rrggbb`; absent keeps the part's own colour. */
  color?: string | null;
  /** A finish id (see `look/finishes.ts`); absent keeps the part's own material. */
  finish?: string | null;
}

/** A sticker on the bottle, in cylindrical bottle coordinates. */
export interface StickerPlacement {
  key: string;
  stickerId: string;
  /** Angle round the bottle (rad, as `azimuthOf`) and height (0 = base, 1 = top). */
  angle: number;
  y: number;
  /** Turn on the surface (rad). */
  rotation: number;
  /** 1 = standard size. */
  size: number;
}

/** How a design restyles the bottle itself. */
export interface Look {
  parts: PartLook[];
  stickers: StickerPlacement[];
}

/** What a design puts on the bottle. */
export interface CharmSet {
  placements: CharmPlacement[];
  points: HookPoint[];
  /** Missing on designs saved before looks existed. */
  look?: Look;
}

/** A charm the user has earned. */
export interface UserCharm {
  charmId: string;
  unlockedAt: number;
  /** The achievement that earned it. */
  achievement: string;
  /** False until seen in Bottle Studio ("New"). */
  seen: boolean;
}

/** A saved charm design. A bottle wears at most one (`active`). */
export interface CharmDesign extends CharmSet {
  id: number;
  bottleId: number;
  name: string;
  active: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface BottleProfile {
  outline: [number, number][];
  cavity: [number, number][];
  /** Rotation that stood the model up when measured (quaternion x, y, z, w). */
  orientation?: [number, number, number, number] | null;
}

export interface NewBottle {
  name: string;
  sampleId?: string;
  scanId?: string;
  capacityMl: number;
  currentMl?: number;
}

export interface BottlePatch {
  name?: string;
  capacityMl?: number;
  currentMl?: number;
  drinkType?: DrinkType;
  ice?: boolean;
}

export interface DayStat {
  day: string;
  totalMl: number;
  goalMl: number;
  drinks: number;
  met: boolean;
}

export interface Streak {
  current: number;
  longest: number;
  todayMet: boolean;
}

export interface AchievementState {
  id: string;
  unlockedAt: number | null;
}

export type ReminderState =
  | "disabled"
  | "scheduled"
  | "snoozed"
  | "paused"
  | "outside_hours"
  | "quiet"
  | "away"
  | "due";

export interface ReminderStatus {
  state: ReminderState;
  nextAt: number | null;
  pausedUntil: number | null;
  snoozedUntil: number | null;
  pending: boolean;
}

/** What this platform supports. Settings hides rows that don't apply. */
export interface Capabilities {
  island: boolean;
  tray: boolean;
  autostart: boolean;
  updater: boolean;
  reconstruction: boolean;
  idleDetection: boolean;
  chime: boolean;
}

export interface Snapshot {
  today: { day: string; goalMl: number; totalMl: number; drinks: Drink[] };
  settings: Settings;
  reminder: ReminderStatus;
  streak: Streak;
  week: DayStat[];
  achievements: AchievementState[];
  lifetime: { totalMl: number; drinks: number; daysTracked: number };
  suggestedMl: number;
  widgetHidden: boolean;
  bottles: Bottle[];
  /** Charms the user has earned. */
  charms: UserCharm[];
  /** Drinks are taken from this bottle unless logged as "not from my bottle". */
  activeBottleId: number | null;
  platform: "macos" | "windows" | "linux" | "ios" | "android" | "web";
  capabilities: Capabilities;
  version: string;
}

export interface ReminderPayload {
  title: string;
  body: string;
  suggestedMl: number;
  kind: "regular" | "morning" | "welcome_back" | "focus" | "almost" | "bonus";
}

export interface LoggedPayload {
  drink: Drink;
  totalMl: number;
  goalMl: number;
  goalReached: boolean;
  unlocked: string[];
  /** Charms this drink earned (achievements, challenges, collections). */
  charms: string[];
  /** Challenges this drink finished. */
  challenges?: { id: string; title: string }[];
  streak: Streak;
}

// ── challenges, seasons and collections (see `challenges.rs`, `charms.rs`) ──

export type Cadence = "daily" | "weekly" | "monthly" | "season";
export type ChallengeUnit = "ml" | "drinks" | "hours" | "days" | "challenges" | "charms";

export interface Challenge {
  id: string;
  cadence: Cadence;
  title: string;
  description: string;
  progress: number;
  target: number;
  unit: ChallengeUnit;
  /** First and last day of its period (inclusive). */
  start: string;
  end: string;
  completedAt: number | null;
  /** The charm it earns the first time, and whether it's already yours. */
  reward: string | null;
  rewardOwned: boolean;
}

export interface Season {
  id: string;
  name: string;
  blurb: string;
  start: string;
  end: string;
  daysLeft: number;
  challenges: Challenge[];
}

export interface Collection {
  id: string;
  name: string;
  items: string[];
  owned: string[];
  reward: string | null;
  season: string | null;
  /** Seasonal and over (what you earned stays yours). */
  closed: boolean;
  completedAt: number | null;
}

export interface CompletedChallenge {
  challenge: string;
  title: string;
  cadence: Cadence;
  period: string;
  completedAt: number;
}

/** The weekly mystery: a surprise charm for drinking steadily. */
export interface MysteryStatus {
  challenge: Challenge;
  /** The charm this week's mystery turned out to be, once earned. */
  charm: string | null;
  /** Mystery charms found so far, of how many. */
  found: number;
  total: number;
}

export interface RewardsBoard {
  today: string;
  daily: Challenge[];
  weekly: Challenge[];
  monthly: Challenge[];
  mystery: MysteryStatus;
  seasons: Season[];
  collections: Collection[];
  /** Most recent first. */
  history: CompletedChallenge[];
  dailiesDone: number;
  /** Where each charm you don't have yet stands. */
  charms: CharmStatus[];
}

/** Progress toward a charm you don't have yet. `target` 1 means a yes/no goal. */
export interface CharmStatus {
  id: string;
  progress: number;
  target: number;
  unit: ChallengeUnit;
  /** `ended`: its season is over, so it can't be earned any more. */
  availability: "open" | "upcoming" | "ended";
  season: string | null;
  seasonStart: string | null;
  seasonEnd: string | null;
}

export interface DailySummary {
  day: string;
  totalMl: number;
  goalMl: number;
  drinks: number;
  met: boolean;
  currentStreak: number;
  longestStreak: number;
  isToday: boolean;
}

/** Where the island sits inside its (fixed-size) native window, in logical px. */
export interface IslandLayout {
  width: number;
  height: number;
  /** Horizontal centre of the island. */
  ax: number;
  /** Top of the compact island's box. */
  ay: number;
  /** Low on the screen: the island grows upward from the compact box's bottom. */
  growUp: boolean;
}

/** The island's visible rectangle within the window (logical px). */
export interface IslandHit {
  x: number;
  y: number;
  w: number;
  h: number;
}

// ── Hydration insights (mirrors src-tauri/src/core/insights.rs) ─────────

export type InsightPeriod = "week" | "month" | "quarter" | "half" | "year";
export type InsightTone = "positive" | "info" | "nudge";
export type DayState = "untracked" | "past" | "today" | "future";

export interface Insight {
  id: string;
  tone: InsightTone;
  text: string;
}

export interface DayPoint {
  day: string;
  totalMl: number;
  goalMl: number;
  drinks: number;
  met: boolean;
  state: DayState;
}

export interface InsightSummary {
  totalMl: number;
  drinks: number;
  /** Past days since the first drink, plus today once something is logged. */
  countedDays: number;
  trackedDays: number;
  goalDays: number;
  /** Per tracked day. */
  avgMl: number | null;
  /** 0..1 */
  goalRate: number | null;
  /** Tracked ÷ counted days, 0..1. */
  consistency: number | null;
  best: { day: string; totalMl: number } | null;
  lowest: { day: string; totalMl: number } | null;
}

export interface HourStat {
  hour: number;
  ml: number;
  drinks: number;
  days: number;
}

export interface InsightBucket {
  start: string;
  end: string;
  summary: InsightSummary;
}

export interface PeriodReport {
  period: InsightPeriod;
  start: string;
  end: string;
  today: string;
  prev: string | null;
  next: string | null;
  days: DayPoint[];
  buckets: InsightBucket[];
  summary: InsightSummary;
  /** Starts at the day-start hour. */
  hours: HourStat[];
  insights: Insight[];
  empty: boolean;
}

export interface DayReport {
  day: string;
  today: string;
  state: DayState;
  totalMl: number;
  goalMl: number;
  drinks: number;
  met: boolean;
  firstAt: number | null;
  lastAt: number | null;
  longestGap: { from: number; to: number; minutes: number } | null;
  hours: HourStat[];
  /** [loggedAt, ml] */
  points: [number, number][];
  prev: string | null;
  next: string | null;
}

export interface InsightOverview {
  empty: boolean;
  firstDay: string | null;
  totalMl: number;
  drinks: number;
  summary: InsightSummary;
  currentStreak: number;
  longestStreak: number;
  steadyPart: "morning" | "afternoon" | "evening" | "night" | null;
  patterns: Insight[];
  daysUntilPatterns: number;
}
