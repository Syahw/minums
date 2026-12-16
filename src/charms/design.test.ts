import { EMPTY_LOOK } from "../look/look";
import { describe, expect, it } from "vitest";
import { azimuthOf, type Anchor } from "./anchors";
import { autoPlace, newPlacement, ringGap, sameDesign, type Placement } from "./design";

const neck: Anchor = { id: "neck_anchor", label: "Neck", kind: "ring", y: 0.8, r: 0.1 };
const side: Anchor = { id: "side_anchor", label: "Strap", kind: "ring", y: 0.6, r: 0.15 };
const loop: Anchor = { id: "handle_anchor", label: "Loop", kind: "point", at: [0, 1.03, 0] };

describe("autoPlace", () => {
  it("fills the neck first, facing the viewer, without overlapping", () => {
    const placed: Placement[] = [];
    for (const id of ["a", "b", "c"]) {
      const spot = autoPlace([neck, side], placed, 0.5)!;
      expect(spot.anchorId).toBe("neck_anchor");
      placed.push(newPlacement(id, spot.anchorId, spot.position));
    }
    expect(azimuthOf(placed[0].position)).toBeCloseTo(0.5);
    const angles = placed.map((p) => azimuthOf(p.position));
    for (let i = 0; i < 3; i++)
      for (let j = i + 1; j < 3; j++) expect(Math.abs(angles[i] - angles[j])).toBeGreaterThanOrEqual(ringGap(neck.r) - 1e-9);
  });
  it("moves on to the strap once the neck has three, and uses a point once", () => {
    const three = [0, 1, 2].map((i) => newPlacement(`n${i}`, "neck_anchor", [0, 0.8, 0.1]));
    expect(autoPlace([neck, side], three)!.anchorId).toBe("side_anchor");
    const onLoop = [newPlacement("x", "handle_anchor", loop.at)];
    expect(autoPlace([loop], onLoop)).toBeNull();
    expect(autoPlace([loop], [])!.anchorId).toBe("handle_anchor");
  });
  it("needs anchors", () => {
    expect(autoPlace([], [])).toBeNull();
  });
});

describe("sameDesign", () => {
  it("ignores the order of charms", () => {
    const a = newPlacement("a", "neck_anchor", [0, 0.8, 0.1]);
    const b = newPlacement("b", "side_anchor", [0, 0.6, 0.15]);
    expect(sameDesign({ placements: [a, b], points: [], look: EMPTY_LOOK }, { placements: [b, a], points: [], look: EMPTY_LOOK })).toBe(true);
    expect(sameDesign({ placements: [a], points: [], look: EMPTY_LOOK }, { placements: [{ ...a, scale: 1.2 }], points: [], look: EMPTY_LOOK })).toBe(false);
  });
});
