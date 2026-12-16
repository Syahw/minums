// Charms mode state for Bottle Studio: the bottle's saved designs, the one
// being edited and its working draft, the selection, the charm being
// previewed, and which charms are unlocked. No three.js here; the viewer
// reflects this state into the scene. Designs are kept by a `DesignRepo`
// (the database, or memory for bottles that aren't saved).

import { useSyncExternalStore } from "react";
import { azimuthOf, hookOn, type Anchor, type AnchorId, type Vec3 } from "../../charms/anchors";
import { freeAngle } from "../../charms/snapping";
import { charmById, CHARMS, FREE_CHARM_IDS, type CharmCategory } from "../../charms/catalog";
import {
  asDesign as fromSet,
  autoPlace,
  cloneDesign,
  EMPTY_DESIGN,
  MAX_EQUIPPED,
  MAX_POINTS,
  newPlacement,
  ringGap,
  sameDesign,
  type Design,
  type Placement,
} from "../../charms/design";
import { lockedNote } from "../../charms/status";
import type { CharmDesign, CharmStatus, UserCharm } from "../../lib/types";
import { MAX_STICKERS, newSticker, withPart, type StickerPlacement } from "../../look/look";
import { stickerById, type StickerCategory } from "../../look/stickers";
import { notify } from "../state";
import type { DesignRepo } from "./repo";

/** The Studio's customise sections. */
export type Section = "style" | "stickers" | "charms";

export interface CharmsState {
  section: Section;
  /** The part being restyled, and the sticker selected. */
  part: string | null;
  stickerKey: string | null;
  stickerCategory: StickerCategory | "all";
  /** Earlier drafts, newest last, for Undo. Cleared when switching designs. */
  history: Design[];
  /** The bottle being customised. */
  bottleId: string | null;
  /** Its saved designs, and whether they outlive the app (a saved bottle). */
  designs: CharmDesign[];
  lasting: boolean;
  /** Loading the designs; editing waits for it. */
  loading: boolean;
  /** Saving or switching: buttons wait for it. */
  busy: boolean;
  /** The design being edited (the one the bottle wears), or null for a new one. */
  designId: number | null;
  /** What that design looks like saved, and the working copy. */
  baseline: Design;
  draft: Design;
  /** Unsaved changes on designs you switched away from, by `bottle:design`. */
  drafts: Record<string, Design>;
  selectedKey: string | null;
  /** A charm shown on the bottle before it's equipped. */
  preview: Placement | null;
  /** The next card picked replaces the selected charm. */
  replacing: boolean;
  addingPoint: boolean;
  category: CharmCategory | "all";
  /** Charm ids the user has earned, and those not seen yet ("New"). */
  unlocked: string[];
  fresh: string[];
  /** Progress toward charms not earned yet, and whether their season is open (by id). */
  status: Record<string, CharmStatus>;
  /** Charms just earned while the Studio is open: play the unlock reveal. */
  celebrate: { ids: string[]; n: number } | null;
  /** The current bottle's anchors (from the scene). */
  anchors: Anchor[];
  /** Bumps when a charm should play its equip animation. */
  pop: { key: string; n: number } | null;
  /** A card being dragged onto the bottle. */
  drag: { charmId: string; x: number; y: number; over: boolean } | null;
}

let state: CharmsState = {
  section: "style",
  part: null,
  stickerKey: null,
  stickerCategory: "all",
  history: [],
  bottleId: null,
  designs: [],
  lasting: false,
  loading: false,
  busy: false,
  designId: null,
  baseline: EMPTY_DESIGN,
  draft: EMPTY_DESIGN,
  drafts: {},
  selectedKey: null,
  preview: null,
  replacing: false,
  addingPoint: false,
  category: "all",
  unlocked: [],
  fresh: [],
  status: {},
  celebrate: null,
  anchors: [],
  pop: null,
  drag: null,
};
const listeners = new Set<() => void>();
/** A charm to try on as soon as the bottle is ready (see `tryOn`). */
let wanted: string | null = null;

/** Which way the camera faces the bottle (an angle round it), so new charms land in view. */
let facingSource: () => number = () => 0;
export function setFacingSource(f: (() => number) | null) {
  facingSource = f ?? (() => 0);
}

export const getCharms = () => state;

export function setCharms(patch: Partial<CharmsState> | ((s: CharmsState) => Partial<CharmsState>)) {
  state = { ...state, ...(typeof patch === "function" ? patch(state) : patch) };
  listeners.forEach((l) => l());
  if (wanted) flushTryOn();
}

export function useCharms<T>(sel: (s: CharmsState) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => sel(state),
  );
}

export const isDirty = (s: CharmsState = state) => !!s.bottleId && !sameDesign(s.draft, s.baseline);
/** Earned, or a free accessory. */
export const isUnlocked = (charmId: string, s: CharmsState = state) => s.unlocked.includes(charmId) || FREE_CHARM_IDS.includes(charmId);

// ── unlocks (earned charms) ─────────────────────────────────────────────

let synced = false;
let popN = 0;

/**
 * Charms follow what the user has earned (the snapshot's `charms`). Ones not
 * seen yet are `fresh` ("New"). A charm earned while the Studio is open is
 * celebrated; the first sync after opening only sets the baseline.
 */
export function syncUnlocks(earned: UserCharm[]) {
  const known = new Set(CHARMS.map((c) => c.id));
  const mine = earned.filter((c) => known.has(c.charmId));
  const unlocked = mine.map((c) => c.charmId).sort();
  const fresh = mine.filter((c) => !c.seen).map((c) => c.charmId).sort();
  const gained = synced ? unlocked.filter((id) => !state.unlocked.includes(id)) : [];
  synced = true;
  if (unlocked.join() === state.unlocked.join() && fresh.join() === state.fresh.join()) {
    if (wanted) flushTryOn();
    return;
  }
  setCharms({ unlocked, fresh, ...(gained.length ? { celebrate: { ids: gained, n: ++popN } } : {}) });
  for (const id of gained) notify(`New charm unlocked: ${charmById(id)?.name ?? id}!`);
}

// ── a charm asked for from elsewhere (Awards' "Try it on") ───────────────

/**
 * Show `charmId` on the bottle being customised. It waits until the Studio
 * knows what's earned, the bottle's designs have loaded (loading clears any
 * preview) and its hook points are known, then previews it like a click would.
 */
export function tryOn(charmId: string) {
  if (!charmById(charmId)) return;
  wanted = charmId;
  setCharms({ section: "charms", selectedKey: null, stickerKey: null, replacing: false, addingPoint: false });
}

function flushTryOn() {
  const id = wanted;
  if (!id || !synced || !state.bottleId || state.loading || !state.anchors.length) return;
  wanted = null;
  if (!isUnlocked(id)) {
    const def = charmById(id);
    notify(def ? `${def.name} is locked. ${lockedNote(def, state.status[id]).full}` : `${id} is locked.`);
    return;
  }
  preview(id);
}

/** Progress toward the charms not earned yet (from the rewards board). */
export function syncStatus(list: CharmStatus[]) {
  setCharms({ status: Object.fromEntries(list.map((c) => [c.id, c])) });
}

/** Where "the user has seen these new charms" is reported (the backend, in the app). */
let seenSink: (ids: string[]) => void = () => {};
export function setSeenSink(f: (ids: string[]) => void) {
  seenSink = f;
}

/** Done celebrating (the reveal finished or was dismissed). */
export function endCelebration() {
  setCharms({ celebrate: null });
}

// ── opening, closing and saving ──────────────────────────────────────────

let repo: DesignRepo | null = null;
/** Bumps on every open, so a slow load for a bottle you've left is ignored. */
let openN = 0;

const draftKey = (bottleId: string, designId: number | null) => `${bottleId}:${designId ?? "new"}`;
const asDesign = (d: CharmDesign | undefined): Design => fromSet(d);
const errText = (e: unknown) => (e instanceof Error ? e.message : typeof e === "string" ? e : "Something went wrong.");

/** Edit `designId` (from `designs`): its unsaved changes if any, else its saved look. */
function editing(s: CharmsState, designs: CharmDesign[], designId: number | null, drafts = s.drafts): Partial<CharmsState> {
  const baseline = asDesign(designs.find((d) => d.id === designId));
  const stashed = s.bottleId ? drafts[draftKey(s.bottleId, designId)] : undefined;
  return {
    designs,
    designId,
    baseline,
    draft: cloneDesign(stashed ?? baseline),
    drafts,
    selectedKey: null,
    preview: null,
    replacing: false,
    addingPoint: false,
    stickerKey: null,
    history: [],
  };
}

/** Start customising a bottle: load its designs and edit the one it wears. */
export async function openFor(bottleId: string, designs: DesignRepo) {
  if (state.bottleId === bottleId && repo === designs) return;
  const n = ++openN;
  repo = designs;
  setCharms((s) => ({
    drafts: stash(s),
    bottleId,
    designs: [],
    lasting: designs.lasting,
    loading: true,
    designId: null,
    baseline: EMPTY_DESIGN,
    draft: EMPTY_DESIGN,
    selectedKey: null,
    preview: null,
    replacing: false,
    addingPoint: false,
  }));
  try {
    const list = await designs.list();
    if (n !== openN) return;
    setCharms((s) => ({ ...editing(s, list, list.find((d) => d.active)?.id ?? null), loading: false }));
  } catch (e) {
    if (n !== openN) return;
    setCharms({ loading: false });
    notify(errText(e), "error");
  }
}

/** Leave charms mode. Unsaved changes stay as a draft for next time; new charms have now been seen. */
export function close() {
  if (state.bottleId && state.fresh.length) seenSink(state.fresh);
  openN++;
  repo = null;
  setCharms((s) => ({
    drafts: stash(s),
    bottleId: null,
    designs: [],
    loading: false,
    busy: false,
    designId: null,
    baseline: EMPTY_DESIGN,
    draft: EMPTY_DESIGN,
    selectedKey: null,
    preview: null,
    replacing: false,
    addingPoint: false,
    drag: null,
    stickerKey: null,
    history: [],
  }));
}

/** The drafts, with the current design's kept only if it has unsaved changes. */
function stash(s: CharmsState): Record<string, Design> {
  if (!s.bottleId || s.loading) return s.drafts;
  const key = draftKey(s.bottleId, s.designId);
  const { [key]: _old, ...rest } = s.drafts;
  return isDirty(s) ? { ...rest, [key]: s.draft } : rest;
}

/** Run a design operation on the open bottle; false if it failed or the bottle changed meanwhile. */
async function withRepo(f: (r: DesignRepo) => Promise<void>): Promise<boolean> {
  const r = repo;
  if (!r || state.loading || state.busy) return false;
  const n = openN;
  setCharms({ busy: true });
  try {
    await f(r);
    return n === openN;
  } catch (e) {
    notify(errText(e), "error");
    return false;
  } finally {
    if (n === openN) setCharms({ busy: false });
  }
}

const reload = async (r: DesignRepo) => r.list();

/** Save the draft into the design being edited (a new design if there isn't one). */
export async function save() {
  const draft = cloneDesign(state.draft);
  const id = state.designId;
  let saved: CharmDesign | null = null;
  const ok = await withRepo(async (r) => {
    saved = await r.save(id, draft);
    const list = await reload(r);
    setCharms((s) => {
      const drafts = { ...s.drafts };
      delete drafts[draftKey(s.bottleId!, id)];
      // Keep editing what's on screen: only the baseline moves.
      return { designs: list, designId: saved!.id, baseline: asDesign(saved!), drafts };
    });
  });
  if (ok && saved) notify(id == null ? `Saved as “${(saved as CharmDesign).name}”.` : "Design saved.");
}

/** Save the draft as a new design the bottle wears. The design you started from stays as it was. */
export async function saveAsNew(name?: string) {
  const draft = cloneDesign(state.draft);
  const from = state.designId;
  let saved: CharmDesign | null = null;
  const ok = await withRepo(async (r) => {
    saved = await r.save(null, draft, name);
    const list = await reload(r);
    setCharms((s) => {
      const drafts = { ...s.drafts };
      delete drafts[draftKey(s.bottleId!, from)];
      return { designs: list, designId: saved!.id, baseline: asDesign(saved!), drafts };
    });
  });
  if (ok && saved) notify(`Saved as “${(saved as CharmDesign).name}”.`);
}

/** Wear another design (or none, to start a new one). Unsaved changes are kept for later. */
export async function switchTo(id: number | null) {
  if (id === state.designId) return;
  await withRepo(async (r) => {
    await r.activate(id);
    const list = await reload(r);
    setCharms((s) => editing(s, list, id, stash(s)));
  });
}

export async function renameDesign(id: number, name: string) {
  await withRepo(async (r) => {
    await r.rename(id, name);
    const list = await reload(r);
    setCharms({ designs: list });
  });
}

export async function duplicateDesign(id: number) {
  let made: CharmDesign | null = null;
  const ok = await withRepo(async (r) => {
    made = await r.duplicate(id);
    const list = await reload(r);
    setCharms({ designs: list });
  });
  if (ok && made) notify(`Made “${(made as CharmDesign).name}”.`);
}

/** Delete a design. If it was being edited, edit whatever the bottle wears now. */
export async function deleteDesign(id: number) {
  const name = state.designs.find((d) => d.id === id)?.name;
  const ok = await withRepo(async (r) => {
    await r.remove(id);
    const list = await reload(r);
    setCharms((s) => {
      const drafts = { ...s.drafts };
      delete drafts[draftKey(s.bottleId!, id)];
      if (s.designId !== id) return { designs: list, drafts };
      return editing(s, list, list.find((d) => d.active)?.id ?? null, drafts);
    });
  });
  if (ok && name) notify(`Deleted “${name}”.`);
}

/** Throw away changes since the last save (Undo can bring them back). */
export function reset() {
  if (!state.bottleId || !isDirty()) return;
  setCharms((s) => ({
    history: pushed(s),
    draft: cloneDesign(s.baseline),
    selectedKey: null,
    stickerKey: null,
    preview: null,
    replacing: false,
    addingPoint: false,
  }));
  lastEdit = null;
}

/** Step back one change. */
export function undo() {
  const prev = state.history[state.history.length - 1];
  if (!prev) return;
  lastEdit = null;
  setCharms((s) => ({
    draft: prev,
    history: s.history.slice(0, -1),
    selectedKey: prev.placements.some((p) => p.key === s.selectedKey) ? s.selectedKey : null,
    stickerKey: prev.look.stickers.some((p) => p.key === s.stickerKey) ? s.stickerKey : null,
    preview: null,
    replacing: false,
  }));
}

const MAX_HISTORY = 40;
/** The edit that made the last history entry, so a slider drag is one Undo step. */
let lastEdit: string | null = null;
const pushed = (s: CharmsState) => [...s.history, s.draft].slice(-MAX_HISTORY);

// ── editing ─────────────────────────────────────────────────────────────

/**
 * Change the draft. Each change is an Undo step, except repeats of the same
 * continuous edit (`coalesce`, e.g. dragging one slider), which share one.
 */
function setDraft(f: (d: Design) => Design, extra: Partial<CharmsState> = {}, coalesce: string | null = null) {
  setCharms((s) => {
    const draft = f(s.draft);
    if (draft === s.draft) return extra;
    const same = coalesce !== null && coalesce === lastEdit;
    return { draft, history: same ? s.history : pushed(s), ...extra };
  });
  lastEdit = coalesce;
}

export function select(key: string | null) {
  setCharms({ selectedKey: key, replacing: false, preview: key ? null : state.preview });
}

/** Can this charm go on the bottle right now? Says why not. */
function canEquip(charmId: string): boolean {
  const def = charmById(charmId);
  if (!def) return false;
  if (!isUnlocked(charmId)) {
    notify(`${def.name} is locked. ${lockedNote(def, state.status[charmId]).full}`);
    return false;
  }
  if (state.draft.placements.length >= MAX_EQUIPPED) {
    notify(`A bottle holds up to ${MAX_EQUIPPED} charms. Remove one first.`);
    return false;
  }
  return true;
}

/**
 * Put a charm on the bottle, at `target` (a drop) or the best free spot.
 * Already on? Just selects it.
 */
export function equip(charmId: string, target?: { anchorId: AnchorId; position: Vec3 }) {
  const on = state.draft.placements.find((p) => p.charmId === charmId);
  if (on) {
    if (target) return move(on.key, target.anchorId, target.position);
    return select(on.key);
  }
  if (!canEquip(charmId)) return;
  const spot = target ?? (state.preview?.charmId === charmId ? state.preview : null) ?? autoPlace(state.anchors, state.draft.placements, facingSource());
  if (!spot) return notify("This bottle has nowhere to hang a charm yet.");
  const p = state.preview?.charmId === charmId && !target ? { ...state.preview } : newPlacement(charmId, spot.anchorId, spot.position);
  p.position = clearSpot(p.key, p.anchorId, p.position, state.draft.placements);
  setDraft((d) => ({ ...d, placements: [...d.placements, p] }), {
    preview: null,
    selectedKey: p.key,
    replacing: false,
    pop: { key: p.key, n: ++popN },
  });
}

/** Show a charm on the bottle without equipping it. */
export function preview(charmId: string) {
  const on = state.draft.placements.find((p) => p.charmId === charmId);
  if (on) return select(on.key);
  if (!isUnlocked(charmId)) return;
  if (state.preview?.charmId === charmId) return;
  const spot = autoPlace(state.anchors, state.draft.placements, facingSource());
  if (!spot) return;
  const p = newPlacement(charmId, spot.anchorId, spot.position);
  setCharms({ preview: p, selectedKey: null, replacing: false, pop: { key: p.key, n: ++popN } });
}

export function cancelPreview() {
  setCharms({ preview: null });
}

export function update(key: string, patch: Partial<Omit<Placement, "key" | "charmId">>, coalesce: string | null = null) {
  setDraft((d) => ({ ...d, placements: d.placements.map((p) => (p.key === key ? { ...p, ...patch } : p)) }), {}, coalesce);
}

export function move(key: string, anchorId: AnchorId, position: Vec3) {
  update(key, { anchorId, position: clearSpot(key, anchorId, position, state.draft.placements) });
  setCharms({ selectedKey: key });
}

export function remove(key: string) {
  setDraft((d) => ({ ...d, placements: d.placements.filter((p) => p.key !== key) }), { selectedKey: null, replacing: false });
}

/** Swap the selected charm for another, keeping its spot, angle and size. */
export function replaceWith(charmId: string) {
  const key = state.selectedKey;
  const old = state.draft.placements.find((p) => p.key === key);
  if (!old || old.charmId === charmId) return setCharms({ replacing: false });
  const def = charmById(charmId);
  if (!def || !isUnlocked(charmId)) return;
  if (state.draft.placements.some((p) => p.charmId === charmId)) return notify(`${def.name} is already on this bottle.`);
  const next: Placement = { ...old, key: charmId, charmId };
  setDraft((d) => ({ ...d, placements: d.placements.map((p) => (p.key === key ? next : p)) }), {
    selectedKey: next.key,
    replacing: false,
    pop: { key: next.key, n: ++popN },
  });
}

/** On a ring, slide a charm to the nearest spot not already taken by another. */
function clearSpot(key: string, anchorId: AnchorId, position: Vec3, placements: Placement[]): Vec3 {
  const a = state.anchors.find((x) => x.id === anchorId);
  if (!a || a.kind !== "ring") return position;
  const taken = placements.filter((p) => p.key !== key && p.anchorId === anchorId).map((p) => azimuthOf(p.position));
  return hookOn(a, freeAngle(taken, azimuthOf(position), ringGap(a.r)));
}

// ── your own hook points ────────────────────────────────────────────────

export function addPoint(at: Vec3) {
  if (state.draft.points.length >= MAX_POINTS) {
    setCharms({ addingPoint: false });
    return notify(`Up to ${MAX_POINTS} hook points per bottle.`);
  }
  const used = new Set(state.draft.points.map((p) => p.id));
  let n = 1;
  while (used.has(`p${n}`)) n++;
  const point = { id: `p${n}`, label: `Point ${n}`, at: at.map((v) => Math.round(v * 1e4) / 1e4) as Vec3 };
  setDraft((d) => ({ ...d, points: [...d.points, point] }), { addingPoint: false });
  notify(`${point.label} added. Drag a charm onto it.`);
}

/** Remove a hook point; charms on it move to the best free spot. */
export function removePoint(id: string) {
  const anchorId = `custom_${id}` as AnchorId;
  setDraft((d) => {
    const anchors = state.anchors.filter((a) => a.id !== anchorId);
    const kept = d.placements.filter((p) => p.anchorId !== anchorId);
    for (const p of d.placements.filter((q) => q.anchorId === anchorId)) {
      const spot = autoPlace(anchors, kept, facingSource());
      if (spot) kept.push({ ...p, ...spot });
    }
    return { ...d, points: d.points.filter((p) => p.id !== id), placements: kept };
  });
}

/** Everything shown on the bottle: the draft, plus a previewed charm. */
export function shownPlacements(s: CharmsState = state): Placement[] {
  return s.preview ? [...s.draft.placements, s.preview] : s.draft.placements;
}

// ── the look: colours, finishes and stickers ─────────────────────────────

export function setSection(section: Section) {
  setCharms({ section, selectedKey: null, stickerKey: null, preview: null, replacing: false, addingPoint: false });
}

/** Recolour or refinish a part (`null` puts that back to the part's own). */
export function stylePart(part: string, patch: { color?: string | null; finish?: string | null }, coalesce: string | null = null) {
  setDraft((d) => ({ ...d, look: withPart(d.look, part, patch) }), { part }, coalesce);
}

export function resetPart(part: string) {
  setDraft((d) => ({ ...d, look: { ...d.look, parts: d.look.parts.filter((p) => p.part !== part) } }));
}

/** Put a sticker on the side of the bottle facing you. */
export function addSticker(stickerId: string) {
  const def = stickerById(stickerId);
  if (!def) return;
  if (state.draft.look.stickers.length >= MAX_STICKERS) return notify(`A bottle holds up to ${MAX_STICKERS} stickers. Remove one first.`);
  const st = newSticker(state.draft.look, stickerId, facingSource());
  setDraft((d) => ({ ...d, look: { ...d.look, stickers: [...d.look.stickers, st] } }), { stickerKey: st.key });
}

export function selectSticker(key: string | null) {
  setCharms({ stickerKey: key });
}

export function updateSticker(key: string, patch: Partial<Omit<StickerPlacement, "key">>, coalesce: string | null = null) {
  setDraft((d) => ({ ...d, look: { ...d.look, stickers: d.look.stickers.map((s) => (s.key === key ? { ...s, ...patch } : s)) } }), {}, coalesce);
}

export function moveSticker(key: string, angle: number, y: number) {
  const tau = Math.PI * 2;
  updateSticker(key, { angle: ((angle % tau) + tau) % tau, y: Math.min(1, Math.max(0, y)) });
  setCharms({ stickerKey: key });
}

export function removeSticker(key: string) {
  setDraft((d) => ({ ...d, look: { ...d.look, stickers: d.look.stickers.filter((s) => s.key !== key) } }), { stickerKey: null });
}

/** Swap a sticker's art, keeping its spot, turn and size. */
export function swapSticker(key: string, stickerId: string) {
  if (!stickerById(stickerId)) return;
  updateSticker(key, { stickerId });
}
