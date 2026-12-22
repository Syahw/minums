// Browser-preview copy of src-tauri/src/core/insights.rs, so the web preview and UI
// tests show realistic Insights. The Rust module is the source of truth (and is
// what the app uses); this copy follows its counting rules and thresholds but
// only carries the main observations (no weekday/weekend or month-on-month).

import type {
  DayPoint,
  DayReport,
  DayState,
  Drink,
  HourStat,
  Insight,
  InsightBucket,
  InsightOverview,
  InsightPeriod,
  InsightSummary,
  PeriodReport,
} from "./types";

interface Input {
  drinks: Drink[];
  goals: Record<string, number>;
  defaultGoal: number;
  dayStartHour: number;
  today: string;
  streak: [number, number];
}

const pad = (n: number) => String(n).padStart(2, "0");
const toDate = (k: string) => {
  const [y, m, d] = k.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const key = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (k: string, n: number) => {
  const d = toDate(k);
  d.setDate(d.getDate() + n);
  return key(d);
};
const addMonths = (k: string, n: number) => {
  const d = toDate(k);
  return key(new Date(d.getFullYear(), d.getMonth() + n, 1));
};
const monthStart = (k: string) => key(new Date(toDate(k).getFullYear(), toDate(k).getMonth(), 1));
const monthEnd = (k: string) => key(new Date(toDate(k).getFullYear(), toDate(k).getMonth() + 1, 0));
const weekStart = (k: string) => addDays(k, -((toDate(k).getDay() + 6) % 7));
function* daysIn(a: string, b: string) {
  for (let d = a; d <= b; d = addDays(d, 1)) yield d;
}
const fmt = (ml: number) => Math.round(ml).toLocaleString("en-US");
const hhmm = (min: number) => `${pad(Math.floor((min % 1440) / 60))}:${pad(min % 60)}`;
const dur = (m: number) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const PARTS: [string, number, number][] = [
  ["morning", 5, 12],
  ["afternoon", 12, 17],
  ["evening", 17, 22],
  ["night", 22, 5],
];
const partOf = (h: number) => {
  const i = PARTS.findIndex(([, a, b]) => (a < b ? h >= a && h < b : h >= a || h < b));
  return i < 0 ? 3 : i;
};
const median = (v: number[]) => {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : Math.floor((s[m - 1] + s[m]) / 2);
};

export function periodRange(period: InsightPeriod, anchor: string): [string, string] {
  switch (period) {
    case "week":
      return [weekStart(anchor), addDays(weekStart(anchor), 6)];
    case "month":
      return [monthStart(anchor), monthEnd(anchor)];
    case "quarter":
      return [addMonths(anchor, -2), monthEnd(anchor)];
    case "half":
      return [addMonths(anchor, -5), monthEnd(anchor)];
    case "year":
      return [addMonths(anchor, -11), monthEnd(anchor)];
  }
}
const shift = (p: InsightPeriod, a: string, back: boolean) =>
  p === "week" ? addDays(a, back ? -7 : 7) : addMonths(a, (back ? -1 : 1) * { month: 1, quarter: 3, half: 6, year: 12 }[p]);

function totals(inp: Input) {
  const t = new Map<string, { ml: number; drinks: number; goal: number }>();
  for (const d of inp.drinks) {
    const e = t.get(d.day) ?? { ml: 0, drinks: 0, goal: inp.goals[d.day] ?? inp.defaultGoal };
    e.ml += d.amountMl;
    e.drinks += 1;
    t.set(d.day, e);
  }
  return t;
}

function summarise(inp: Input, t: ReturnType<typeof totals>, first: string | null, a: string, b: string): InsightSummary {
  const s: InsightSummary = { totalMl: 0, drinks: 0, countedDays: 0, trackedDays: 0, goalDays: 0, avgMl: null, goalRate: null, consistency: null, best: null, lowest: null };
  if (!first) return s;
  let goalDen = 0;
  for (const d of daysIn(a > first ? a : first, b < inp.today ? b : inp.today)) {
    const x = t.get(d);
    const tracked = !!x && x.drinks > 0;
    const met = !!x && x.ml >= x.goal;
    if (d < inp.today || tracked) s.countedDays++;
    if (d < inp.today || met) goalDen++;
    if (!x || !tracked) continue;
    s.trackedDays++;
    s.totalMl += x.ml;
    s.drinks += x.drinks;
    if (met) s.goalDays++;
    if (!s.best || x.ml > s.best.totalMl) s.best = { day: d, totalMl: x.ml };
    if (!s.lowest || x.ml < s.lowest.totalMl) s.lowest = { day: d, totalMl: x.ml };
  }
  s.avgMl = s.trackedDays ? Math.floor(s.totalMl / s.trackedDays) : null;
  s.goalRate = goalDen ? s.goalDays / goalDen : null;
  s.consistency = s.countedDays ? s.trackedDays / s.countedDays : null;
  if (s.trackedDays < 2) s.lowest = null;
  return s;
}

function hours(drinks: Drink[], startHour: number): HourStat[] {
  return Array.from({ length: 24 }, (_, i) => {
    const h = (startHour + i) % 24;
    const ds = drinks.filter((d) => new Date(d.loggedAt).getHours() === h);
    return { hour: h, ml: ds.reduce((a, d) => a + d.amountMl, 0), drinks: ds.length, days: new Set(ds.map((d) => d.day)).size };
  });
}

const minOf = (ms: number) => new Date(ms).getHours() * 60 + new Date(ms).getMinutes();
function byDay(drinks: Drink[]) {
  const m = new Map<string, Drink[]>();
  for (const d of [...drinks].sort((a, b) => a.loggedAt - b.loggedAt)) m.set(d.day, [...(m.get(d.day) ?? []), d]);
  return m;
}
function firstLast(drinks: Drink[], sh: number) {
  const rel = (m: number) => (m + 1440 - sh * 60) % 1440;
  const days = [...byDay(drinks).values()];
  const f = median(days.map((v) => rel(minOf(v[0].loggedAt))));
  const l = median(days.map((v) => rel(minOf(v[v.length - 1].loggedAt))));
  if (f == null || l == null) return null;
  return { first: (f + sh * 60) % 1440, last: (l + sh * 60) % 1440, n: days.length };
}
function presence(drinks: Drink[]): [number[], number] {
  const days = byDay(drinks);
  const p = [0, 0, 0, 0];
  for (const v of days.values()) new Set(v.map((d) => partOf(new Date(d.loggedAt).getHours()))).forEach((i) => p[i]++);
  return [p, days.size];
}
function steadiest(drinks: Drink[]) {
  const [p, n] = presence(drinks);
  const max = Math.max(...p);
  const i = p.indexOf(max);
  const runner = Math.max(...p.filter((_, j) => j !== i));
  return n > 0 && max / n >= 0.6 && max > runner ? { i, days: max, n } : null;
}

function ctxState(inp: Input, first: string | null, d: string): DayState {
  return d > inp.today ? "future" : d === inp.today ? "today" : !first || d < first ? "untracked" : "past";
}

export function mockPeriod(inp: Input, period: InsightPeriod, anchor = inp.today): PeriodReport {
  const t = totals(inp);
  const first = inp.drinks.length ? inp.drinks.reduce((a, d) => (d.day < a ? d.day : a), inp.drinks[0].day) : null;
  const [start, end] = periodRange(period, anchor);
  const summary = summarise(inp, t, first, start, end);
  const inside = inp.drinks.filter((d) => d.day >= start && d.day <= end);
  const point = (d: string): DayPoint => {
    const x = t.get(d);
    return { day: d, totalMl: x?.ml ?? 0, goalMl: x?.goal ?? inp.defaultGoal, drinks: x?.drinks ?? 0, met: !!x && x.ml >= x.goal, state: ctxState(inp, first, d) };
  };
  let days: DayPoint[] = [];
  const buckets: InsightBucket[] = [];
  if (period === "week" || period === "month") days = [...daysIn(start, end)].map(point);
  else if (period === "year") for (let s = start; s <= end; s = addDays(monthEnd(s), 1)) buckets.push({ start: s, end: monthEnd(s), summary: summarise(inp, t, first, s, monthEnd(s)) });
  else
    for (let s = weekStart(start); s <= end; s = addDays(s, 7)) {
      const bs = s > start ? s : start;
      const be = addDays(s, 6) < end ? addDays(s, 6) : end;
      buckets.push({ start: bs, end: be, summary: summarise(inp, t, first, bs, be) });
    }
  const when = (a: string, b: string) => (inp.today >= start && inp.today <= end ? a : b);
  const insights: Insight[] = [];
  if (period === "week") {
    if (summary.goalDays) insights.push({ id: "week_goal_days", tone: "positive", text: `You reached your goal on ${plural(summary.goalDays, "day", "days")} ${when("this week", "that week")}.` });
    const now = firstLast(inside, inp.dayStartHour);
    const was = firstLast(inp.drinks.filter((d) => d.day >= addDays(start, -21) && d.day < start), inp.dayStartHour);
    const rel = (m: number) => (m + 1440 - inp.dayStartHour * 60) % 1440;
    if (now && was && now.n >= 3 && was.n >= 5 && rel(now.first) + 30 <= rel(was.first))
      insights.push({ id: "week_earlier_start", tone: "positive", text: `You had your first drink earlier than usual ${when("this week", "that week")}: around ${hhmm(now.first)} instead of ${hhmm(was.first)}.` });
    if (summary.countedDays >= 3 && summary.trackedDays === summary.countedDays)
      insights.push({ id: "week_every_day", tone: "positive", text: `You logged water on every day ${when("this week", "that week")} so far.` });
  } else if (period === "month") {
    if (summary.avgMl != null && summary.trackedDays >= 3)
      insights.push({ id: "month_average", tone: "info", text: `Your average daily intake ${when("this month", "that month")} is ${fmt(summary.avgMl)} ml, across ${plural(summary.trackedDays, "day", "days")} you logged.` });
    if (summary.goalDays) insights.push({ id: "month_goal_days", tone: "positive", text: `You reached your goal on ${summary.goalDays} of ${plural(summary.countedDays, "day", "days")} ${when("this month", "that month")}.` });
  } else {
    const c = buckets.map((b) => b.summary).filter((s) => s.countedDays > 0);
    if (c.length >= 4) {
      const half = c.length >> 1;
      const agg = (side: InsightSummary[]) => {
        const tr = side.reduce((a, s) => a + s.trackedDays, 0);
        const co = side.reduce((a, s) => a + s.countedDays, 0);
        return { r: co ? tr / co : null, tr };
      };
      const e = agg(c.slice(0, half));
      const l = agg(c.slice(half));
      if (e.r != null && l.r != null && e.tr >= 4 && l.tr >= 4) {
        const pts = Math.round((l.r - e.r) * 100);
        if (pts >= 10) insights.push({ id: "trend_consistency_up", tone: "positive", text: `Your consistency is improving: you logged on ${Math.round(l.r * 100)}% of days recently, up from ${Math.round(e.r * 100)}% earlier in this period.` });
        else if (pts <= -10) insights.push({ id: "trend_consistency_down", tone: "nudge", text: `You've logged on fewer days recently (${Math.round(l.r * 100)}%) than earlier in this period (${Math.round(e.r * 100)}%).` });
      }
    }
  }
  return {
    period,
    start,
    end,
    today: inp.today,
    prev: first && first < start ? shift(period, anchor, true) : null,
    next: end < inp.today ? shift(period, anchor, false) : null,
    days,
    buckets,
    summary,
    hours: period === "week" || period === "month" ? hours(inside, inp.dayStartHour) : [],
    insights,
    empty: !first,
  };
}

export function mockDay(inp: Input, day = inp.today): DayReport {
  if (day > inp.today) day = inp.today;
  const first = inp.drinks.length ? inp.drinks.reduce((a, d) => (d.day < a ? d.day : a), inp.drinks[0].day) : null;
  const ds = inp.drinks.filter((d) => d.day === day).sort((a, b) => a.loggedAt - b.loggedAt);
  const total = ds.reduce((a, d) => a + d.amountMl, 0);
  const goal = inp.goals[day] ?? inp.defaultGoal;
  let gap: DayReport["longestGap"] = null;
  for (let i = 1; i < ds.length; i++) {
    const m = Math.floor((ds[i].loggedAt - ds[i - 1].loggedAt) / 60_000);
    if (!gap || m > gap.minutes) gap = { from: ds[i - 1].loggedAt, to: ds[i].loggedAt, minutes: m };
  }
  return {
    day,
    today: inp.today,
    state: ctxState(inp, first, day),
    totalMl: total,
    goalMl: goal,
    drinks: ds.length,
    met: ds.length > 0 && total >= goal,
    firstAt: ds[0]?.loggedAt ?? null,
    lastAt: ds.at(-1)?.loggedAt ?? null,
    longestGap: gap,
    hours: hours(ds, inp.dayStartHour),
    points: ds.map((d) => [d.loggedAt, d.amountMl]),
    prev: first && first < day ? addDays(day, -1) : null,
    next: day < inp.today ? addDays(day, 1) : null,
  };
}

export function mockOverview(inp: Input): InsightOverview {
  const t = totals(inp);
  const first = inp.drinks.length ? inp.drinks.reduce((a, d) => (d.day < a ? d.day : a), inp.drinks[0].day) : null;
  const summary = first ? summarise(inp, t, first, first, inp.today) : summarise(inp, t, null, inp.today, inp.today);
  const ws = addDays(inp.today, -27);
  const window = inp.drinks.filter((d) => d.day >= ws && d.day <= inp.today);
  const tracked = byDay(window).size;
  const enough = tracked >= 7 && window.length >= 15;
  const patterns: Insight[] = [];
  const steady = enough ? steadiest(window) : null;
  if (enough) {
    const ml = Array(24).fill(0);
    const daysAt: Set<string>[] = Array.from({ length: 24 }, () => new Set());
    for (const d of window) {
      const h = new Date(d.loggedAt).getHours();
      ml[h] += d.amountMl;
      daysAt[h].add(d.day);
    }
    const total = ml.reduce((a, b) => a + b, 0);
    let best = 0;
    for (let h = 1; h < 24; h++) if (ml[h] + ml[(h + 1) % 24] > ml[best] + ml[(best + 1) % 24]) best = h;
    const sum = ml[best] + ml[(best + 1) % 24];
    if (total && sum / total >= 0.2 && new Set([...daysAt[best], ...daysAt[(best + 1) % 24]]).size >= 3)
      patterns.push({ id: "peak_hours", tone: "info", text: `You usually drink the most water between ${hhmm(best * 60)} and ${hhmm(((best + 2) % 24) * 60)}.` });
    if (steady) patterns.push({ id: "steady_part", tone: "positive", text: `Your hydration is most consistent in the ${PARTS[steady.i][0]}: you drink then on ${steady.days} of ${steady.n} days you log.` });
    const fl = firstLast(window, inp.dayStartHour);
    if (fl && fl.n >= 5) patterns.push({ id: "first_last", tone: "info", text: `Your first drink is usually around ${hhmm(fl.first)}, and your last around ${hhmm(fl.last)}.` });
    const gaps: [number, number][] = [];
    for (const v of byDay(window).values()) for (let i = 1; i < v.length; i++) gaps.push([new Date(v[i - 1].loggedAt).getHours(), Math.floor((v[i].loggedAt - v[i - 1].loggedAt) / 60_000)]);
    if (gaps.length >= 10) {
      const avg = Math.floor(gaps.reduce((a, g) => a + g[1], 0) / gaps.length);
      patterns.push({ id: "average_gap", tone: "info", text: `On average, there are ${dur(avg)} between your drinks.` });
      const per = PARTS.map((_, i) => gaps.filter((g) => partOf(g[0]) === i)).map((g) => (g.length >= 4 ? Math.floor(g.reduce((a, x) => a + x[1], 0) / g.length) : -1));
      const wi = per.indexOf(Math.max(...per));
      if (per[wi] >= avg * 1.35) patterns.push({ id: "long_gaps", tone: "nudge", text: `You tend to go longer between drinks in the ${PARTS[wi][0]} (about ${dur(per[wi])}).` });
    }
  }
  return {
    empty: !first,
    firstDay: first,
    totalMl: summary.totalMl,
    drinks: summary.drinks,
    summary,
    currentStreak: inp.streak[0],
    longestStreak: inp.streak[1],
    steadyPart: steady ? (PARTS[steady.i][0] as InsightOverview["steadyPart"]) : null,
    patterns,
    daysUntilPatterns: enough ? 0 : Math.max(1, 7 - tracked),
  };
}
