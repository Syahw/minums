// A bottle's charm design: which charms hang where, plus the user's own hook
// points. Pure data and rules (no three.js), shared by the Studio UI, the
// scene and (later) storage.

import { azimuthOf, hookOn, type Anchor, type AnchorId, type Vec3 } from "./anchors";
import { freeAngle } from "./snapping";
import type { CharmSet } from "../lib/types";
import { EMPTY_LOOK, sameLook, tidyLook, type Look } from "../look/look";

/** One charm on a bottle, as stored. */
export interface Placement {
  /** Unique per placement (one of each charm per bottle, so the charm id). */
  key: string;
  charmId: string;
  anchorId: AnchorId;
  /** The hook, in normalised bottle space. */
  position: Vec3;
  /** [tilt forward/back, twist about the hanging line, tilt sideways] (rad). */
  rotation: Vec3;
  /** 1 = life size. */
  scale: number;
  /** 0 (still) … 1 (normal) … 1.5 (extra swingy). */
  swing?: number;
}

/** A hook point the user placed on the bottle (normalised bottle space). */
export interface CustomPoint {
  id: string;
  label: string;
  at: Vec3;
}

export interface Design {
  placements: Placement[];
  points: CustomPoint[];
  /** Part colours and finishes, and stickers. */
  look: Look;
}

export const EMPTY_DESIGN: Design = { placements: [], points: [], look: EMPTY_LOOK };

/** A design from stored data (designs saved before looks have none). */
export const asDesign = (set: CharmSet | null | undefined): Design =>
  set ? cloneDesign({ placements: set.placements as Placement[], points: set.points, look: tidyLook(set.look) }) : EMPTY_DESIGN;
export const SCALE_RANGE = [0.6, 1.6] as const;
export const MAX_EQUIPPED = 6;
export const MAX_POINTS = 4;
/** About one charm's width, in normalised bottle units. */
const CHARM_WIDTH = 0.088;

/** Where a new charm goes when it isn't dropped somewhere: neck, then strap, lid, loop, your points. */
const PREFERRED: AnchorId[] = ["neck_anchor", "side_anchor", "lid_anchor", "handle_anchor"];

/**
 * A spot for a new charm, facing the viewer (`facing`, an angle round the
 * bottle) and clear of the charms already there. Fills the neck first, then
 * spreads to the other anchors.
 */
export function autoPlace(anchors: readonly Anchor[], existing: Placement[], facing = 0): { anchorId: AnchorId; position: Vec3 } | null {
  const order = [...PREFERRED.map((id) => anchors.find((a) => a.id === id)), ...anchors.filter((a) => a.id.startsWith("custom_"))].filter(
    (a): a is Anchor => !!a,
  );
  // A ring takes up to three charms before the next anchor is used; a point takes one.
  for (const a of order) {
    const here = existing.filter((p) => p.anchorId === a.id);
    if (a.kind === "point") {
      if (here.length === 0) return { anchorId: a.id, position: a.at };
      continue;
    }
    if (here.length >= 3) continue;
    const gap = ringGap(a.r);
    const angle = freeAngle(
      here.map((p) => azimuthOf(p.position)),
      facing,
      gap,
    );
    return { anchorId: a.id, position: hookOn(a, angle) };
  }
  // Everywhere is busy: share the first ring anyway.
  const first = order.find((a) => a.kind === "ring");
  if (!first) return null;
  return { anchorId: first.id, position: hookOn(first, facing) };
}

/** Angle between neighbouring charms on a ring of radius `r`: about a charm's width (≈2 cm on a 24 cm bottle). */
export const ringGap = (r: number) => Math.min(1.3, Math.max(0.35, CHARM_WIDTH / Math.max(r, 1e-3)));

export function newPlacement(charmId: string, anchorId: AnchorId, position: Vec3): Placement {
  return { key: charmId, charmId, anchorId, position, rotation: [0, 0, 0], scale: 1, swing: 1 };
}

/** Same design? (Order of charms, parts and stickers doesn't matter.) */
export function sameDesign(a: Design, b: Design): boolean {
  const norm = (d: Design) => JSON.stringify({ p: [...d.placements].sort((x, y) => x.key.localeCompare(y.key)), q: d.points });
  return norm(a) === norm(b) && sameLook(a.look, b.look);
}

export const cloneDesign = (d: Design): Design => JSON.parse(JSON.stringify(d)) as Design;
