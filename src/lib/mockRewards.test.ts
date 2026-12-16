// The preview's copy of the challenge rules must match the native config.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COLLECTIONS, DAILY_POOL, MONTHLY, SEASONS, WEEKLY, board, dailiesFor, grantAll, progressChallenges, type RewardState } from "./mockRewards";

// Whitespace is dropped so the checks hold however rustfmt lays the code out.
const rust = (file: string) => readFileSync(new URL(`../../src-tauri/src/${file}`, import.meta.url), "utf8").replace(/\s+/g, "");
const squash = (s: string) => s.replace(/\s+/g, "");

describe("mock rewards", () => {
  it("has the same challenges, titles and descriptions as challenges.rs", () => {
    const native = [...rust("challenges.rs").matchAll(/def\("(\w+)",Cadence::(\w+),"([^"]+)","([^"]+)"/g)].map((m) => `${m[1]}|${m[2].toLowerCase()}|${m[3]}|${m[4]}`);
    const mine = [...DAILY_POOL, ...WEEKLY, ...MONTHLY, ...SEASONS.flatMap((s) => s.challenges)].map((c) => `${c.id}|${c.cadence}|${squash(c.title)}|${squash(c.description)}`);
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
});
