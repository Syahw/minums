// Pointer → anchor snapping for dragging charms onto a bottle. Pure maths (no
// three.js): the caller passes the pointer's ray in bottle space and a way to
// project a bottle-space point to the screen, so it's unit-tested.

import { azimuthOf, hookOn, type Anchor, type Vec3 } from "./anchors";

export interface Ray {
  origin: Vec3;
  dir: Vec3;
}

export interface SnapTarget {
  anchor: Anchor;
  /** Where the charm would hook on (bottle space). */
  hook: Vec3;
  /** How far the pointer is from that hook on screen (px). */
  px: number;
}

/**
 * The anchor (and the spot on it) nearest the pointer on screen. On a ring,
 * the spot is where the pointer's ray crosses the ring's height, so dragging
 * left and right walks the charm around the bottle.
 */
export function snapToPointer(
  anchors: readonly Anchor[],
  ray: Ray,
  pointer: [number, number],
  project: (p: Vec3) => [number, number],
): SnapTarget | null {
  let best: SnapTarget | null = null;
  for (const a of anchors) {
    const hook = a.kind === "point" ? a.at : hookOn(a, ringAngle(a.y, ray));
    const [sx, sy] = project(hook);
    const px = Math.hypot(sx - pointer[0], sy - pointer[1]);
    if (!best || px < best.px) best = { anchor: a, hook, px };
  }
  return best;
}

/** The angle round the bottle where `ray` passes the height `y`. */
export function ringAngle(y: number, ray: Ray): number {
  const { origin: o, dir: d } = ray;
  let t: number;
  if (Math.abs(d[1]) > 1e-4) {
    t = (y - o[1]) / d[1];
  } else {
    // Looking level: the ray's closest approach to the axis.
    t = -(o[0] * d[0] + o[2] * d[2]) / Math.max(1e-9, d[0] * d[0] + d[2] * d[2]);
  }
  // Behind the camera: use the closest approach to the axis instead.
  if (t < 0) t = Math.max(0, -(o[0] * d[0] + o[2] * d[2]) / Math.max(1e-9, d[0] * d[0] + d[2] * d[2]));
  const q: Vec3 = [o[0] + d[0] * t, y, o[2] + d[2] * t];
  return Math.hypot(q[0], q[2]) < 1e-6 ? azimuthOf(o) : azimuthOf(q);
}

/**
 * A free angle on a ring for a new charm: the front first, then alternating
 * either side, keeping clear of the charms already there.
 */
export function freeAngle(taken: number[], facing = 0, gap = 0.42): number {
  const clear = (a: number) => taken.every((t) => Math.abs(wrap(a - t)) >= gap);
  // Nearest first, in quarter-gap steps either side.
  for (let i = 0; i < 64; i++) {
    const a = facing + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (gap / 4);
    if (clear(a)) return wrap(a);
  }
  return wrap(facing);
}

export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
