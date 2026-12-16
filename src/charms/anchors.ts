// Where charms can hang on a bottle. Pure geometry on the bottle's profile (no
// three.js), so it works for samples, imports and scans alike and is unit-tested.
//
// Space is the bottle's normalised space: base at y = 0, height 1, axis +Y.
// An anchor is either a *ring* around the bottle (a cord round the neck, a
// strap round the body), where a charm can sit at any angle, or a *point*
// (the carry loop, the lid, or one the user placed).

import { maxRadius, radiusAt, top, type Profile } from "../bottle3d/profile";

export type Vec3 = [number, number, number];

export type AnchorId = "neck_anchor" | "handle_anchor" | "side_anchor" | "lid_anchor" | `custom_${string}`;

export type Anchor =
  | { id: AnchorId; label: string; kind: "ring"; y: number; r: number }
  | { id: AnchorId; label: string; kind: "point"; at: Vec3 };

/** Anchors a model declares itself (e.g. a carry loop), and ones the user placed. */
export interface AnchorHints {
  handle?: Vec3;
  custom?: { id: string; label?: string; at: Vec3 }[];
}

/** A cord sits a hair outside the surface. */
const CORD = 0.006;

export function anchorsFor(outline: Profile, hints: AnchorHints = {}): Anchor[] {
  const out: Anchor[] = [];
  const h = top(outline);
  const neck = findNeck(outline);
  if (neck) out.push({ id: "neck_anchor", label: "Neck", kind: "ring", y: neck.y, r: neck.r + CORD });
  if (hints.handle) out.push({ id: "handle_anchor", label: "Carry loop", kind: "point", at: hints.handle });
  // A strap around the body: high up, but still on the full-width part, not
  // the sloping shoulder it would slide off.
  const sideY = Math.min(h * 0.7, bodyTop(outline), (neck?.y ?? h) - 0.06);
  out.push({ id: "side_anchor", label: "Body strap", kind: "ring", y: sideY, r: radiusAt(outline, sideY) + CORD });
  // A clip on the lid's edge: its widest point above the neck (or just under the top).
  const rim = findRim(outline, neck?.y ?? h - 0.06);
  out.push({ id: "lid_anchor", label: "Lid rim", kind: "ring", y: rim.y, r: rim.r + CORD });
  for (const c of hints.custom ?? []) {
    out.push({ id: `custom_${c.id}`, label: c.label ?? "Your point", kind: "point", at: c.at });
  }
  return out;
}

/**
 * The neck: the first narrowing above the body, where a cord tied round it
 * would come to rest (the bottom of the narrow part, on top of the shoulder).
 * Null when the bottle has no real neck (a tumbler, a straight can).
 */
export function findNeck(outline: Profile): { y: number; r: number } | null {
  const h = top(outline);
  const rMax = maxRadius(outline);
  // Start above the last point of the full-width body.
  let i0 = 0;
  outline.forEach(([r], i) => {
    if (r >= rMax * 0.95) i0 = i;
  });
  // Walk up while it narrows; stop where it widens again (the cap) or at the top dome.
  let iMin = i0;
  for (let i = i0 + 1; i < outline.length; i++) {
    const [r, y] = outline[i];
    if (y > h - 0.03) break;
    if (r < outline[iMin][0]) iMin = i;
    else if (r > outline[iMin][0] * 1.03) break;
  }
  const rMin = outline[iMin][0];
  if (iMin === i0 || rMin > rMax * 0.8 || outline[iMin][1] > h - 0.05) return null;
  // The lowest point of the narrow part.
  let iRest = iMin;
  while (iRest > i0 && outline[iRest - 1][0] <= rMin * 1.04) iRest--;
  return { y: outline[iRest][1], r: Math.max(rMin, outline[iRest][0]) };
}

/** The top of the full-width body. */
function bodyTop(outline: Profile): number {
  const rMax = maxRadius(outline);
  let y = 0;
  for (const [r, py] of outline) if (r >= rMax * 0.92) y = py;
  return y;
}

/** The lid's widest edge above `fromY` (the highest point at that width). */
function findRim(outline: Profile, fromY: number): { y: number; r: number } {
  const h = top(outline);
  let bestR = 0;
  let bestY = -1;
  for (const [r, y] of outline) {
    if (y <= fromY + 0.01 || y > h - 0.005) continue;
    if (r >= bestR * 0.995) {
      bestY = y;
      bestR = Math.max(r, bestR);
    }
  }
  if (bestY >= 0) return { y: bestY, r: bestR };
  const y = h - Math.min(0.02, h * 0.02);
  return { y, r: radiusAt(outline, y) };
}

/** Outward direction (unit, horizontal) at an angle around the bottle; angle 0 faces +Z (the viewer). */
export const outward = (theta: number): Vec3 => [Math.sin(theta), 0, Math.cos(theta)];

export const azimuthOf = (p: Vec3) => Math.atan2(p[0], p[2]);

/** The hook position on an anchor, `theta` choosing the side of a ring. */
export function hookOn(a: Anchor, theta: number): Vec3 {
  if (a.kind === "point") return a.at;
  const [x, , z] = outward(theta);
  return [x * a.r, a.y, z * a.r];
}

/** Snap a stored hook position back onto an anchor (after the bottle changed). */
export function snap(a: Anchor, p: Vec3): Vec3 {
  return a.kind === "point" ? a.at : hookOn(a, azimuthOf(p));
}

/** The nearest anchor to a point (for drag-and-drop), with its distance. */
export function nearestAnchor(anchors: Anchor[], p: Vec3): { anchor: Anchor; hook: Vec3; distance: number } | null {
  let best: { anchor: Anchor; hook: Vec3; distance: number } | null = null;
  for (const a of anchors) {
    const hook = snap(a, p);
    const d = Math.hypot(hook[0] - p[0], hook[1] - p[1], hook[2] - p[2]);
    if (!best || d < best.distance) best = { anchor: a, hook, distance: d };
  }
  return best;
}

/**
 * How far (radians, outward from straight down) a charm hung at `hook` must
 * tilt so it rests against the bottle instead of inside it. Charms face
 * outward, so what has to clear the surface is their front-to-back half
 * `depth`, over the body (the lower part of `length`; the top is chain).
 * Zero when it hangs freely.
 */
export function clearanceTilt(outline: Profile, hook: Vec3, length: number, depth: number): number {
  const along = Math.hypot(hook[0], hook[2]);
  for (let deg = 0; deg <= 75; deg += 1.5) {
    const a = (deg * Math.PI) / 180;
    let clear = true;
    for (let s = 0.45; s <= 1.0001; s += 0.11) {
      const d = length * s;
      const r = along + Math.sin(a) * d;
      const y = hook[1] - Math.cos(a) * d;
      if (y < 0 || y > top(outline)) continue; // nothing to hit below the base or above the top
      if (r < radiusAt(outline, y) + depth) {
        clear = false;
        break;
      }
    }
    if (clear) return a;
  }
  return (75 * Math.PI) / 180;
}
