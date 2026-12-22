import { describe, expect, it } from "vitest";
import { contentsLabel, drinkStyle } from "../look/drinks";
import { dayElapsed, petGrowth, petMood, petStage } from "./pet";
import { pourAmount } from "./pour";
import type { Settings, Snapshot } from "./types";

const at = (h: number, m = 0) => new Date(2026, 5, 10, h, m).getTime();
const day = { activeStartMin: 480, activeEndMin: 1200, dayStartHour: 0 };
const snap = (totalMl: number) => ({ today: { totalMl, goalMl: 2000 }, settings: day as Settings }) as Snapshot;

describe("the bottle's pet", () => {
  it("measures the day by the active hours, also across midnight", () => {
    expect([at(6), at(14), at(23)].map((t) => dayElapsed(day, t))).toEqual([0, 0.5, 1]);
    const night = { activeStartMin: 20 * 60, activeEndMin: 4 * 60, dayStartHour: 12 };
    expect([at(13), at(20), at(0), at(5)].map((t) => dayElapsed(night, t))).toEqual([0, 0, 0.5, 1]);
  });

  it("follows the pace, and is never sleepy before the day has started", () => {
    expect(petMood(snap(0), at(7))).toBe("calm");
    expect(petMood(snap(900), at(14))).toBe("lively");
    expect(petMood(snap(600), at(14))).toBe("calm");
    expect(petMood(snap(100), at(14))).toBe("sleepy");
    expect(petMood(snap(2000), at(9))).toBe("happy");
  });

  it("grows with the longest streak", () => {
    expect([0, 3, 8, 30].map(petStage)).toEqual([0, 1, 2, 3]);
    expect(petGrowth(4)).toContain("7-day");
    expect(petGrowth(40)).toContain("crown");
  });
});

describe("drinks", () => {
  it("fall back to water and name ice naturally", () => {
    expect(drinkStyle("mystery").id).toBe("water");
    expect([contentsLabel("tea", true), contentsLabel("water", true), contentsLabel("juice", false)]).toEqual(["Iced tea", "Water with ice", "Juice"]);
  });
});

describe("pouring", () => {
  it("starts gently, speeds up, and stops at what's there", () => {
    expect(pourAmount(0, 750)).toBe(0);
    const one = pourAmount(1, 750);
    expect(one).toBeGreaterThanOrEqual(80);
    expect(pourAmount(2, 750)).toBeGreaterThan(one * 2);
    expect(pourAmount(60, 430)).toBe(430);
    expect(pourAmount(1.234, 750) % 10).toBe(0);
  });
});
