// The preview's copy of the challenge rules must match the native config.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COLLECTIONS, DAILY_POOL, MONTHLY, MYSTERY, SEASONS, STREAK_MEDALS, WEEKLY, board, dailiesFor, grantAll, progressChallenges, type RewardState } from "./mockRewards";

// Whitespace is dropped so the checks hold however rustfmt lays the code out.
const rust = (file: string) => readFileSync(new URL(`../../src-tauri/src/core/${file}`, import.meta.url), "utf8").replace(/\s+/g, "");
const squash = (s: string) => s.replace(/\s+/g, "");

describe("mock rewards", () => {
  it("has the same challenges, titles and descriptions as challenges.rs", () => {
    const native = [...rust("challenges.rs").matchAll(/def\("(\w+)",Cadence::(\w+),"([^"]+)","([^"]+)"/g)].map((m) => `${m[1]}|${m[2].toLowerCase()}|${m[3]}|${m[4]}`);
    const mine = [...DAILY_POOL, ...WEEKLY, MYSTERY, ...MONTHLY, ...SEASONS.flatMap((s) => s.challenges)].map((c) => `${c.id}|${c.cadence}|${squash(c.title)}|${squash(c.description)}`);
    expect(mine.sort()).toEqual(native.sort());
  });

  it("has the same seasons and collections", () => {
    const src = rust("challenges.rs");
    for (const s of SEASONS) {
      const [y1, m1, d1] = s.start.split("-").map(Number);
      const [y2, m2, d2] = s.end.split("-").map(Number);
      expect(src).toContain(`id:"${s.id}"`);
      expect(src).toContain(`start:(${y1},${m1},${d1})`);
      expect(src).toContain(`end:(${y2},${m2},${d2})`);
    }
    const charms = rust("charms.rs");
    for (const c of COLLECTIONS) {
      const items = c.items.map((i) => `"${i}"`).join(",");
      expect(charms).toContain(squash(`id:"${c.id}",name:"${c.name}",items:&[${items}],reward:${c.reward ? `Some("${c.reward}")` : "None"}`));
    }
  });

  it("picks the same dailies as the native side", () => {
    expect(dailiesFor("2026-12-16").map((c) => c.id)).toEqual(["d_steady", "d_spread", "d_half_noon"]);
    expect(dailiesFor("2027-01-01").map((c) => c.id)).toEqual(["d_goal", "d_steady", "d_early_most"]);
  });

  it("finishes each challenge once and grants its charm once", () => {
    const st: RewardState = { completions: [], collectionsDone: {}, charms: [], achievements: {} };
    const days = new Map<string, { ml: number; drinks: number; goal: number }>();
    for (const d of ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"]) days.set(d, { ml: 2500, drinks: 5, goal: 2000 });
    const data = { days, sips: [], defaultGoal: 2000, today: "2026-12-18" };
    expect(progressChallenges(st, data, 1).map((c) => c.id)).toContain("w_goal5");
    expect(progressChallenges(st, data, 2)).toEqual([]);
    expect(grantAll(st)).toContain("frog");
    expect(grantAll(st)).toEqual([]);
    const b = board(st, data);
    expect(b.weekly.find((c) => c.id === "w_goal5")).toMatchObject({ progress: 5, target: 5, reward: "frog", rewardOwned: true });
    expect(b.seasons[0].daysLeft).toBe(73);
  });

  it("gives a surprise for a steady week, the same one as the native side, and only once", () => {
    const st: RewardState = { completions: [], collectionsDone: {}, charms: [], achievements: {} };
    // Four hours a day on five days, a sip at a time.
    const sips = ["21", "22", "23", "24", "25"].flatMap((d) => [9, 12, 15, 18].map((hour) => ({ day: `2026-12-${d}`, hour, ml: 50 })));
    const data = (n: number) => ({ days: new Map(), sips: sips.slice(0, n), defaultGoal: 2000, today: "2026-12-25" });
    progressChallenges(st, data(19), 1);
    expect(grantAll(st)).toEqual([]);
    expect(board(st, data(19)).mystery).toMatchObject({ challenge: { progress: 4, target: 5 }, charm: null, found: 0, total: 6 });
    expect(progressChallenges(st, data(20), 2).map((c) => c.id)).toContain("w_mystery");
    expect(grantAll(st)).toEqual(["mushroom"]);
    expect(grantAll(st)).toEqual([]);
    expect(board(st, data(20)).mystery).toMatchObject({ charm: "mushroom", found: 1 });
  });

  it("words locked charms the same way: streak targets, progress and season state", () => {
    const native = [...rust("hydration.rs").matchAll(/\("(\w+)",(\d+)\)/g)].map((m) => `${m[1]}:${m[2]}`);
    expect(STREAK_MEDALS.map(([id, n]) => `${id}:${n}`)).toEqual(native);

    const st: RewardState = { completions: [], collectionsDone: {}, charms: [], achievements: {} };
    const at = (today: string) => board(st, { days: new Map(), sips: [], defaultGoal: 2000, today }, 2).charms;
    const nov = at("2026-11-20");
    expect(nov.find((c) => c.id === "berry")).toMatchObject({ progress: 2, target: 3, unit: "days", availability: "open" });
    expect(nov.find((c) => c.id === "rainbow")).toMatchObject({ progress: 0, target: 4, unit: "charms" });
    expect(nov.find((c) => c.id === "penguin")).toMatchObject({ availability: "upcoming", season: "Winter Sips", seasonStart: "2026-12-01" });
    expect(nov.some((c) => c.id === "bow")).toBe(false);
    expect(at("2027-01-10").find((c) => c.id === "penguin")?.availability).toBe("open");
    expect(at("2027-03-01").find((c) => c.id === "cocoa")?.availability).toBe("ended");
  });
});
