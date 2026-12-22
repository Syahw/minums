import { describe, expect, it } from "vitest";
import { bottleMood, NO_MOOD } from "./mood";

const at = (month: number, h: number, m: number, streak = 0, moods = true) =>
  bottleMood({ settings: { moods }, streak: { current: streak } }, new Date(2026, month - 1, 10, h, m).getTime());

describe("bottle moods", () => {
  it("turns to dusk in the evening and back", () => {
    expect(at(6, 12, 0).dusk).toBe(0);
    expect(at(6, 17, 0).dusk).toBe(0);
    expect(at(6, 17, 40).dusk).toBe(0.5);
    expect(at(6, 19, 30).dusk).toBe(1);
    expect(at(6, 21, 50).dusk).toBe(0.25);
    expect(at(6, 22, 0).dusk).toBe(0);
    expect(at(6, 2, 0).dusk).toBe(0);
  });
  it("snows in December only", () => {
    expect(at(12, 9, 0).snow).toBe(true);
    expect(at(11, 9, 0).snow).toBe(false);
    expect(at(1, 9, 0).snow).toBe(false);
  });
  it("glows from a week's streak and more from a month's", () => {
    expect([0, 6, 7, 29, 30, 200].map((s) => at(6, 12, 0, s).glow)).toEqual([0, 0, 0.6, 0.6, 1, 1]);
  });
  it("does nothing when switched off", () => {
    expect(at(12, 19, 0, 50, false)).toEqual(NO_MOOD);
  });
});
