// Mirrors `src-tauri/src/model.rs`. Keep the two in sync.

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
}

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
  createdAt: number;
  updatedAt: number;
  /** Shape measured from its 3D model ([radius, height] points), for 2D drawings. */
  profile: BottleProfile | null;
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
  /** Drinks are taken from this bottle unless logged as "not from my bottle". */
  activeBottleId: number | null;
  platform: "macos" | "windows" | "linux" | "web";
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
  streak: Streak;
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
