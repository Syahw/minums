import { describe, expect, it } from "vitest";
import { SAMPLES, outlineOf } from "../bottle3d/samples";
import type { Profile } from "../bottle3d/profile";
import { anchorsFor, clearanceTilt, findNeck, hookOn, nearestAnchor, snap, type Anchor } from "./anchors";

const norm = (i: number): Profile => {
  const b = SAMPLES[i];
  return outlineOf(b).map(([r, y]) => [r / b.heightCm, y / b.heightCm] as const);
};
const byId = (list: Anchor[], id: string) => list.find((a) => a.id === id);

// A straight tumbler: no neck at all.
const tumbler: Profile = [
  [0, 0],
  [0.2, 0],
  [0.2, 1],
  [0, 1],
];

describe("anchorsFor", () => {
  it("finds the neck below the cap on every sample, not on the cap", () => {
    SAMPLES.forEach((b, i) => {
      const neck = findNeck(norm(i));
      expect(neck, b.id).not.toBeNull();
      expect(neck!.y, b.id).toBeGreaterThan(0.6);
      expect(neck!.y, b.id).toBeLessThan(0.9);
    });
  });

  it("puts the body strap below the neck and the lid rim above it", () => {
    SAMPLES.forEach((b, i) => {
      const a = anchorsFor(norm(i));
      const neck = byId(a, "neck_anchor") as Extract<Anchor, { kind: "ring" }>;
      const side = byId(a, "side_anchor") as Extract<Anchor, { kind: "ring" }>;
      const lid = byId(a, "lid_anchor") as Extract<Anchor, { kind: "ring" }>;
      expect(side.y, b.id).toBeLessThan(neck.y);
      expect(lid.y, b.id).toBeGreaterThan(neck.y);
      expect(side.r, b.id).toBeGreaterThan(neck.r);
    });
  });

  it("has no neck on a straight tumbler, but still a strap and a lid", () => {
    const a = anchorsFor(tumbler);
    expect(byId(a, "neck_anchor")).toBeUndefined();
    expect(byId(a, "side_anchor")).toBeDefined();
    expect(byId(a, "lid_anchor")).toBeDefined();
  });

  it("adds a carry loop and user points only when the model declares them", () => {
    expect(byId(anchorsFor(tumbler), "handle_anchor")).toBeUndefined();
    const a = anchorsFor(tumbler, { handle: [0, 1.05, 0], custom: [{ id: "x", at: [0.2, 0.5, 0] }] });
    expect(byId(a, "handle_anchor")).toMatchObject({ kind: "point", at: [0, 1.05, 0] });
    expect(byId(a, "custom_x")).toMatchObject({ kind: "point", label: "Your point" });
  });
});

describe("snapping", () => {
  const ring: Anchor = { id: "side_anchor", label: "", kind: "ring", y: 0.5, r: 0.2 };
  it("keeps the angle round a ring and moves onto it", () => {
    const p = snap(ring, [0.5, 0.9, 0.5]);
    expect(p[1]).toBe(0.5);
    expect(Math.hypot(p[0], p[2])).toBeCloseTo(0.2);
    expect(Math.atan2(p[0], p[2])).toBeCloseTo(Math.PI / 4);
  });
  it("maps the hook of a ring at angle 0 to the front (+Z)", () => {
    expect(hookOn(ring, 0)).toEqual([0, 0.5, 0.2]);
  });
  it("picks the nearest anchor for a drop", () => {
    const a = anchorsFor(norm(0));
    const neck = byId(a, "neck_anchor") as Extract<Anchor, { kind: "ring" }>;
    const hit = nearestAnchor(a, [0, neck.y + 0.01, neck.r + 0.02]);
    expect(hit?.anchor.id).toBe("neck_anchor");
    expect(nearestAnchor([], [0, 0, 0])).toBeNull();
  });
});

describe("clearanceTilt", () => {
  it("is zero when the charm hangs clear of the bottle", () => {
    expect(clearanceTilt(tumbler, [0, 0.5, 0.4], 0.1, 0.02)).toBe(0);
  });
  it("tilts a charm out over a shoulder it would otherwise sink into", () => {
    const o = norm(0);
    const neck = findNeck(o)!;
    const tilt = clearanceTilt(o, [0, neck.y, neck.r], 0.12, 0.02);
    expect(tilt).toBeGreaterThan(0.1);
    expect(tilt).toBeLessThan(Math.PI / 2);
  });
  it("needs more tilt for a thicker charm", () => {
    const o = norm(0);
    const neck = findNeck(o)!;
    expect(clearanceTilt(o, [0, neck.y, neck.r], 0.12, 0.04)).toBeGreaterThanOrEqual(clearanceTilt(o, [0, neck.y, neck.r], 0.12, 0.01));
  });
});
