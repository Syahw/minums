// The scan session: the photos taken or imported so far, their quality
// verdicts and the guided-capture position. It knows nothing about
// reconstruction; its product is a saved photo set.

import { useSyncExternalStore } from "react";
import type { DecodedPhoto } from "./image";
import { assessSession, RINGS, SHOTS_PER_RING, type RingId, type SessionReport } from "./plan";
import { isUsable, median, photoIssues, sequenceIssues, type Issue, type PhotoMetrics } from "./quality";
import { getScanStorage, type ScanSummary } from "./storage";

export type Step = "prepare" | "capture" | "review" | "saved";
export type PhotoSource = "camera" | "import";

export interface ScanPhoto {
  key: number;
  /** File name in the stored set, once saved. */
  file: string | null;
  status: "saving" | "saved" | "failed";
  ring: RingId;
  source: PhotoSource;
  width: number;
  height: number;
  metrics: PhotoMetrics;
  /** Issues of the photo itself; sequence issues are derived in `issuesOf`. */
  own: Issue[];
  thumbUrl: string;
}

export interface ScanState {
  step: Step;
  /** How photos are being added on the capture step. */
  input: PhotoSource;
  scanId: string | null;
  ring: RingId;
  photos: ScanPhoto[];
  /** Photos being decoded or written. */
  pending: number;
  saved: ScanSummary | null;
  sets: ScanSummary[];
  persistent: boolean;
}

const initial = (prev?: ScanState): ScanState => ({
  step: "prepare",
  input: prev?.input ?? "camera",
  scanId: null,
  ring: "level",
  photos: [],
  pending: 0,
  saved: null,
  sets: prev?.sets ?? [],
  persistent: prev?.persistent ?? true,
});

let state: ScanState = initial();
const listeners = new Set<() => void>();
const set = (patch: Partial<ScanState> | ((s: ScanState) => Partial<ScanState>)) => {
  state = { ...state, ...(typeof patch === "function" ? patch(state) : patch) };
  listeners.forEach((l) => l());
};
export const getScan = () => state;
export function useScan<T>(sel: (s: ScanState) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => sel(state),
  );
}

// ── derived ──────────────────────────────────────────────────────────────

const SAVE_FAILED: Issue = { code: "unsaved", level: "error", message: "This photo couldn't be saved to disk." };

/** All issues for every photo, including near-duplicates of earlier photos. */
const issueCache = new WeakMap<ScanPhoto[], Map<number, Issue[]>>();
export function issuesOf(photos: ScanPhoto[]): Map<number, Issue[]> {
  // Pairwise duplicate checks are O(n²); the photo array is immutable, so cache per array.
  const hit = issueCache.get(photos);
  if (hit) return hit;
  const out = new Map<number, Issue[]>();
  issueCache.set(photos, out);
  // The relative blur check needs a few photos to know what "normal" looks like.
  const med = photos.length >= 5 ? median(photos.map((p) => p.metrics.sharpness)) : 0;
  photos.forEach((p, i) => {
    const earlier = photos.slice(0, i).map((o, j) => ({ label: `photo ${j + 1}`, m: o.metrics }));
    out.set(p.key, [...(p.status === "failed" ? [SAVE_FAILED] : []), ...p.own, ...sequenceIssues(p.metrics, earlier, med, p.own)]);
  });
  return out;
}

export function reportOf(photos: ScanPhoto[], issues = issuesOf(photos)): SessionReport {
  return assessSession(photos.map((p) => ({ ring: p.ring, width: p.width, height: p.height, issues: issues.get(p.key) ?? [] })));
}

export const ringCount = (s: ScanState, ring: RingId) => s.photos.filter((p) => p.ring === ring).length;

// ── actions ─────────────────────────────────────────────────────────────

let creating: Promise<string> | null = null;
async function ensureSession(): Promise<string> {
  if (state.scanId) return state.scanId;
  creating ??= getScanStorage()
    .then((st) => st.create())
    .then((id) => {
      set({ scanId: id });
      return id;
    })
    .finally(() => {
      creating = null;
    });
  return creating;
}

export function setStep(step: Step) {
  set({ step });
}

export function startCapture(input: PhotoSource) {
  set({ step: "capture", input });
}

export function setRing(ring: RingId) {
  set({ ring });
}

let nextKey = 1;

/** Add a decoded photo to the current ring and store it. */
export async function addPhoto(d: DecodedPhoto, source: PhotoSource): Promise<void> {
  const photo: ScanPhoto = {
    key: nextKey++,
    file: null,
    status: "saving",
    ring: state.ring,
    source,
    width: d.width,
    height: d.height,
    metrics: d.metrics,
    own: photoIssues(d.metrics),
    thumbUrl: d.thumbUrl,
  };
  set((s) => ({ photos: [...s.photos, photo], pending: s.pending + 1 }));

  // Guided capture moves on to the next ring once this one is complete.
  if (source === "camera" && ringCount(state, state.ring) >= SHOTS_PER_RING) {
    const next = RINGS.find((r) => ringCount(state, r.id) < SHOTS_PER_RING);
    if (next) set({ ring: next.id });
  }

  const patch = (p: Partial<ScanPhoto>) => set((s) => ({ photos: s.photos.map((x) => (x.key === photo.key ? { ...x, ...p } : x)) }));
  try {
    const id = await ensureSession();
    const file = await (await getScanStorage()).addPhoto(id, d.bytes);
    // Removed while it was being written: delete the orphan.
    if (!state.photos.some((x) => x.key === photo.key)) {
      await (await getScanStorage()).removePhoto(id, file).catch(() => {});
      return;
    }
    patch({ file, status: "saved" });
  } catch (e) {
    console.error("[minums] couldn't store photo", e);
    patch({ status: "failed" });
  } finally {
    set((s) => ({ pending: s.pending - 1 }));
  }
}

export interface ImportResult {
  added: number;
  failed: { name: string; message: string }[];
}

/** Decode, check and store photo files one at a time, into the current ring. */
export async function importFiles(files: File[]): Promise<ImportResult> {
  const { readPhoto, ImageError } = await import("./image");
  const result: ImportResult = { added: 0, failed: [] };
  // Photo order matters for the overlap check; file names usually follow capture order.
  const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  set((s) => ({ pending: s.pending + sorted.length }));
  for (const f of sorted) {
    try {
      const d = await readPhoto(f);
      void addPhoto(d, "import");
      result.added++;
    } catch (e) {
      result.failed.push({ name: f.name, message: e instanceof ImageError ? e.message : "The photo couldn't be read." });
    } finally {
      set((s) => ({ pending: s.pending - 1 }));
    }
  }
  return result;
}

export async function removePhoto(key: number) {
  const p = state.photos.find((x) => x.key === key);
  if (!p) return;
  set((s) => ({ photos: s.photos.filter((x) => x.key !== key) }));
  URL.revokeObjectURL(p.thumbUrl);
  if (p.file && state.scanId) {
    await (await getScanStorage()).removePhoto(state.scanId, p.file).catch((e) => console.error("[minums] couldn't delete photo", e));
  }
}

/** Delete a photo and go back to the camera on its ring. */
export async function retake(key: number) {
  const p = state.photos.find((x) => x.key === key);
  if (!p) return;
  await removePhoto(key);
  set({ ring: p.ring, step: "capture" });
}

export async function finishSession(name: string): Promise<ScanSummary> {
  const id = state.scanId;
  if (!id) throw new Error("There are no photos to save.");
  const issues = issuesOf(state.photos);
  const photos = state.photos
    .filter((p) => p.file && p.status === "saved")
    .map((p) => {
      const list = issues.get(p.key) ?? [];
      return {
        file: p.file as string,
        ring: p.ring,
        source: p.source,
        width: p.width,
        height: p.height,
        usable: isUsable(list),
        issues: list.map((i) => i.code),
      };
    });
  const summary = await (await getScanStorage()).finish(id, { name: name.trim() || "My bottle", photos });
  releaseThumbs();
  set((s) => ({ ...initial(s), step: "saved", saved: summary, sets: [summary, ...s.sets.filter((x) => x.id !== summary.id)] }));
  return summary;
}

function releaseThumbs() {
  for (const p of state.photos) URL.revokeObjectURL(p.thumbUrl);
}

/** Throw the current session away, photos and all. */
export async function discardSession() {
  const id = state.scanId;
  releaseThumbs();
  set(initial(state));
  if (id) await (await getScanStorage()).discard(id).catch((e) => console.error("[minums] couldn't discard scan", e));
}

/** Start over after a saved set. */
export function newSession() {
  set(initial(state));
}

export async function loadSets() {
  const st = await getScanStorage();
  set({ persistent: st.persistent, sets: await st.list() });
}

/** Replace one set's summary (e.g. after its model was made or re-oriented). */
export function upsertSet(summary: ScanSummary) {
  set((s) => ({
    sets: s.sets.some((x) => x.id === summary.id) ? s.sets.map((x) => (x.id === summary.id ? summary : x)) : [summary, ...s.sets],
  }));
}

export async function deleteSet(id: string) {
  await (await getScanStorage()).discard(id);
  set((s) => ({ sets: s.sets.filter((x) => x.id !== id), saved: s.saved?.id === id ? null : s.saved }));
}

// Dev-only hook for automated UI checks.
if (import.meta.env.DEV && typeof window !== "undefined") {
  (window as unknown as { __scan: unknown }).__scan = { getScan, importFiles, issuesOf, reportOf };
}
