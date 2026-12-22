// The browser preview's copy of the challenge and reward rules
// (`challenges.rs`, `charms.rs`), so the Awards tab can be tried without the
// native app. The app itself never uses this file. `mockRewards.test.ts`
// checks the ids, titles, seasons and collections against the Rust config.

import { CHARMS, EARNABLE, isMystery } from "../charms/catalog";
import type { Cadence, Challenge, ChallengeUnit, CharmStatus, Collection, RewardsBoard, Season, UserCharm } from "./types";

type Metric =
  | { k: "dayGoal" }
  | { k: "drinks"; n: number }
  | { k: "hours"; n: number }
  | { k: "drinkBefore"; hour: number }
  | { k: "shareBy"; pct: number; hour: number }
  | { k: "goalDays"; n: number }
  | { k: "steadyDays"; n: number; hours: number }
  | { k: "trackedDays"; n: number }
  | { k: "volume"; ml: number }
  | { k: "dailies"; n: number };

export interface ChallengeDef {
  id: string;
  cadence: Cadence;
  title: string;
  description: string;
  metric: Metric;
}

const def = (id: string, cadence: Cadence, title: string, description: string, metric: Metric): ChallengeDef => ({ id, cadence, title, description, metric });

export const DAILY_POOL: ChallengeDef[] = [
  def("d_goal", "daily", "Goal getter", "Reach your daily goal.", { k: "dayGoal" }),
  def("d_morning", "daily", "Morning sip", "Log a drink before 10:00.", { k: "drinkBefore", hour: 10 }),
  def("d_steady", "daily", "Steady sipper", "Log 6 drinks today.", { k: "drinks", n: 6 }),
  def("d_spread", "daily", "Spread it out", "Drink in 4 different hours today.", { k: "hours", n: 4 }),
  def("d_half_noon", "daily", "Halfway by lunch", "Reach half your goal by 13:00.", { k: "shareBy", pct: 50, hour: 13 }),
  def("d_early_most", "daily", "Ahead of the day", "Reach 75% of your goal by 17:00.", { k: "shareBy", pct: 75, hour: 17 }),
];
export const DAILY_COUNT = 3;
export const WEEKLY: ChallengeDef[] = [
  def("w_goal5", "weekly", "Five-goal week", "Reach your goal on 5 days this week.", { k: "goalDays", n: 5 }),
  def("w_every_day", "weekly", "Every single day", "Log a drink on all 7 days this week.", { k: "trackedDays", n: 7 }),
  def("w_dailies5", "weekly", "Challenge chaser", "Finish 5 daily challenges this week.", { k: "dailies", n: 5 }),
];
/** The weekly mystery: a surprise charm for steady drinking. */
export const MYSTERY = def("w_mystery", "weekly", "Mystery charm", "Sip in 4 different hours on 5 days this week.", { k: "steadyDays", n: 5, hours: 4 });
export const MONTHLY: ChallengeDef[] = [
  def("m_goal20", "monthly", "Twenty goals", "Reach your goal on 20 days this month.", { k: "goalDays", n: 20 }),
  def("m_volume", "monthly", "Forty litres", "Drink 40 litres this month.", { k: "volume", ml: 40_000 }),
  def("m_dailies20", "monthly", "Daily devotion", "Finish 20 daily challenges this month.", { k: "dailies", n: 20 }),
];
export const SEASONS = [
  {
    id: "winter-2026",
    name: "Winter Sips",
    blurb: "Stay warm and hydrated through the cold months.",
    start: "2026-12-01",
    end: "2027-02-28",
    challenges: [
      def("s_winter_goal", "season", "Warm and watered", "Reach your goal on 15 days during Winter Sips.", { k: "goalDays", n: 15 }),
      def("s_winter_days", "season", "Snow day sipper", "Log drinks on 30 days during Winter Sips.", { k: "trackedDays", n: 30 }),
    ],
  },
];
export const COLLECTIONS = [
  { id: "sky", name: "Sky Friends", items: ["cloudy", "moonlight", "starry", "little_sun"], reward: "rainbow", season: null },
  { id: "critters", name: "Little Critters", items: ["teddy", "frog", "penguin"], reward: null, season: null },
  { id: "winter-2026", name: "Winter Sips", items: ["penguin", "cocoa"], reward: null, season: "winter-2026" },
] as const;

const ALL = [...DAILY_POOL, ...WEEKLY, MYSTERY, ...MONTHLY, ...SEASONS.flatMap((s) => s.challenges)];
export const challengeById = (id: string) => ALL.find((c) => c.id === id);

// ── dates (day keys, YYYY-MM-DD) ──

const pad = (n: number) => String(n).padStart(2, "0");
const parse = (k: string) => new Date(`${k}T12:00:00`);
const key = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (k: string, n: number) => {
  const d = parse(k);
  d.setDate(d.getDate() + n);
  return key(d);
};
const daysBetween = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 86_400_000);

/** The same daily picks as `challenges::dailies_for`. */
export function dailiesFor(day: string): ChallengeDef[] {
  const M = (1n << 64n) - 1n;
  let seed = 0xcbf29ce484222325n;
  const n = dayNumber(day);
  const bytes = new DataView(new ArrayBuffer(4));
  bytes.setInt32(0, n, true);
  for (let i = 0; i < 4; i++) {
    seed ^= BigInt(bytes.getUint8(i));
    seed = (seed * 0x100000001b3n) & M;
  }
  const idx = DAILY_POOL.map((_, i) => i);
  for (let i = idx.length - 1; i >= 1; i--) {
    seed ^= seed >> 33n;
    seed = (seed * 0xff51afd7ed558ccdn) & M;
    seed ^= seed >> 29n;
    const j = Number(seed % BigInt(i + 1));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx
    .slice(0, DAILY_COUNT)
    .sort((a, b) => a - b)
    .map((i) => DAILY_POOL[i]);
}

/** chrono's `num_days_from_ce` (1 = 0001-01-01). */
export function dayNumber(day: string): number {
  const [y, m, d] = day.split("-").map(Number);
  // Days since 1970-01-01, which is day 719,163.
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000) + 719_163;
}

export const weekStart = (day: string) => addDays(day, -((parse(day).getDay() + 6) % 7));

export function period(c: ChallengeDef, day: string): [string, string, string] {
  switch (c.cadence) {
    case "daily":
      return [day, day, day];
    case "weekly": {
      const s = weekStart(day);
      return [s, addDays(s, 6), s];
    }
    case "monthly": {
      const d = parse(day);
      const s = key(new Date(d.getFullYear(), d.getMonth(), 1, 12));
      const e = key(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12));
      return [s, e, s.slice(0, 7)];
    }
    case "season": {
      const s = SEASONS.find((x) => x.challenges.some((y) => y.id === c.id))!;
      return [s.start, s.end, s.id];
    }
  }
}

export interface Day {
  ml: number;
  drinks: number;
  goal: number;
}
export interface Data {
  days: Map<string, Day>;
  /** This week's drinks: local hour and amount. */
  sips: { day: string; hour: number; ml: number }[];
  dailiesDone: string[];
  defaultGoal: number;
  today: string;
}

const EARLIEST = 4;

export function progress(c: ChallengeDef, from: string, toIn: string, data: Data): [number, number, ChallengeUnit] {
  const to = toIn < data.today ? toIn : data.today;
  const days = [...data.days.entries()].filter(([d]) => d >= from && d <= to).map(([, v]) => v);
  const sips = data.sips.filter((s) => s.day >= from && s.day <= to);
  const goalOf = (d: string) => Math.max(1, data.days.get(d)?.goal ?? data.defaultGoal);
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const m = c.metric;
  switch (m.k) {
    case "dayGoal":
      return [sum(days.map((d) => d.ml)), goalOf(from), "ml"];
    case "drinks":
      return [sum(days.map((d) => d.drinks)), m.n, "drinks"];
    case "hours":
      return [new Set(sips.map((s) => s.hour)).size, m.n, "hours"];
    case "drinkBefore":
      return [sips.some((s) => s.hour >= EARLIEST && s.hour < m.hour) ? 1 : 0, 1, "drinks"];
    case "shareBy":
      return [sum(sips.filter((s) => s.hour >= EARLIEST && s.hour < m.hour).map((s) => s.ml)), Math.ceil((goalOf(from) * m.pct) / 100), "ml"];
    case "goalDays":
      return [days.filter((d) => d.ml >= Math.max(1, d.goal)).length, m.n, "days"];
    case "steadyDays": {
      const hours = new Map<string, Set<number>>();
      for (const s of sips) hours.set(s.day, (hours.get(s.day) ?? new Set()).add(s.hour));
      return [[...hours.values()].filter((h) => h.size >= m.hours).length, m.n, "days"];
    }
    case "trackedDays":
      return [days.filter((d) => d.drinks > 0).length, m.n, "days"];
    case "volume":
      return [sum(days.map((d) => d.ml)), m.ml, "ml"];
    case "dailies":
      return [data.dailiesDone.filter((d) => d >= from && d <= to).length, m.n, "challenges"];
  }
}

const activeSeasons = (day: string) => SEASONS.filter((s) => s.start <= day && day <= s.end);

export function running(today: string): [ChallengeDef, string, string, string][] {
  const list = [...dailiesFor(today), ...WEEKLY, MYSTERY, ...MONTHLY, ...activeSeasons(today).flatMap((s) => s.challenges)];
  return list.map((c) => [c, ...period(c, today)] as [ChallengeDef, string, string, string]);
}

// ── records and rewards ──

export interface Completion {
  challenge: string;
  period: string;
  at: number;
}
export interface RewardState {
  completions: Completion[];
  collectionsDone: Record<string, number>;
  charms: UserCharm[];
  achievements: Record<string, number>;
}

const isDaily = (c: Completion) => challengeById(c.challenge)?.cadence === "daily";

/** Record finished challenges (dailies first). Returns the new ones. */
export function progressChallenges(st: RewardState, data: Omit<Data, "dailiesDone">, now: number): { id: string; title: string }[] {
  const done: { id: string; title: string }[] = [];
  const list = running(data.today).sort(([a], [b]) => Number(a.cadence !== "daily") - Number(b.cadence !== "daily"));
  for (const [c, from, to, p] of list) {
    if (st.completions.some((x) => x.challenge === c.id && x.period === p)) continue;
    const dailiesDone = st.completions.filter(isDaily).map((x) => x.period);
    const [got, target] = progress(c, from, to, { ...data, dailiesDone });
    if (got >= target) {
      st.completions.push({ challenge: c.id, period: p, at: now });
      done.push({ id: c.id, title: c.title });
    }
  }
  return done;
}

/** The source recorded with the charm a week's mystery earned. */
const mysterySource = (p: string) => `mystery:${p}`;

/** One surprise for every finished weekly mystery that hasn't given one yet (as `charms::mysteries`). */
function mysteries(st: RewardState): UserCharm[] {
  const pool = CHARMS.filter((c) => isMystery(c) && !st.charms.some((x) => x.charmId === c.id)).map((c) => c.id);
  const weeks = st.completions.filter((c) => c.challenge === MYSTERY.id).sort((a, b) => a.period.localeCompare(b.period));
  const out: UserCharm[] = [];
  for (const w of weeks) {
    const achievement = mysterySource(w.period);
    if (!pool.length || st.charms.some((x) => x.achievement === achievement)) continue;
    // FNV-1a over the week's key.
    let hash = 0xcbf29ce484222325n;
    for (const ch of w.period) hash = ((hash ^ BigInt(ch.charCodeAt(0))) * 0x100000001b3n) & ((1n << 64n) - 1n);
    const [charmId] = pool.splice(Number(hash % BigInt(pool.length)), 1);
    out.push({ charmId, unlockedAt: w.at, achievement, seen: false });
  }
  return out;
}

const sourceKey = (c: (typeof EARNABLE)[number]) =>
  c.unlock.kind === "achievement" ? c.unlock.id : c.unlock.kind === "dailies" ? `dailies:${c.unlock.count}` : c.unlock.kind === "mystery" ? "mystery" : `${c.unlock.kind}:${c.unlock.id}`;

/** Grant every due charm once, and record finished collections. Returns the new charms. */
export function grantAll(st: RewardState): string[] {
  const granted: string[] = [];
  for (let round = 0; round < 4; round++) {
    let changed = false;
    const dailies = st.completions
      .filter(isDaily)
      .map((x) => x.at)
      .sort((a, b) => a - b);
    for (const c of EARNABLE) {
      const u = c.unlock;
      if (u.kind === "mystery") continue;
      const at =
        u.kind === "achievement"
          ? st.achievements[u.id]
          : u.kind === "challenge"
            ? Math.min(...st.completions.filter((x) => x.challenge === u.id).map((x) => x.at))
            : u.kind === "dailies"
              ? dailies[u.count - 1]
              : st.collectionsDone[u.id];
      if (at == null || !Number.isFinite(at) || st.charms.some((x) => x.charmId === c.id)) continue;
      st.charms.push({ charmId: c.id, unlockedAt: at, achievement: sourceKey(c), seen: false });
      granted.push(c.id);
      changed = true;
    }
    for (const m of mysteries(st)) {
      st.charms.push(m);
      granted.push(m.charmId);
      changed = true;
    }
    for (const col of COLLECTIONS) {
      if (st.collectionsDone[col.id] != null) continue;
      const ats = col.items.map((i) => st.charms.find((x) => x.charmId === i)?.unlockedAt);
      if (ats.every((a) => a != null)) {
        st.collectionsDone[col.id] = Math.max(...(ats as number[]));
        changed = true;
      }
    }
    if (!changed) break;
  }
  return granted;
}

/** The streak medals and the streak each needs (as `hydration::STREAK_MEDALS`). */
export const STREAK_MEDALS: [string, number][] = [
  ["consistency", 3],
  ["water_warrior", 7],
  ["fortnight", 14],
  ["monthly", 30],
];

/** Progress toward each earnable charm not owned yet (as `Core::charm_statuses`). */
function charmStatuses(full: Data, owned: string[], streak: number): CharmStatus[] {
  return EARNABLE.filter((c) => !owned.includes(c.id)).flatMap((c): CharmStatus[] => {
    const u = c.unlock;
    let season: (typeof SEASONS)[number] | undefined;
    let got: number, target: number, unit: ChallengeUnit;
    if (u.kind === "achievement") {
      const n = STREAK_MEDALS.find(([m]) => m === u.id)?.[1];
      [got, target, unit] = n ? [streak, n, "days"] : [0, 1, "days"];
    } else if (u.kind === "challenge") {
      const def = challengeById(u.id);
      if (!def) return [];
      season = SEASONS.find((s) => s.challenges.some((x) => x.id === u.id));
      const [from, to] = period(def, full.today);
      [got, target, unit] = progress(def, from, to, full);
    } else if (u.kind === "mystery") {
      const [from, to] = period(MYSTERY, full.today);
      [got, target, unit] = progress(MYSTERY, from, to, full);
    } else if (u.kind === "dailies") {
      [got, target, unit] = [full.dailiesDone.length, u.count, "challenges"];
    } else {
      const col = COLLECTIONS.find((x) => x.id === u.id);
      if (!col) return [];
      [got, target, unit] = [col.items.filter((i) => owned.includes(i)).length, col.items.length, "charms"];
    }
    const availability = season && full.today > season.end ? "ended" : season && full.today < season.start ? "upcoming" : "open";
    return [
      {
        id: c.id,
        progress: Math.min(got, target),
        target,
        unit,
        availability,
        season: season?.name ?? null,
        seasonStart: season?.start ?? null,
        seasonEnd: season?.end ?? null,
      },
    ];
  });
}

export function board(st: RewardState, data: Omit<Data, "dailiesDone">, streak = 0): RewardsBoard {
  const dailiesDone = st.completions.filter(isDaily).map((x) => x.period);
  const full: Data = { ...data, dailiesDone };
  const owned = st.charms.map((c) => c.charmId);
  const view = (c: ChallengeDef): Challenge => {
    const [from, to, p] = period(c, data.today);
    const [got, target, unit] = progress(c, from, to, full);
    const reward = CHARMS.find((x) => x.unlock?.kind === "challenge" && x.unlock.id === c.id)?.id ?? null;
    return {
      id: c.id,
      cadence: c.cadence,
      title: c.title,
      description: c.description,
      progress: Math.min(got, target),
      target,
      unit,
      start: from,
      end: to,
      completedAt: st.completions.find((x) => x.challenge === c.id && x.period === p)?.at ?? null,
      reward,
      rewardOwned: !!reward && owned.includes(reward),
    };
  };
  const seasons: Season[] = activeSeasons(data.today).map((s) => ({
    id: s.id,
    name: s.name,
    blurb: s.blurb,
    start: s.start,
    end: s.end,
    daysLeft: Math.max(0, daysBetween(data.today, s.end) + 1),
    challenges: s.challenges.map(view),
  }));
  const collections: Collection[] = COLLECTIONS.map((c) => ({
    id: c.id,
    name: c.name,
    items: [...c.items],
    owned: c.items.filter((i) => owned.includes(i)),
    reward: c.reward,
    season: c.season,
    closed: !!c.season && SEASONS.some((s) => s.id === c.season && s.end < data.today),
    completedAt: st.collectionsDone[c.id] ?? null,
  }));
  return {
    today: data.today,
    daily: dailiesFor(data.today).map(view),
    weekly: WEEKLY.map(view),
    monthly: MONTHLY.map(view),
    mystery: {
      challenge: view(MYSTERY),
      charm: st.charms.find((c) => c.achievement === mysterySource(period(MYSTERY, data.today)[2]))?.charmId ?? null,
      found: CHARMS.filter((c) => isMystery(c) && owned.includes(c.id)).length,
      total: CHARMS.filter(isMystery).length,
    },
    seasons,
    collections,
    history: [...st.completions]
      .reverse()
      .slice(0, 40)
      .flatMap((x) => {
        const c = challengeById(x.challenge);
        return c ? [{ challenge: x.challenge, title: c.title, cadence: c.cadence, period: x.period, completedAt: x.at }] : [];
      }),
    dailiesDone: dailiesDone.length,
    charms: charmStatuses(full, owned, streak),
  };
}
