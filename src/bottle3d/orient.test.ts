import { describe, expect, it } from "vitest";
import { autoUpright, IDENTITY, quatFromTo, quatMul, rotate, TURNS, type Quat } from "./orient";

/** A bottle-ish point cloud: wide body, narrow neck, along `axis` (0 = X, 1 = Y, 2 = Z). */
function bottle(axis: 0 | 1 | 2, flipped = false): number[] {
  const pts: number[] = [];
  for (let i = 0; i <= 60; i++) {
    const h = i / 60; // 0 = base
    const r = h < 0.7 ? 0.15 : 0.06;
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      const along = (flipped ? 1 - h : h) - 0.5;
      const p = [Math.cos(a) * r, Math.sin(a) * r];
      const v = axis === 0 ? [along, p[0], p[1]] : axis === 1 ? [p[0], along, p[1]] : [p[0], p[1], along];
      pts.push(...v);
    }
  }
  return pts;
}

const up = (q: Quat) => rotate(q, [0, 1, 0]);
const close = (a: number[], b: number[]) => a.forEach((x, i) => expect(x).toBeCloseTo(b[i], 4));

describe("orientation", () => {
  it("rotates vectors and composes", () => {
    close(rotate(quatFromTo([1, 0, 0], [0, 1, 0]), [1, 0, 0]), [0, 1, 0]);
    close(rotate(quatFromTo([0, -1, 0], [0, 1, 0]), [0, -1, 0]), [0, 1, 0]);
    close(up(quatMul(TURNS.flip, IDENTITY)), [0, -1, 0]);
    close(up(quatMul(TURNS.tipZ, TURNS.tipZ)), [0, -1, 0]);
  });

  it("leaves an upright bottle alone", () => {
    close(autoUpright(bottle(1)), IDENTITY);
  });

  it("stands up a bottle lying on its side", () => {
    for (const axis of [0, 2] as const) {
      const q = autoUpright(bottle(axis));
      // The bottle's base end (−axis) must end up at the bottom.
      const base = [0, 0, 0];
      base[axis] = -1;
      expect(rotate(q, base as [number, number, number])[1]).toBeCloseTo(-1, 3);
    }
  });

  it("turns an upside-down bottle the right way up", () => {
    const q = autoUpright(bottle(1, true));
    expect(rotate(q, [0, 1, 0])[1]).toBeCloseTo(-1, 3);
  });

  it("doesn't guess for squat shapes", () => {
    const pts: number[] = [];
    for (let i = 0; i < 2000; i++) pts.push(Math.sin(i * 1.7), Math.cos(i * 2.3), Math.sin(i * 0.37));
    close(autoUpright(pts), IDENTITY);
  });
});
