// In-browser stand-in for the Rust shell, used by `npm run dev` outside Tauri.
// It mirrors the real behaviour closely enough for UI work, and exposes
// `window.minums` helpers to trigger reminders and summaries on demand.
// The Rust implementation remains the source of truth.

import { ACHIEVEMENTS } from "./achievements";
import type { Backend, BackendEvents } from "./backend";
import type {
  DailySummary,
  DayStat,
  Drink,
  LoggedPayload,
  ReminderPayload,
  ReminderStatus,
  Settings,
  Snapshot,
  Streak,
  UpdateInfo,
} from "./types";

const KEY = "minums.mock.v1";

export const DEFAULT_SETTINGS: Settings = {
  dailyGoalMl: 2000,
  quickAmountMl: 250,
  dayStartHour: 0,
  remindersEnabled: true,
  intervalMin: 45,
  activeStartMin: 8 * 60,
  activeEndMin: 22 * 60,
  activeDays: [0, 1, 2, 3, 4, 5, 6],
  quietEnabled: false,
  quietStartMin: 12 * 60,
  quietEndMin: 13 * 60,
  snoozeMin: 10,
  pauseWhenIdle: true,
  idleThresholdMin: 5,
  systemNotifications: false,
  theme: "dark",
  showCountdown: true,
  launchAtLogin: false,
  dailySummary: true,
  reminderSound: true,
  autoCheckUpdates: true,
};

interface MockState {
  settings: Settings;
  drinks: Drink[];
  goals: Record<string, number>;
  achievements: Record<string, number>;
  nextId: number;
  nextDueAt: number | null;
  pending: boolean;
  snoozedUntil: number | null;
  pausedUntil: number | null;
}

const MESSAGES = [
  "Hey, time to hydrate! 💧",
  "A little sip goes a long way.",
  "Your future self says thanks.",
  "You've been focused for a while. Take a water break!",
  "Water break? Water break.",
  "Small sips, big difference.",
];

const pad = (n: number) => String(n).padStart(2, "0");
const dayKey = (t: number, startHour: number) => {
  const d = new Date(t - startHour * 3_600_000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const shiftDay = (day: string, delta: number) => {
  const [y, m, d] = day.split("-").map(Number);
  const x = new Date(y, m - 1, d + delta);
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
};

function load(): MockState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as MockState;
      s.settings = { ...DEFAULT_SETTINGS, ...s.settings };
      return s;
    }
  } catch {
    /* fall through to a fresh state */
  }
  return {
    settings: DEFAULT_SETTINGS,
    drinks: [],
    goals: {},
    achievements: {},
    nextId: 1,
    nextDueAt: null,
    pending: false,
    snoozedUntil: null,
    pausedUntil: null,
  };
}

export function createMockBackend(): Backend {
  let st = load();
  const subscribers = new Set<BackendEvents>();
  // Fan events out to every subscriber, like Tauri's event system.
  const handlers: BackendEvents = {
    snapshot: (x) => subscribers.forEach((h) => h.snapshot(x)),
    logged: (x) => subscribers.forEach((h) => h.logged(x)),
    reminder: (x) => subscribers.forEach((h) => h.reminder(x)),
    summary: (x) => subscribers.forEach((h) => h.summary(x)),
    navigate: (x) => subscribers.forEach((h) => h.navigate(x)),
    update: (x) => subscribers.forEach((h) => h.update(x)),
  };
  let msgIndex = 0;
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(st));
    } catch {
      /* storage may be unavailable (private mode); state stays in memory */
    }
  };
  const today = () => dayKey(Date.now(), st.settings.dayStartHour);
  const interval = () => st.settings.intervalMin * 60_000;

  const stats = (): DayStat[] => {
    const by = new Map<string, DayStat>();
    for (const d of st.drinks) {
      const s = by.get(d.day) ?? {
        day: d.day,
        totalMl: 0,
        drinks: 0,
        goalMl: st.goals[d.day] ?? st.settings.dailyGoalMl,
        met: false,
      };
      s.totalMl += d.amountMl;
      s.drinks += 1;
      s.met = s.totalMl >= s.goalMl;
      by.set(d.day, s);
    }
    return [...by.values()].sort((a, b) => a.day.localeCompare(b.day));
  };

  const streak = (): Streak => {
    const all = stats();
    const met = new Set(all.filter((s) => s.met).map((s) => s.day));
    const t = today();
    const todayMet = met.has(t);
    let cursor = todayMet ? t : shiftDay(t, -1);
    let current = 0;
    while (met.has(cursor)) {
      current++;
      cursor = shiftDay(cursor, -1);
    }
    let longest = 0;
    let run = 0;
    let prev: string | null = null;
    for (const s of all.filter((x) => x.met)) {
      run = prev && shiftDay(prev, 1) === s.day ? run + 1 : 1;
      longest = Math.max(longest, run);
      prev = s.day;
    }
    return { current, longest: Math.max(longest, current), todayMet };
  };

  const status = (): ReminderStatus => {
    const now = Date.now();
    const s = st.settings;
    if (!s.remindersEnabled)
      return { state: "disabled", nextAt: null, pausedUntil: null, snoozedUntil: null, pending: false };
    if (st.pausedUntil && st.pausedUntil > now)
      return { state: "paused", nextAt: null, pausedUntil: st.pausedUntil, snoozedUntil: null, pending: false };
    const snoozed = st.snoozedUntil && st.snoozedUntil > now ? st.snoozedUntil : null;
    return {
      state: st.pending ? "due" : snoozed ? "snoozed" : "scheduled",
      nextAt: Math.max(st.nextDueAt ?? now + interval(), now),
      pausedUntil: null,
      snoozedUntil: snoozed,
      pending: st.pending,
    };
  };

  const snapshot = (): Snapshot => {
    const t = today();
    const drinks = st.drinks.filter((d) => d.day === t);
    const total = drinks.reduce((a, d) => a + d.amountMl, 0);
    const all = stats();
    const week = Array.from({ length: 7 }, (_, i) => {
      const day = shiftDay(t, i - 6);
      return (
        all.find((s) => s.day === day) ?? {
          day,
          totalMl: 0,
          goalMl: st.settings.dailyGoalMl,
          drinks: 0,
          met: false,
        }
      );
    });
    const remaining = Math.max(0, st.settings.dailyGoalMl - total);
    return {
      today: { day: t, goalMl: st.settings.dailyGoalMl, totalMl: total, drinks },
      settings: st.settings,
      reminder: status(),
      streak: streak(),
      week,
      achievements: ACHIEVEMENTS.map((a) => ({ id: a.id, unlockedAt: st.achievements[a.id] ?? null })),
      lifetime: {
        totalMl: st.drinks.reduce((a, d) => a + d.amountMl, 0),
        drinks: st.drinks.length,
        daysTracked: all.length,
      },
      suggestedMl: remaining === 0 ? 150 : Math.min(400, Math.max(100, Math.round(remaining / 6 / 50) * 50)),
      widgetHidden: false,
      platform: "web",
      version: "0.1.0-web",
    };
  };

  const emit = () => handlers.snapshot(snapshot());

  const remind = () => {
    const snap = snapshot();
    st.pending = true;
    st.nextDueAt = Date.now() + interval();
    save();
    const r: ReminderPayload = {
      title: MESSAGES[msgIndex++ % MESSAGES.length],
      body: `${snap.today.totalMl.toLocaleString("en-US")} of ${snap.today.goalMl.toLocaleString("en-US")} ml today · try ${snap.suggestedMl} ml`,
      suggestedMl: snap.suggestedMl,
      kind: "regular",
    };
    handlers.reminder(r);
    emit();
  };

  const summary = (day = today()): DailySummary => {
    const s = stats().find((x) => x.day === day);
    const k = streak();
    return {
      day,
      totalMl: s?.totalMl ?? 0,
      goalMl: s?.goalMl ?? st.settings.dailyGoalMl,
      drinks: s?.drinks ?? 0,
      met: !!s?.met,
      currentStreak: k.current,
      longestStreak: k.longest,
      isToday: day === today(),
    };
  };

  const hydrated = () => {
    st.pending = false;
    st.snoozedUntil = null;
    st.nextDueAt = Date.now() + interval();
  };

  // Heartbeat.
  window.setInterval(() => {
    const now = Date.now();
    if (!st.settings.remindersEnabled) return;
    if (st.pausedUntil && now < st.pausedUntil) return;
    st.nextDueAt ??= now + interval();
    if (now >= st.nextDueAt) remind();
  }, 5000);

  const api: Backend = {
    isNative: false,
    getSnapshot: async () => snapshot(),
    async logDrink(amountMl, drinkType = "water") {
      const now = Date.now();
      const day = today();
      st.goals[day] ??= st.settings.dailyGoalMl;
      const before = st.drinks.filter((d) => d.day === day).reduce((a, d) => a + d.amountMl, 0);
      const drink: Drink = { id: st.nextId++, amountMl, drinkType, loggedAt: now, day };
      st.drinks.push(drink);
      hydrated();
      const total = before + amountMl;
      const goal = st.settings.dailyGoalMl;
      const k = streak();
      const todays = st.drinks.filter((d) => d.day === day).length;
      const lifetime = st.drinks.reduce((a, d) => a + d.amountMl, 0);
      const hour = new Date(now).getHours();
      const rules: Record<string, boolean> = {
        first_sip: true,
        halfway: total >= goal / 2,
        hydration_hero: total >= goal,
        early_bird: hour >= 5 && hour < 9,
        steady_flow: todays >= 8,
        consistency: k.current >= 3,
        water_warrior: k.current >= 7,
        overflow: total >= goal * 1.5,
        fortnight: k.current >= 14,
        ocean: lifetime >= 100_000,
      };
      const unlocked = Object.entries(rules)
        .filter(([id, ok]) => ok && !st.achievements[id])
        .map(([id]) => id);
      unlocked.forEach((id) => (st.achievements[id] = now));
      save();
      const payload: LoggedPayload = {
        drink,
        totalMl: total,
        goalMl: goal,
        goalReached: before < goal && total >= goal,
        unlocked,
        streak: k,
      };
      handlers.logged(payload);
      emit();
    },
    async undoLast() {
      const t = today();
      const idx = st.drinks.map((d) => d.day).lastIndexOf(t);
      if (idx < 0) return false;
      st.drinks.splice(idx, 1);
      save();
      emit();
      return true;
    },
    async deleteDrink(id) {
      const before = st.drinks.length;
      st.drinks = st.drinks.filter((d) => d.id !== id);
      save();
      emit();
      return st.drinks.length < before;
    },
    async updateSettings(settings) {
      const goalChanged = settings.dailyGoalMl !== st.settings.dailyGoalMl;
      const intervalChanged = settings.intervalMin !== st.settings.intervalMin;
      st.settings = settings;
      if (goalChanged) st.goals[today()] = settings.dailyGoalMl;
      if (intervalChanged) st.nextDueAt = Date.now() + interval();
      save();
      const s = snapshot();
      handlers.snapshot(s);
      return s;
    },
    async snooze(minutes) {
      const m = minutes ?? st.settings.snoozeMin;
      st.pending = false;
      st.snoozedUntil = st.nextDueAt = Date.now() + m * 60_000;
      save();
      emit();
    },
    async dismissReminder() {
      hydrated();
      save();
      emit();
    },
    async pauseReminders(minutes) {
      st.pending = false;
      st.pausedUntil = minutes == null ? Number.MAX_SAFE_INTEGER : Date.now() + minutes * 60_000;
      save();
      emit();
    },
    async resumeReminders() {
      st.pausedUntil = null;
      st.nextDueAt = Date.now() + Math.min(interval(), 10 * 60_000);
      save();
      emit();
    },
    setIslandFrame: async () => false,
    hideIsland: async () => {},
    resetIslandPosition: async () => {},
    getSummary: async (day) => summary(day),
    quit: async () => {},
    async checkForUpdate() {
      await new Promise((r) => setTimeout(r, 700));
      return mockUpdate;
    },
    async installUpdate() {
      for (let i = 1; i <= 10; i++) {
        await new Promise((r) => setTimeout(r, 150));
        handlers.update({ state: "downloading", downloaded: i * 10, total: 100 });
      }
      handlers.update({ state: "installing" });
    },
    startDragging: async () => {},
    async subscribe(h) {
      subscribers.add(h);
      return () => {
        subscribers.delete(h);
      };
    },
  };

  let mockUpdate: UpdateInfo | null = null;

  // Dev helpers for exploring states from the browser console / dev bar.
  (window as unknown as { minums: object }).minums = {
    remind,
    summary: () => handlers.summary(summary()),
    update() {
      mockUpdate = { version: "0.2.0", current: "0.1.0", notes: "Sparkly new things." };
      handlers.update({ state: "available", info: mockUpdate });
    },
    seedWeek() {
      const t = today();
      for (let i = 6; i >= 1; i--) {
        const day = shiftDay(t, -i);
        const [y, m, d] = day.split("-").map(Number);
        const amounts = i === 4 ? [300, 250, 400] : [350, 300, 250, 400, 300, 250, 300];
        amounts.forEach((a, j) =>
          st.drinks.push({ id: st.nextId++, amountMl: a, drinkType: "water", loggedAt: new Date(y, m - 1, d, 9 + j * 2).getTime(), day }),
        );
      }
      save();
      emit();
    },
    reset() {
      localStorage.removeItem(KEY);
      st = load();
      emit();
    },
  };

  return api;
}
