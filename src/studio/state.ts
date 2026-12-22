// Bottle Studio state. The gallery combines:
// - **your bottles**, saved in Minums' database (they arrive with every
//   snapshot, so drinks logged from the island show up here live);
// - the **sample designs**, built-in demos you can try and then keep;
// - **imported previews** that haven't been kept yet.
// Demo and preview contents live in memory only. The scanner has its own
// store (src/scanner/session.ts).

import { isPlainLook } from "../look/look";
import { useSyncExternalStore } from "react";
import type { ModelSource } from "../bottle3d/model";
import type { Quat } from "../bottle3d/orient";
import type { Profile } from "../bottle3d/profile";
import { cavityOf, outlineOf, sampleById, SAMPLES } from "../bottle3d/samples";
import type { ViewerState } from "../components/bottle/BottleViewer";
import { getBackend } from "../lib/backend";
import type { Bottle, CharmSet, DrinkType, Settings, Snapshot } from "../lib/types";
import { loadSets } from "../scanner/session";
import { getScanStorage, PREVIEW_PROVIDER, type ModelInfo, type ScanSummary } from "../scanner/storage";

export interface StudioBottle {
  id: string;
  name: string;
  tagline: string;
  materialLabel: string;
  /**
   * Where the model came from: a built-in design, an imported file, a real
   * reconstruction of the user's photos, or the browser preview's simulation.
   */
  origin: "sample" | "import" | "scan" | "preview";
  source: ModelSource;
  capacityMl: number;
  currentMl: number;
  drinkType: DrinkType;
  ice: boolean;
  heightCm: number | null;
  outline: Profile;
  cavity: Profile;
  swatch: string;
  fileBytes?: number;
  /** Saved in the database (a demo or an unsaved preview has none). */
  dbId?: number;
  /** Drinks are taken from this bottle. */
  active?: boolean;
  /** For scans: the photo set and how its model was made. */
  scanId?: string;
  model?: ModelInfo;
  /** Unsaved imports keep their bytes until kept or closed. */
  importBytes?: ArrayBuffer;
  /** Identifies the model on screen; the viewer reloads only when it changes. */
  sourceKey?: string;
  /** The charm design it's wearing (saved bottles: from the database; others: until you quit). */
  charms?: CharmSet | null;
}

export interface StudioState {
  /**
   * The viewer, the viewer with charm editing, or the scanner or share card
   * (which replace the viewer so only one of them holds the GPU).
   */
  mode: "view" | "charms" | "scan" | "share";
  bottles: StudioBottle[];
  selectedId: string;
  seeThrough: boolean;
  autoRotate: boolean;
  viewer: ViewerState;
  /** Everything about today (for the companion), once it has arrived. */
  snap: Snapshot | null;
  /** Being poured from the selected bottle: how much so far, and whether it's still going. */
  pour: { ml: number; holding: boolean };
  notice: { id: number; text: string; tone: "info" | "error" } | null;
}

const demo = (): StudioBottle[] =>
  SAMPLES.map((s, i) => ({
    id: s.id,
    name: s.name,
    tagline: s.tagline,
    materialLabel: s.materialLabel,
    origin: "sample",
    source: { kind: "sample", id: s.id },
    capacityMl: s.capacityMl,
    // Start each sample at a different level so the gallery reads at a glance.
    currentMl: Math.round(s.capacityMl * [0.68, 0.42, 0.9][i % 3]),
    drinkType: "water",
    ice: false,
    heightCm: s.heightCm,
    outline: outlineOf(s),
    cavity: cavityOf(s),
    swatch: s.swatch,
  }));

let state: StudioState = {
  mode: "view",
  bottles: demo(),
  selectedId: SAMPLES[0].id,
  seeThrough: true,
  autoRotate: false,
  viewer: { status: "loading" },
  snap: null,
  pour: { ml: 0, holding: false },
  notice: null,
};
const listeners = new Set<() => void>();

export const getStudio = () => state;

export function setStudio(patch: Partial<StudioState> | ((s: StudioState) => Partial<StudioState>)) {
  state = { ...state, ...(typeof patch === "function" ? patch(state) : patch) };
  listeners.forEach((l) => l());
}

export function useStudio<T>(sel: (s: StudioState) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => sel(state),
  );
}

export function selected(s: StudioState = state): StudioBottle {
  return s.bottles.find((b) => b.id === s.selectedId) ?? s.bottles[0];
}

export function updateBottle(id: string, patch: Partial<StudioBottle> | ((b: StudioBottle) => Partial<StudioBottle>)) {
  setStudio((s) => ({
    bottles: s.bottles.map((b) => (b.id === id ? { ...b, ...(typeof patch === "function" ? patch(b) : patch) } : b)),
  }));
}

const errText = (e: unknown) => (e instanceof Error ? e.message : typeof e === "string" ? e : "Something went wrong.");
async function backendCall<T>(f: (b: Awaited<ReturnType<typeof getBackend>>) => Promise<T>): Promise<T | undefined> {
  try {
    return await f(await getBackend());
  } catch (e) {
    notify(errText(e), "error");
    return undefined;
  }
}

// ── syncing saved bottles from the snapshot ─────────────────────────────

/** Select a saved bottle as soon as it appears (its snapshot may arrive after the call returns). */
let selectWhenSaved: ((b: Bottle) => boolean) | null = null;
const requestedScanBottles = new Set<string>();

const modelCache = new Map<string, Promise<ArrayBuffer>>();
function modelLoader(dbId: number, version: string) {
  const key = `${dbId}@${version}`;
  return () => {
    let p = modelCache.get(key);
    if (!p) {
      p = getBackend().then((b) => b.bottleModel(dbId));
      p.catch(() => modelCache.delete(key));
      modelCache.set(key, p);
    }
    return p;
  };
}

/** Changes here mean a different model on screen (anything else keeps the viewer as it is). */
const modelKey = (b: Bottle, m: ModelInfo | undefined) =>
  `${b.kind}|${b.sampleId}|${m?.provider ?? ""}|${m?.madeAt ?? ""}|${m?.orientation?.join(",") ?? "auto"}`;

export function syncBottles(saved: Bottle[], activeId: number | null, sets: ScanSummary[]) {
  setStudio((s) => {
    const prevById = new Map(s.bottles.filter((b) => b.dbId != null).map((b) => [b.dbId as number, b]));
    const mine = saved.map((b): StudioBottle => {
      const set = b.scanId ? sets.find((x) => x.id === b.scanId) : undefined;
      const m = set?.model ?? undefined;
      const prev = prevById.get(b.id);
      const key = modelKey(b, m);
      const same = prev?.sourceKey === key;
      const preview = m?.provider === PREVIEW_PROVIDER;
      const design = b.sampleId ? sampleById(b.sampleId) : undefined;
      const source: ModelSource = same && prev
        ? prev.source
        : b.kind === "sample"
          ? { kind: "sample", id: design?.id ?? "sample-trail" }
          : preview
            ? { kind: "sample", id: "sample-trail" }
            : {
                kind: "glb",
                name: `${b.name}.glb`,
                bytes: modelLoader(b.id, m?.madeAt ?? String(b.createdAt)),
                orientation: b.kind === "scan" ? (m?.orientation ?? "auto") : undefined,
              };
      const keepShape = same || (design && prev);
      return {
        id: `b-${b.id}`,
        dbId: b.id,
        active: b.id === activeId,
        name: b.name,
        tagline: b.kind === "scan" ? (preview ? "Preview simulation" : "Scanned") : b.kind === "import" ? "Imported model" : `${design?.name ?? "Sample"} design`,
        materialLabel: design?.materialLabel ?? (b.kind === "scan" ? "From your photos" : "From file"),
        origin: b.kind === "sample" ? "sample" : b.kind === "import" ? "import" : preview ? "preview" : "scan",
        source,
        capacityMl: b.capacityMl,
        currentMl: pendingContents.has(b.id) ? (prev?.currentMl ?? b.currentMl) : b.currentMl,
        drinkType: b.drinkType,
        ice: b.ice,
        heightCm: design?.heightCm ?? null,
        outline: keepShape && prev?.outline.length ? prev.outline : design ? outlineOf(design) : (b.profile?.outline ?? []),
        cavity: keepShape && prev?.cavity.length ? prev.cavity : design ? cavityOf(design) : (b.profile?.cavity ?? []),
        swatch: design?.swatch ?? "var(--surface-3)",
        fileBytes: m?.bytes || prev?.fileBytes,
        scanId: b.scanId ?? undefined,
        model: m,
        sourceKey: key,
        charms: b.charms ?? null,
      };
    });
    const others = s.bottles.filter((b) => b.dbId == null);
    // Your bottles first, so they're the fallback selection too.
    const bottles = [...mine, ...others.filter((b) => b.origin !== "sample"), ...others.filter((b) => b.origin === "sample")];

    let selectedId = s.selectedId;
    const wanted = selectWhenSaved && saved.find(selectWhenSaved);
    if (wanted) {
      selectedId = `b-${wanted.id}`;
      selectWhenSaved = null;
    }
    if (!bottles.some((b) => b.id === selectedId)) selectedId = bottles[0].id;
    return { bottles, selectedId };
  });

  // Photo sets that got a model before bottles were saved become bottles now (once).
  for (const x of sets) {
    if (!x.model || saved.some((b) => b.scanId === x.id) || requestedScanBottles.has(x.id)) continue;
    requestedScanBottles.add(x.id);
    void backendCall((b) => b.createBottle({ name: x.name, scanId: x.id, capacityMl: 750 }));
  }
}

const sentProfiles = new Map<number, string>();
/** Remember a saved model's measured shape, so 2D views (and the dashboard) can draw it. */
export function rememberProfile(b: StudioBottle, outline: Profile, cavity: Profile, orientation?: Quat) {
  if (b.dbId == null || b.origin === "sample" || outline.length < 2) return;
  const round = (p: Profile) => p.map(([r, y]) => [Math.round(r * 1e4) / 1e4, Math.round(y * 1e4) / 1e4] as [number, number]);
  const profile = { outline: round(outline), cavity: round(cavity), orientation: orientation ?? null };
  const key = JSON.stringify(profile);
  if (sentProfiles.get(b.dbId) === key) return;
  sentProfiles.set(b.dbId, key);
  const id = b.dbId;
  void backendCall((be) => be.setBottleProfile(id, profile));
}

/** Show the bottle made from a photo set once it's saved. */
export function selectScanWhenReady(scanId: string) {
  selectWhenSaved = (b) => b.scanId === scanId;
  const b = state.bottles.find((x) => x.scanId === scanId);
  if (b) {
    setStudio({ selectedId: b.id });
    selectWhenSaved = null;
  }
}

// ── contents (independent of daily intake) ──────────────────────────────

const clampMl = (b: StudioBottle, ml: number) => Math.max(0, Math.min(b.capacityMl, Math.round(ml)));
/** Saved bottles whose slider is still moving: wait before writing to the database. */
const pendingContents = new Map<number, number>();

/** Demo bottles only: take a sip without logging a drink. */
export function sip(ml: number) {
  const b = selected();
  if (b.currentMl <= 0) return notify("The bottle is empty. Refill it first.");
  updateBottle(b.id, { currentMl: clampMl(b, b.currentMl - ml) });
}

/** Saved, active bottle: log a real drink, taken from it. */
export async function drink(ml: number) {
  await backendCall((be) => be.logDrink(ml, "water", true));
}

export function refill() {
  const b = selected();
  if (b.dbId != null) return void backendCall((be) => be.refillBottle(b.dbId as number));
  updateBottle(b.id, { currentMl: b.capacityMl });
}

export function setContents(ml: number) {
  const b = selected();
  const currentMl = clampMl(b, ml);
  updateBottle(b.id, { currentMl });
  if (b.dbId == null) return;
  const id = b.dbId;
  window.clearTimeout(pendingContents.get(id));
  pendingContents.set(
    id,
    window.setTimeout(() => {
      pendingContents.delete(id);
      void backendCall((be) => be.updateBottle(id, { currentMl }));
    }, 300),
  );
}

/** Change what the bottle holds. Drinks taken from it are logged as that. */
export function setDrink(patch: { drinkType?: DrinkType; ice?: boolean }) {
  const b = selected();
  if (b.dbId != null) return void backendCall((be) => be.updateBottle(b.dbId as number, patch));
  updateBottle(b.id, patch);
}

export async function changeSettings(patch: Partial<Settings>) {
  const settings = state.snap?.settings;
  if (settings) await backendCall((be) => be.updateSettings({ ...settings, ...patch }));
}

export const setPet = (pet: Settings["pet"]) => changeSettings({ pet });

export function setCapacity(ml: number) {
  const b = selected();
  const capacityMl = Math.max(50, Math.min(5000, Math.round(ml)));
  // Keep the same fill ratio when the capacity changes.
  const ratio = b.capacityMl > 0 ? b.currentMl / b.capacityMl : 0;
  const currentMl = Math.round(capacityMl * ratio);
  if (b.dbId != null) return void backendCall((be) => be.updateBottle(b.dbId as number, { capacityMl, currentMl }));
  updateBottle(b.id, { capacityMl, currentMl });
}

// ── saving, naming, removing ────────────────────────────────────────────

/** Select a bottle that was just saved: now if its snapshot is already here, otherwise when it arrives. */
function selectSaved(dbId: number) {
  const b = state.bottles.find((x) => x.dbId === dbId);
  if (b) setStudio({ selectedId: b.id });
  else selectWhenSaved = (x) => x.id === dbId;
}

/** Keep a sample design (with its current demo contents) as one of your bottles. */
export async function keepSample(b: StudioBottle) {
  if (b.source.kind !== "sample") return;
  const sampleId = b.source.id;
  const made = await backendCall((be) => be.createBottle({ name: b.name, sampleId, capacityMl: b.capacityMl, currentMl: b.currentMl }));
  if (made) {
    selectSaved(made.id);
    if (b.drinkType !== "water" || b.ice) await backendCall((be) => be.updateBottle(made.id, { drinkType: b.drinkType, ice: b.ice }));
    await keepCharms(b, made.id);
    notify(`“${made.name}” is now one of your bottles.`);
  }
}

/** Keep an imported preview: the file is copied into Minums' data folder. */
export async function keepImport(b: StudioBottle) {
  if (!b.importBytes) return;
  const bytes = b.importBytes;
  const made = await backendCall((be) => be.importBottle(b.name, bytes));
  if (!made) return;
  selectSaved(made.id);
  // The contents and capacity chosen in the preview carry over.
  await backendCall((be) => be.updateBottle(made.id, { capacityMl: b.capacityMl, currentMl: b.currentMl, drinkType: b.drinkType, ice: b.ice }));
  await keepCharms(b, made.id);
  setStudio((s) => ({ bottles: s.bottles.filter((x) => x.id !== b.id) }));
  notify(`“${made.name}” is now one of your bottles.`);
}

/** Charms and the look put on a bottle before it was kept go with it. */
async function keepCharms(b: StudioBottle, dbId: number) {
  const set = b.charms;
  if (set && (set.placements.length || set.points.length || !isPlainLook(set.look))) {
    await backendCall((be) => be.saveCharmDesign(dbId, null, set));
  }
}

export async function renameBottle(b: StudioBottle, name: string) {
  if (b.dbId == null) return updateBottle(b.id, { name: name.trim().slice(0, 60) || b.name });
  await backendCall((be) => be.updateBottle(b.dbId as number, { name }));
}

/** Clear the "New" badge on charms the user has now seen. */
export async function markCharmsSeen(ids: string[]) {
  if (ids.length) await backendCall((be) => be.markCharmsSeen(ids));
}

export async function setActive(b: StudioBottle, on: boolean) {
  if (b.dbId == null) return;
  await backendCall((be) => be.setActiveBottle(on ? (b.dbId as number) : null));
}

export async function deleteSaved(b: StudioBottle) {
  if (b.dbId == null) return;
  const ok = await backendCall(async (be) => {
    await be.deleteBottle(b.dbId as number);
    return true;
  });
  if (!ok || !b.scanId) return;
  // The shell removed the photo set too; the browser preview keeps its own.
  const st = await getScanStorage();
  await st.discard(b.scanId).catch(() => {});
  await loadSets();
}

export function addImported(name: string, bytes: ArrayBuffer) {
  const id = `import-${Date.now()}`;
  const capacityMl = 750;
  setStudio((s) => ({
    bottles: [
      ...s.bottles,
      {
        id,
        name: name.replace(/\.glb$/i, "").slice(0, 40) || "Imported model",
        tagline: "Preview, not kept",
        materialLabel: "From file",
        origin: "import",
        source: { kind: "glb", bytes, name },
        capacityMl,
        currentMl: Math.round(capacityMl * 0.6),
        drinkType: "water",
        ice: false,
        heightCm: null,
        outline: [],
        cavity: [],
        swatch: "var(--surface-3)",
        fileBytes: bytes.byteLength,
        importBytes: bytes,
      },
    ],
    selectedId: id,
  }));
}

/** Close an unsaved preview. */
export function removeBottle(id: string) {
  setStudio((s) => {
    const bottles = s.bottles.filter((b) => b.id !== id || b.dbId != null || b.origin !== "import");
    return { bottles, selectedId: s.selectedId === id ? bottles[0].id : s.selectedId };
  });
}

let noticeId = 0;
export function notify(text: string, tone: "info" | "error" = "info") {
  const id = ++noticeId;
  setStudio({ notice: { id, text, tone } });
  window.setTimeout(() => {
    if (state.notice?.id === id) setStudio({ notice: null });
  }, tone === "error" ? 4200 : 2400);
}

// Dev-only hook for automated UI checks.
if (import.meta.env.DEV && typeof window !== "undefined") {
  (window as unknown as { __studio: unknown }).__studio = { getStudio, setStudio };
}
