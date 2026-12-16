import { describe, expect, it } from "vitest";
import { BLANK_AFTER_MS, BlankFeedWatch, isBlankFrame } from "./feed";

const black = { brightness: 0, crushed: 1 };
const dimRoom = { brightness: 0.03, crushed: 0.6 };
const normal = { brightness: 0.5, crushed: 0.01 };

describe("isBlankFrame", () => {
  it("flags pure black only", () => {
    expect(isBlankFrame(black)).toBe(true);
    expect(isBlankFrame(dimRoom)).toBe(false);
    expect(isBlankFrame(normal)).toBe(false);
  });
});

describe("BlankFeedWatch", () => {
  it("turns on after a steady run of blank frames", () => {
    const w = new BlankFeedWatch();
    expect(w.update(black, 0)).toBe(false);
    expect(w.update(black, BLANK_AFTER_MS - 1)).toBe(false);
    expect(w.blank).toBe(false);
    expect(w.update(black, BLANK_AFTER_MS)).toBe(true);
    expect(w.blank).toBe(true);
  });

  it("clears as soon as a real picture arrives, and restarts the count", () => {
    const w = new BlankFeedWatch();
    w.update(black, 0);
    w.update(black, BLANK_AFTER_MS);
    expect(w.update(normal, BLANK_AFTER_MS + 200)).toBe(true);
    expect(w.blank).toBe(false);
    w.update(black, 10_000);
    expect(w.update(black, 10_000 + BLANK_AFTER_MS - 1)).toBe(false);
    expect(w.blank).toBe(false);
  });

  it("ignores a dark room", () => {
    const w = new BlankFeedWatch();
    for (let t = 0; t <= 10_000; t += 200) w.update(dimRoom, t);
    expect(w.blank).toBe(false);
  });
});
