// In-browser stand-in for the Rust shell, used by `npm run dev` outside Tauri.
// It mirrors the real behaviour closely enough for UI work, and exposes
// `window.minums` helpers to trigger reminders and summaries on demand.
// The Rust implementation remains the source of truth.

import { activateDesign, deleteDesign, duplicateDesign, forgetBottle, listDesigns, renameDesign, saveDesign, wornSet } from "../charms/designBook";
import { FREE_CHARM_IDS } from "../charms/catalog";
import { board as rewardsBoard, grantAll, progressChallenges, weekStart, type Completion } from "./mockRewards";
import { ACHIEVEMENTS } from "./achievements";
import { mockDay, mockOverview, mockPeriod } from "./mockInsights";
import type { Backend, BackendEvents } from "./backend";
import type {
  Bottle,
  Capabilities,
  CharmDesign,
  UserCharm,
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
/** A charm the Studio tab was asked to try on (see `openStudio`). */
const STUDIO_REQUEST = "minums.mock.studioRequest";

export const WEB_CAPABILITIES: Capabilities = {
  island: true,
  tray: true,
  autostart: true,
  updater: true,
  reconstruction: false,
  idleDetection: true,
  chime: true,
};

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
  bottle3d: true,
  pet: "none",
  moods: true,
  waterSounds: true,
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
  bottles: Bottle[];
  activeBottleId: number | null;
  nextBottleId: number;
  designs: CharmDesign[];
  nextDesignId: number;
  charms: UserCharm[];
  completions: Completion[];
  collectionsDone: Record<string, number>;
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
      s.bottles = (s.bottles ?? []).map((b) => ({ ...b, drinkType: b.drinkType ?? "water", ice: !!b.ice }));
      s.activeBottleId ??= null;
      s.nextBottleId ??= 1;
      s.designs ??= [];
      s.nextDesignId ??= 1;
      s.charms ??= [];
      s.completions ??= [];
      s.collectionsDone ??= {};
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
    bottles: [],
    activeBottleId: null,
    nextBottleId: 1,
    designs: [],
    nextDesignId: 1,
    charms: [],
    completions: [],
    collectionsDone: {},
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

  const insightInput = () => {
    const k = streak();
    return {
      drinks: st.drinks,
      goals: st.goals,
      defaultGoal: st.settings.dailyGoalMl,
      dayStartHour: st.settings.dayStartHour,
      today: today(),
      streak: [k.current, k.longest] as [number, number],
    };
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
      bottles: st.bottles.map((b) => ({ ...b, charms: wornSet(st, b.id) })),
      charms: st.charms,
      activeBottleId: st.bottles.some((b) => b.id === st.activeBottleId) ? st.activeBottleId : null,
      platform: "web",
      capabilities: WEB_CAPABILITIES,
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

  // Undoing a drink returns what it took to its bottle (never overfilling).
  const giveBack = (d: Drink) => {
    const b = st.bottles.find((x) => x.id === d.bottleId);
    if (b && d.bottleMl) b.currentMl = Math.min(b.capacityMl, b.currentMl + d.bottleMl);
  };
  const clampName = (n: string) => n.trim().slice(0, 60) || "My bottle";
  const findBottle = (id: number) => {
    const b = st.bottles.find((x) => x.id === id);
    if (!b) throw new Error("That bottle no longer exists");
    return b;
  };
  // Imported models are kept in memory only (localStorage is too small for them).
  const importedModels = new Map<number, ArrayBuffer>();
  const addBottle = (b: Omit<Bottle, "id" | "createdAt" | "updatedAt" | "drinkType" | "ice">): Bottle => {
    const now = Date.now();
    const bottle: Bottle = { ...b, drinkType: "water", ice: false, id: st.nextBottleId++, createdAt: now, updatedAt: now };
    st.bottles.push(bottle);
    if (!st.bottles.some((x) => x.id === st.activeBottleId)) st.activeBottleId = bottle.id;
    save();
    emit();
    return bottle;
  };

  // Challenges and rewards follow the native rules (`mockRewards.ts` mirrors
  // `challenges.rs` and `charms.rs`): each challenge once per period, each charm once.
  const challengeData = () => {
    const days = new Map<string, { ml: number; drinks: number; goal: number }>();
    for (const d of st.drinks) {
      const x = days.get(d.day) ?? { ml: 0, drinks: 0, goal: st.goals[d.day] ?? st.settings.dailyGoalMl };
      x.ml += d.amountMl;
      x.drinks += 1;
      days.set(d.day, x);
    }
    const t = today();
    // This week's: the mystery looks at every day of it.
    const sips = st.drinks.filter((d) => d.day >= weekStart(t)).map((d) => ({ day: d.day, hour: new Date(d.loggedAt).getHours(), ml: d.amountMl }));
    return { days, sips, defaultGoal: st.settings.dailyGoalMl, today: t };
  };
  const grantEarnedCharms = (): string[] => grantAll(st);
  progressChallenges(st, challengeData(), Date.now());
  if (grantEarnedCharms().length) save();

  // Charm designs follow the native rules (see `charms/designBook.ts`).
  const changed = <T,>(v: T): T => {
    save();
    emit();
    return v;
  };

  const api: Backend = {
    isNative: false,
    async markCharmsSeen(ids) {
      st.charms.forEach((c) => {
        if (ids.includes(c.charmId)) c.seen = true;
      });
      changed(null);
    },
    async charmDesigns(bottleId) {
      return listDesigns(st, bottleId);
    },
    async saveCharmDesign(bottleId, id, set, name) {
      findBottle(bottleId);
      const earned = new Set([...st.charms.map((c) => c.charmId), ...FREE_CHARM_IDS]);
      const mine = { ...set, placements: set.placements.filter((p) => earned.has(p.charmId)) };
      return changed(saveDesign(st, bottleId, id, mine, name));
    },
    async renameCharmDesign(id, name) {
      return changed(renameDesign(st, id, name));
    },
    async duplicateCharmDesign(id) {
      return changed(duplicateDesign(st, id));
    },
    async deleteCharmDesign(id) {
      changed(deleteDesign(st, id));
    },
    async activateCharmDesign(bottleId, id) {
      changed(activateDesign(st, bottleId, id));
    },
    async createBottle(nb) {
      const existing = nb.scanId ? st.bottles.find((b) => b.scanId === nb.scanId) : undefined;
      if (existing) return existing;
      const capacityMl = Math.max(50, Math.min(5000, Math.round(nb.capacityMl)));
      return addBottle({
        name: clampName(nb.name),
        kind: nb.scanId ? "scan" : "sample",
        sampleId: nb.sampleId ?? null,
        scanId: nb.scanId ?? null,
        capacityMl,
        currentMl: Math.min(capacityMl, nb.currentMl ?? capacityMl),
        profile: null,
      });
    },
    async importBottle(name, glb) {
      const b = addBottle({ name: clampName(name), kind: "import", sampleId: null, scanId: null, capacityMl: 750, currentMl: 750, profile: null });
      importedModels.set(b.id, glb);
      return b;
    },
    async updateBottle(id, patch) {
      const b = findBottle(id);
      if (patch.name !== undefined) b.name = clampName(patch.name);
      if (patch.capacityMl !== undefined) b.capacityMl = Math.max(50, Math.min(5000, Math.round(patch.capacityMl)));
      if (patch.currentMl !== undefined) b.currentMl = Math.round(patch.currentMl);
      b.currentMl = Math.max(0, Math.min(b.capacityMl, b.currentMl));
      if (patch.drinkType !== undefined) b.drinkType = patch.drinkType;
      if (patch.ice !== undefined) b.ice = patch.ice;
      b.updatedAt = Date.now();
      save();
      emit();
      return { ...b };
    },
    async refillBottle(id) {
      return api.updateBottle(id, { currentMl: findBottle(id).capacityMl });
    },
    async setActiveBottle(id) {
      st.activeBottleId = id !== null && st.bottles.some((b) => b.id === id) ? id : null;
      save();
      emit();
    },
    async deleteBottle(id) {
      st.bottles = st.bottles.filter((b) => b.id !== id);
      forgetBottle(st, id);
      st.drinks.forEach((d) => {
        if (d.bottleId === id) d.bottleId = null;
      });
      if (st.activeBottleId === id) st.activeBottleId = null;
      importedModels.delete(id);
      save();
      emit();
    },
    async setBottleProfile(id, profile) {
      findBottle(id).profile = profile;
      save();
      emit();
    },
    async detachDrink(id) {
      const d = st.drinks.find((x) => x.id === id);
      if (!d || d.bottleId == null) return false;
      giveBack(d);
      d.bottleId = null;
      d.bottleMl = 0;
      save();
      emit();
      return true;
    },
    async saveShare(ext, data) {
      const name = `minums-bottle.${ext}`;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([data]));
      a.download = name;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      return name;
    },
    async bottleModel(id) {
      const m = importedModels.get(id);
      if (!m) throw new Error("The browser preview keeps imported models only until the page reloads.");
      return m;
    },
    getSnapshot: async () => snapshot(),
    async logDrink(amountMl, drinkType = "water", fromBottle = true) {
      const now = Date.now();
      const day = today();
      st.goals[day] ??= st.settings.dailyGoalMl;
      const before = st.drinks.filter((d) => d.day === day).reduce((a, d) => a + d.amountMl, 0);
      const bottle = fromBottle ? st.bottles.find((b) => b.id === st.activeBottleId) : undefined;
      const taken = bottle ? Math.min(amountMl, bottle.currentMl) : 0;
      if (bottle) {
        bottle.currentMl -= taken;
        bottle.updatedAt = now;
      }
      const drink: Drink = { id: st.nextId++, amountMl, drinkType: bottle?.drinkType ?? drinkType, loggedAt: now, day, bottleId: bottle?.id ?? null, bottleMl: taken };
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
        monthly: k.current >= 30,
        ocean: lifetime >= 100_000,
      };
      const unlocked = Object.entries(rules)
        .filter(([id, ok]) => ok && !st.achievements[id])
        .map(([id]) => id);
      unlocked.forEach((id) => (st.achievements[id] = now));
      const challenges = progressChallenges(st, challengeData(), now);
      const charms = grantEarnedCharms();
      save();
      const payload: LoggedPayload = {
        drink,
        totalMl: total,
        goalMl: goal,
        goalReached: before < goal && total >= goal,
        unlocked,
        charms,
        challenges,
        streak: k,
      };
      handlers.logged(payload);
      emit();
    },
    async undoLast() {
      const t = today();
      const idx = st.drinks.map((d) => d.day).lastIndexOf(t);
      if (idx < 0) return false;
      giveBack(st.drinks[idx]);
      st.drinks.splice(idx, 1);
      save();
      emit();
      return true;
    },
    async deleteDrink(id) {
      const d = st.drinks.find((x) => x.id === id);
      if (d) giveBack(d);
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
    setIslandHit: async () => null,
    onIsland: async () => () => {},
    hideIsland: async () => {},
    resetIslandPosition: async () => {},
    getSummary: async (day) => summary(day),
    insightsOverview: async () => mockOverview(insightInput()),
    rewardsBoard: async () => rewardsBoard(st, challengeData(), streak().current),
    insightsPeriod: async (period, anchor) => mockPeriod(insightInput(), period, anchor),
    insightsDay: async (day) => mockDay(insightInput(), day),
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
    openStudio: async (charm) => {
      // The Studio is another tab here: the request goes through localStorage.
      if (charm) localStorage.setItem(STUDIO_REQUEST, charm);
      window.open("/studio.html", "minums-studio");
    },
    takeStudioRequest: async () => {
      const charm = localStorage.getItem(STUDIO_REQUEST);
      localStorage.removeItem(STUDIO_REQUEST);
      return charm;
    },
    startDragging: async () => {},
    async subscribe(h) {
      subscribers.add(h);
      const onStorage = (e: StorageEvent) => {
        if (e.key === STUDIO_REQUEST && e.newValue) h.studioRequest?.();
      };
      window.addEventListener("storage", onStorage);
      return () => {
        subscribers.delete(h);
        window.removeEventListener("storage", onStorage);
      };
    },
  };

  let mockUpdate: UpdateInfo | null = null;

  // Dev helpers for exploring states from the browser console / dev bar.
  (window as unknown as { minums: object }).minums = {
    backend: api,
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
          st.drinks.push({ id: st.nextId++, amountMl: a, drinkType: "water", loggedAt: new Date(y, m - 1, d, 9 + j * 2).getTime(), day, bottleId: null, bottleMl: 0 }),
        );
      }
      save();
      emit();
    },
    /** `days` of varied, realistic history before today (for Insights previews). */
    seedHistory(days = 60) {
      const t = today();
      let seed = 11;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let i = days; i >= 1; i--) {
        const day = shiftDay(t, -i);
        const [y, m, d] = day.split("-").map(Number);
        const weekend = [0, 6].includes(new Date(y, m - 1, d).getDay());
        if (rnd() < (weekend ? 0.35 : 0.08)) continue; // a day off now and then
        // Mornings get steadier over time; afternoons have the long gaps.
        const slots = [8 + rnd() * 1.2, 10 + rnd(), 11.2 + rnd() * 0.6, 13 + rnd(), 17 + rnd() * 1.5, 20 + rnd() * 1.5];
        for (const h of slots) {
          if (rnd() < 0.12) continue;
          const at = new Date(y, m - 1, d, Math.floor(h), Math.floor((h % 1) * 60)).getTime();
          st.drinks.push({ id: st.nextId++, amountMl: [250, 300, 350, 400][Math.floor(rnd() * 4)], drinkType: "water", loggedAt: at, day, bottleId: null, bottleMl: 0 });
        }
      }
      // As at the app's launch: this week's, month's and season's challenges catch up.
      progressChallenges(st, challengeData(), Date.now());
      grantEarnedCharms();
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
