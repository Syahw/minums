// Saved charm designs kept in memory, with the same rules as the native store
// (`db.rs` / `core.rs`): one worn design per bottle, tidy unique names, copies
// not worn, deleting the worn one wears the most recently changed other. Used
// by the browser preview's mock backend and for bottles that aren't saved yet.

import type { CharmDesign, CharmSet } from "../lib/types";
import { tidyLook } from "../look/look";

export interface DesignBook {
  designs: CharmDesign[];
  nextDesignId: number;
}

const GONE = "That design or bottle no longer exists";
const MAX_CHARMS = 6;
const MAX_POINTS = 4;

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Clamp sizes and counts, as the native side does. */
export function tidySet(set: CharmSet): CharmSet {
  return copy({
    placements: set.placements.slice(0, MAX_CHARMS).map((p) => ({ ...p, scale: Math.max(0.6, Math.min(1.6, p.scale)) })),
    points: set.points.slice(0, MAX_POINTS),
    look: tidyLook(set.look),
  });
}

/** A tidy name, "Design N" when blank, unique among the bottle's other designs. */
export function designName(book: DesignBook, bottleId: number, wanted: string, own: number | null): string {
  const taken = book.designs.filter((d) => d.bottleId === bottleId && d.id !== own).map((d) => d.name);
  const w = wanted.split(/\s+/).filter(Boolean).join(" ").slice(0, 40);
  if (w && !taken.includes(w)) return w;
  const stem = w || "Design";
  let n = stem === "Design" ? taken.length + 1 : 2;
  while (taken.includes(`${stem} ${n}`)) n++;
  return `${stem} ${n}`;
}

function find(book: DesignBook, id: number): CharmDesign {
  const d = book.designs.find((x) => x.id === id);
  if (!d) throw new Error(GONE);
  return d;
}

export const listDesigns = (book: DesignBook, bottleId: number) => copy(book.designs.filter((d) => d.bottleId === bottleId));

export function wornSet(book: DesignBook, bottleId: number): CharmSet | null {
  const d = book.designs.find((x) => x.bottleId === bottleId && x.active);
  return d ? copy({ placements: d.placements, points: d.points, look: tidyLook(d.look) }) : null;
}

/** Save into design `id`, or as a new design the bottle wears. */
export function saveDesign(book: DesignBook, bottleId: number, id: number | null, set: CharmSet, name?: string, now = Date.now()): CharmDesign {
  if (id != null) {
    const d = find(book, id);
    if (d.bottleId !== bottleId) throw new Error(GONE);
    Object.assign(d, tidySet(set), { updatedAt: now });
    if (name !== undefined) d.name = designName(book, bottleId, name, id);
    return copy(d);
  }
  book.designs.forEach((d) => {
    if (d.bottleId === bottleId) d.active = false;
  });
  const d: CharmDesign = {
    id: book.nextDesignId++,
    bottleId,
    name: designName(book, bottleId, name ?? "", null),
    active: true,
    ...tidySet(set),
    createdAt: now,
    updatedAt: now,
  };
  book.designs.push(d);
  return copy(d);
}

export function renameDesign(book: DesignBook, id: number, name: string, now = Date.now()): CharmDesign {
  const d = find(book, id);
  d.name = designName(book, d.bottleId, name, id);
  d.updatedAt = now;
  return copy(d);
}

export function duplicateDesign(book: DesignBook, id: number, now = Date.now()): CharmDesign {
  const src = find(book, id);
  const d: CharmDesign = {
    ...copy(src),
    id: book.nextDesignId++,
    name: designName(book, src.bottleId, `${src.name.slice(0, 34)} copy`, null),
    active: false,
    createdAt: now,
    updatedAt: now,
  };
  book.designs.push(d);
  return copy(d);
}

export function deleteDesign(book: DesignBook, id: number) {
  const d = book.designs.find((x) => x.id === id);
  if (!d) return;
  book.designs = book.designs.filter((x) => x.id !== id);
  if (!d.active) return;
  const next = book.designs.filter((x) => x.bottleId === d.bottleId).sort((a, b) => b.updatedAt - a.updatedAt || b.id - a.id)[0];
  if (next) next.active = true;
}

export function activateDesign(book: DesignBook, bottleId: number, id: number | null) {
  if (id != null && find(book, id).bottleId !== bottleId) throw new Error(GONE);
  book.designs.forEach((d) => {
    if (d.bottleId === bottleId) d.active = d.id === id;
  });
}

export function forgetBottle(book: DesignBook, bottleId: number) {
  book.designs = book.designs.filter((d) => d.bottleId !== bottleId);
}
