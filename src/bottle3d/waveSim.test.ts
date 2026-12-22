import { describe, expect, it } from "vitest";
import { GRID, SLOSH_OMEGA, WaveSim } from "./waveSim";

const run = (s: WaveSim, seconds: number, ax = 0, ay = 0) => {
  for (let t = 0; t < seconds; t += 1 / 60) s.advance(1 / 60, ax, ay);
};
const sum = (s: WaveSim) => s.height.reduce((a, b) => a + b, 0) / (GRID * GRID);

describe("water surface simulation", () => {
  it("stays flat when nothing happens", () => {
    const s = new WaveSim();
    run(s, 1);
    expect(s.peak).toBe(0);
    expect(s.calm).toBe(true);
  });

  it("banks up against the wall it is pushed toward, then rests at the tilt the acceleration sets", () => {
    const s = new WaveSim();
    run(s, 12, 0.1);
    // Accelerating toward +x leaves the water behind, on the −x side.
    expect(s.sample(-0.9, 0)).toBeCloseTo(0.09, 1);
    expect(s.sample(0.9, 0)).toBeCloseTo(-0.09, 1);
    expect(s.sample(0, 0.9)).toBeCloseTo(0, 2);
  });

  it("sloshes back past level at about the first mode's frequency", () => {
    const s = new WaveSim();
    run(s, 12, 0.1);
    run(s, Math.PI / SLOSH_OMEGA);
    expect(s.sample(0.9, 0)).toBeGreaterThan(0.03);
  });

  it("conserves volume and settles", () => {
    const s = new WaveSim();
    s.poke(0.3, -0.2, 0.15, 0.2);
    run(s, 0.5);
    expect(s.calm).toBe(false);
    expect(Math.abs(sum(s))).toBeLessThan(1e-5);
    run(s, 12);
    expect(s.calm).toBe(true);
  });

  it("stays bounded under violent shaking", () => {
    const s = new WaveSim();
    for (let i = 0; i < 600; i++) s.advance(0.05, Math.sin(i * 0.55) * 5, Math.cos(i) * 5);
    expect(s.peak).toBeLessThan(5);
    expect(s.height.every((h) => Number.isFinite(h) && Math.abs(h) <= 0.41)).toBe(true);
  });
});
