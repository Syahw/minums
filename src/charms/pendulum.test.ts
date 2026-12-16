import { describe, expect, it } from "vitest";
import { kick, omegaFor, rest, step, type PendulumParams } from "./pendulum";

const P: PendulumParams = { omega: omegaFor(0.12), zeta: 0.11, minOut: 0.3, maxSide: 0.75 };

const run = (seconds: number, fps = 60, s = rest(P), push?: (t: number) => [number, number]) => {
  let moving = true;
  let t = 0;
  for (let i = 0; i < seconds * fps; i++, t += 1 / fps) {
    const [o, sd] = push?.(t) ?? [0, 0];
    moving = step(s, P, 1 / fps, o, sd);
  }
  return { s, moving };
};

describe("pendulum", () => {
  it("is asleep at rest", () => {
    const s = rest(P);
    expect(step(s, P, 1 / 60)).toBe(false);
    expect(s.out).toBe(P.minOut);
  });

  it("swings after a kick, then settles and sleeps exactly at rest", () => {
    const s = rest(P);
    kick(s, 1, 2);
    expect(step(s, P, 1 / 60)).toBe(true);
    const { moving } = run(8, 60, s);
    expect(moving).toBe(false);
    expect(s).toEqual(rest(P));
  });

  it("never swings into the bottle, nor past the side limit", () => {
    const s = rest(P);
    let minOut = Infinity;
    let maxSide = 0;
    for (let i = 0; i < 600; i++) {
      step(s, P, 1 / 60, -40, i < 30 ? 80 : 0);
      minOut = Math.min(minOut, s.out);
      maxSide = Math.max(maxSide, Math.abs(s.side));
    }
    expect(minOut).toBeGreaterThanOrEqual(P.minOut);
    expect(maxSide).toBeLessThanOrEqual(P.maxSide + 1e-9);
  });

  it("behaves the same at 30 and 144 fps", () => {
    const a = rest(P);
    const b = rest(P);
    kick(a, 0, 2);
    kick(b, 0, 2);
    run(0.5, 30, a);
    run(0.5, 144, b);
    expect(a.side).toBeCloseTo(b.side, 2);
  });

  it("swings longer charms more slowly", () => {
    expect(omegaFor(0.2)).toBeLessThan(omegaFor(0.08));
  });

  it("survives a long frame without blowing up", () => {
    const s = rest(P);
    kick(s, 2, 2);
    step(s, P, 5);
    expect(Number.isFinite(s.out) && Number.isFinite(s.side)).toBe(true);
    expect(Math.abs(s.side)).toBeLessThanOrEqual(P.maxSide);
  });
});
