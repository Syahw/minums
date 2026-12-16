import { describe, expect, it } from "vitest";
import type { Anchor, Vec3 } from "./anchors";
import { freeAngle, ringAngle, snapToPointer, wrap } from "./snapping";

// A simple orthographic "screen": x → x px·1000, y → −y px·1000 (z dropped).
const project = (p: Vec3): [number, number] => [p[0] * 1000, -p[1] * 1000];
const neck: Anchor = { id: "neck_anchor", label: "", kind: "ring", y: 0.8, r: 0.1 };
const side: Anchor = { id: "side_anchor", label: "", kind: "ring", y: 0.6, r: 0.15 };
const loop: Anchor = { id: "handle_anchor", label: "", kind: "point", at: [0, 1.03, 0] };

describe("ringAngle", () => {
  it("follows the pointer round the ring", () => {
    // Camera in front (+Z) and above, looking at a point on the ring's height.
    const at = (x: number) => {
      const origin: Vec3 = [0, 1.5, 3];
      const target: Vec3 = [x, 0.8, 0.1];
      const dir: Vec3 = [target[0] - origin[0], target[1] - origin[1], target[2] - origin[2]];
      return ringAngle(0.8, { origin, dir });
    };
    expect(at(0)).toBeCloseTo(0);
    expect(at(0.08)).toBeGreaterThan(0.3);
    expect(at(-0.08)).toBeLessThan(-0.3);
  });
  it("copes with a level ray", () => {
    expect(ringAngle(0.5, { origin: [0, 0.5, 3], dir: [0, 0, -1] })).toBeCloseTo(0);
  });
});

describe("snapToPointer", () => {
  const ray = (x: number, y: number) => ({ origin: [x, y, 3] as Vec3, dir: [0, -0.0001, -1] as Vec3 });
  it("picks the anchor nearest the pointer on screen", () => {
    expect(snapToPointer([neck, side, loop], ray(0, 0.8), [0, -800], project)?.anchor.id).toBe("neck_anchor");
    expect(snapToPointer([neck, side, loop], ray(0, 0.6), [0, -600], project)?.anchor.id).toBe("side_anchor");
    expect(snapToPointer([neck, side, loop], ray(0, 1.03), [0, -1030], project)?.anchor.id).toBe("handle_anchor");
  });
  it("reports the screen distance, so a far drop can be refused", () => {
    const t = snapToPointer([neck], ray(0, 0.8), [400, -800], project);
    expect(t!.px).toBeGreaterThan(250);
  });
  it("has nothing to snap to without anchors", () => {
    expect(snapToPointer([], ray(0, 0), [0, 0], project)).toBeNull();
  });
});

describe("freeAngle", () => {
  it("starts at the front and steps aside around taken spots", () => {
    expect(freeAngle([])).toBe(0);
    const a = freeAngle([0]);
    expect(Math.abs(a)).toBeCloseTo(0.42);
    const b = freeAngle([0, a]);
    expect(Math.abs(b)).toBeCloseTo(0.42);
    expect(Math.sign(b)).toBe(-Math.sign(a));
  });
  it("wraps angles to (−π, π]", () => {
    expect(wrap(Math.PI * 3)).toBeCloseTo(Math.PI);
    expect(wrap(-0.5)).toBeCloseTo(-0.5);
  });
});
