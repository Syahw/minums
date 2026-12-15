import { describe, expect, it } from "vitest";
import {
  clipProfile,
  heightForFraction,
  insetProfile,
  neckHeight,
  normalise,
  profileFromVertices,
  radiusAt,
  silhouettePath,
  totalVolume,
  volumeUpTo,
  type Profile,
} from "./profile";

const cylinder: Profile = [
  [0, 0],
  [2, 0],
  [2, 10],
];
// A wide body (r=2, 0..8) that narrows to a neck (r=0.5) from 9 to 10.
const bottle: Profile = [
  [0, 0],
  [2, 0],
  [2, 8],
  [0.5, 9],
  [0.5, 10],
];

describe("profile math", () => {
  it("integrates a cylinder exactly", () => {
    expect(totalVolume(cylinder)).toBeCloseTo(Math.PI * 4 * 10, 6);
    expect(volumeUpTo(cylinder, 2.5)).toBeCloseTo(Math.PI * 4 * 2.5, 6);
  });

  it("integrates a cone as a frustum", () => {
    const cone: Profile = [
      [0, 0],
      [3, 0],
      [0, 6],
    ];
    expect(totalVolume(cone)).toBeCloseTo((Math.PI * 9 * 6) / 3, 6);
  });

  it("maps fill fraction to height by volume", () => {
    expect(heightForFraction(cylinder, 0.5)).toBeCloseTo(5, 4);
    expect(heightForFraction(cylinder, 0)).toBe(0);
    expect(heightForFraction(cylinder, 1)).toBe(10);
    expect(heightForFraction(cylinder, 7)).toBe(10); // clamped
    // A narrow neck holds little, so half the volume sits well below half the height.
    const h = heightForFraction(bottle, 0.5);
    expect(h).toBeLessThan(5);
    expect(volumeUpTo(bottle, h) / totalVolume(bottle)).toBeCloseTo(0.5, 4);
  });

  it("interpolates radius", () => {
    expect(radiusAt(bottle, 8.5)).toBeCloseTo(1.25, 6);
    expect(radiusAt(bottle, -1)).toBe(0);
    expect(radiusAt(bottle, 99)).toBe(0.5);
  });

  it("insets a cavity inside the outer wall", () => {
    const c = insetProfile(bottle, 0.1, 0.3, 9);
    expect(c[0]).toEqual([0, 0.3]);
    expect(c[c.length - 1][1]).toBe(9);
    for (const [r, y] of c) expect(r).toBeLessThanOrEqual(radiusAt(bottle, y));
    expect(totalVolume(c)).toBeLessThan(totalVolume(bottle));
  });

  it("finds the neck", () => {
    const h = neckHeight(bottle);
    expect(h).toBeGreaterThan(8);
    expect(h).toBeLessThan(9);
    expect(neckHeight(cylinder)).toBe(10);
  });

  it("measures a profile from mesh vertices", () => {
    // Points on a cylinder of radius 1.5 between y = 2 and y = 6, offset in X/Z.
    const pos: number[] = [];
    for (let j = 0; j <= 40; j++) {
      for (let k = 0; k < 32; k++) {
        const a = (k / 32) * Math.PI * 2;
        pos.push(5 + 1.5 * Math.cos(a), 2 + (4 * j) / 40, -3 + 1.5 * Math.sin(a));
      }
    }
    const p = profileFromVertices(new Float32Array(pos), 16);
    expect(p[0]).toEqual([0, 2]);
    expect(p[p.length - 1][1]).toBe(6);
    for (const [r] of p.slice(1)) expect(r).toBeCloseTo(1.5, 1);
    expect(profileFromVertices([1, 2, 3])).toEqual([]);
  });

  it("normalises height and base", () => {
    const { profile, scale } = normalise([
      [0, 5],
      [1, 5],
      [1, 9],
    ]);
    expect(scale).toBe(0.25);
    expect(profile[0][1]).toBe(0);
    expect(profile[2]).toEqual([0.25, 1]);
  });

  it("draws an SVG silhouette and clips liquid", () => {
    const d = silhouettePath(cylinder, 40, 100);
    expect(d.startsWith("M")).toBe(true);
    expect(d.endsWith("Z")).toBe(true);
    expect(d).not.toContain("NaN");
    const water = clipProfile(cylinder, 4);
    expect(water[water.length - 1]).toEqual([0, 4]);
    expect(clipProfile(cylinder, -1)).toEqual([]);
  });
});
