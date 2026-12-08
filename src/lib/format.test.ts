import { describe, expect, it } from "vitest";
import {
  expectedPace,
  fmtCountdown,
  fmtIn,
  fmtMl,
  fmtVolume,
  fmtWhen,
  hhmmToMin,
  minToHHMM,
  pct,
  progress,
} from "./format";

describe("format", () => {
  it("formats millilitres", () => {
    expect(fmtMl(2000)).toBe("2,000");
    expect(fmtVolume(750)).toBe("750 ml");
    expect(fmtVolume(1250)).toBe("1.25 L");
    expect(fmtVolume(2000)).toBe("2 L");
    expect(fmtVolume(1500)).toBe("1.5 L");
    expect(fmtVolume(123_456)).toBe("123 L");
  });

  it("computes progress", () => {
    expect(pct(500, 2000)).toBe(25);
    expect(pct(3000, 2000)).toBe(150);
    expect(progress(3000, 2000)).toBe(1);
    expect(progress(1, 0)).toBe(0);
  });

  it("formats countdowns", () => {
    expect(fmtCountdown(10_000)).toBe("now");
    expect(fmtCountdown(18 * 60_000)).toBe("18m");
    expect(fmtCountdown(65 * 60_000)).toBe("1h 05m");
    expect(fmtCountdown(120 * 60_000)).toBe("2h");
    expect(fmtIn(18 * 60_000)).toBe("in 18 min");
    expect(fmtIn(61 * 60_000)).toBe("in 1 h 1 min");
  });

  it("formats relative times", () => {
    const now = new Date(2026, 2, 10, 15, 0).getTime();
    expect(fmtWhen(new Date(2026, 2, 10, 15, 30).getTime(), now)).toBe("15:30");
    expect(fmtWhen(new Date(2026, 2, 11, 8, 0).getTime(), now)).toBe("tomorrow 08:00");
    expect(fmtWhen(new Date(2026, 2, 13, 8, 0).getTime(), now)).toBe("Fri 08:00");
  });

  it("parses and prints clock times", () => {
    expect(minToHHMM(8 * 60 + 5)).toBe("08:05");
    expect(hhmmToMin("22:30")).toBe(1350);
    expect(hhmmToMin("7:00")).toBe(420);
    expect(hhmmToMin("24:00")).toBeNull();
    expect(hhmmToMin("abc")).toBeNull();
  });

  it("computes expected pace across the active window", () => {
    const at = (h: number) => new Date(2026, 2, 10, h, 0).getTime();
    expect(expectedPace(at(8), 480, 1320)).toBe(0);
    expect(expectedPace(at(15), 480, 1320)).toBeCloseTo(0.5);
    expect(expectedPace(at(23), 480, 1320)).toBe(1);
  });
});
