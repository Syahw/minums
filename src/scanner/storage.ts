// The bridge to the shell for photo sets and their reconstruction. In the
// app, the Rust shell writes sets to `<app data>/scans/<id>/` (photos in
// `images/`, metadata in `scan.json`, the model in `model.glb`) and runs the
// reconstruction engine. In the browser preview, sets live in memory and
// reconstruction is a labelled simulation (no model is made).

import type { Quat } from "../bottle3d/orient";
import { isTauri } from "../lib/backend";
import type { RingId } from "./plan";

export interface ManifestPhoto {
  file: string;
  ring: RingId;
  source: "camera" | "import";
  width: number;
  height: number;
  usable: boolean;
  issues: string[];
}

export interface ScanManifest {
  name: string;
  photos: ManifestPhoto[];
}

export interface ScanSummary {
  id: string;
  name: string;
  savedAt: string;
  photoCount: number;
  usableCount: number;
  bytes: number;
  /** Every photo came from the guided camera, in order. */
  sequential: boolean;
  model: ModelInfo | null;
}

export interface ModelInfo {
  provider: string;
  providerName: string;
  madeAt: string;
  triangles: number;
  vertices: number;
  textureSize: number;
  bytes: number;
  seconds: number;
  photosUsed: number;
  /** Upright correction; null means automatic. */
  orientation: Quat | null;
}

/** The browser preview's stand-in engine. Its "models" are a sample shape, never a scan. */
export const PREVIEW_PROVIDER = "preview-simulation";

export interface ProviderInfo {
  id: string;
  name: string;
  available: boolean;
  reason: string | null;
  memoryBytes: number | null;
  freeBytes: number | null;
  os: string | null;
}

export interface ReconStatus {
  scanId: string;
  provider: string;
  state: "running" | "done" | "failed" | "cancelled";
  fraction: number;
  remainingSecs: number | null;
  stage: string | null;
  message: string | null;
  code: string | null;
  skipped: number;
}

export interface ReconEvent {
  status: ReconStatus;
  /** The set with its new model, after success. */
  summary: ScanSummary | null;
}

export interface ScanStorage {
  /** True when photo sets are written to disk. */
  readonly persistent: boolean;
  /** Start a new photo set. Any unfinished set left behind by a crash is removed. */
  create(): Promise<string>;
  /** Store one photo; returns its file name inside the set. */
  addPhoto(scanId: string, bytes: Uint8Array): Promise<string>;
  removePhoto(scanId: string, file: string): Promise<void>;
  /** Write the manifest, which marks the set as complete. */
  finish(scanId: string, manifest: ScanManifest): Promise<ScanSummary>;
  discard(scanId: string): Promise<void>;
  list(): Promise<ScanSummary[]>;

  /** Reconstruction engines and whether they can run here. */
  providers(): Promise<ProviderInfo[]>;
  /** Start making a model; progress arrives through `onRecon`. */
  reconstruct(scanId: string, highSensitivity: boolean): Promise<void>;
  cancelReconstruct(): Promise<void>;
  reconStatus(): Promise<ReconStatus | null>;
  onRecon(cb: (e: ReconEvent) => void): Promise<() => void>;
  loadModel(scanId: string): Promise<ArrayBuffer>;
  setOrientation(scanId: string, q: Quat | null): Promise<void>;
}

async function tauriStorage(): Promise<ScanStorage> {
  const { invoke } = await import("@tauri-apps/api/core");
  return {
    persistent: true,
    create: () => invoke("scan_create"),
    // Raw IPC body: the bytes aren't JSON-encoded on the way to Rust.
    addPhoto: (scanId, bytes) => invoke("scan_add_photo", bytes, { headers: { "x-scan-id": scanId } }),
    removePhoto: (scanId, file) => invoke("scan_remove_photo", { scanId, file }),
    finish: (scanId, manifest) => invoke("scan_finish", { scanId, manifest }),
    discard: (scanId) => invoke("scan_discard", { scanId }),
    list: () => invoke("scan_list"),
    providers: () => invoke("recon_providers"),
    reconstruct: (scanId, highSensitivity) => invoke("recon_start", { scanId, highSensitivity }),
    cancelReconstruct: () => invoke("recon_cancel"),
    reconStatus: () => invoke("recon_status"),
    async onRecon(cb) {
      const { listen } = await import("@tauri-apps/api/event");
      return listen<ReconEvent>("minums://recon", (e) => cb(e.payload));
    },
    // Raw IPC response: the GLB arrives as bytes, not JSON.
    loadModel: (scanId) => invoke<ArrayBuffer>("scan_model", { scanId }),
    setOrientation: (scanId, orientation) => invoke("scan_set_orientation", { scanId, orientation }),
  };
}

function memoryStorage(): ScanStorage {
  let recon: ReconStatus | null = null;
  let timer = 0;
  const listeners = new Set<(e: ReconEvent) => void>();
  const emit = (e: ReconEvent) => listeners.forEach((l) => l(e));
  const sets = new Map<string, { files: Map<string, number>; next: number; summary?: ScanSummary }>();
  let n = 0;
  const get = (id: string) => {
    const s = sets.get(id);
    if (!s) throw new Error("That photo set no longer exists.");
    return s;
  };
  return {
    persistent: false,
    async create() {
      for (const [id, s] of sets) if (!s.summary) sets.delete(id);
      const id = `preview-${++n}`;
      sets.set(id, { files: new Map(), next: 1 });
      return id;
    },
    async addPhoto(id, bytes) {
      const s = get(id);
      const file = `${String(s.next++).padStart(4, "0")}.jpg`;
      s.files.set(file, bytes.byteLength); // sizes only: the preview keeps no copies
      return file;
    },
    async removePhoto(id, file) {
      get(id).files.delete(file);
    },
    async finish(id, m) {
      const s = get(id);
      let bytes = 0;
      for (const p of m.photos) bytes += s.files.get(p.file) ?? 0;
      s.summary = {
        id,
        name: m.name,
        savedAt: new Date().toISOString(),
        photoCount: m.photos.length,
        usableCount: m.photos.filter((p) => p.usable).length,
        bytes,
        sequential: m.photos.every((p) => p.source === "camera"),
        model: null,
      };
      return s.summary;
    },
    async discard(id) {
      sets.delete(id);
    },
    async list() {
      return [...sets.values()].flatMap((s) => (s.summary ? [s.summary] : [])).reverse();
    },

    // Reconstruction is simulated in the browser preview: progress only, and
    // the result is flagged as the preview engine so the UI shows a sample.
    async providers() {
      return [
        {
          id: PREVIEW_PROVIDER,
          name: "Preview simulation",
          available: true,
          reason: null,
          memoryBytes: null,
          freeBytes: null,
          os: null,
        },
      ];
    },
    async reconstruct(scanId, highSensitivity) {
      if (recon?.state === "running") throw new Error("A model is already being made.");
      const s = get(scanId);
      if (!s.summary) throw new Error("This photo set isn't finished yet.");
      const status: ReconStatus = {
        scanId,
        provider: PREVIEW_PROVIDER,
        state: "running",
        fraction: 0,
        remainingSecs: 6,
        stage: "preparing",
        message: null,
        code: null,
        skipped: 0,
      };
      recon = status;
      const stages = ["imageAlignment", "pointCloudGeneration", "meshGeneration", "textureMapping", "optimization"];
      const started = performance.now();
      const tick = () => {
        if (recon !== status || status.state !== "running") return;
        const f = Math.min(1, (performance.now() - started) / (highSensitivity ? 9000 : 6000));
        status.fraction = f;
        status.remainingSecs = Math.max(0, (1 - f) * 6);
        status.stage = stages[Math.min(stages.length - 1, Math.floor(f * stages.length))];
        if (f < 1) {
          emit({ status: { ...status }, summary: null });
          timer = window.setTimeout(tick, 200);
          return;
        }
        status.state = "done";
        s.summary = {
          ...(s.summary as ScanSummary),
          model: {
            provider: PREVIEW_PROVIDER,
            providerName: "Preview simulation",
            madeAt: new Date().toISOString(),
            triangles: 0,
            vertices: 0,
            textureSize: 0,
            bytes: 0,
            seconds: 6,
            photosUsed: s.summary?.usableCount ?? 0,
            orientation: null,
          },
        };
        emit({ status: { ...status }, summary: s.summary });
      };
      emit({ status: { ...status }, summary: null });
      timer = window.setTimeout(tick, 200);
    },
    async cancelReconstruct() {
      if (recon?.state !== "running") return;
      window.clearTimeout(timer);
      recon.state = "cancelled";
      recon.message = "Reconstruction was cancelled.";
      recon.code = "cancelled";
      emit({ status: { ...recon }, summary: null });
    },
    async reconStatus() {
      return recon ? { ...recon } : null;
    },
    async onRecon(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    async loadModel() {
      throw new Error("The browser preview doesn't make real models.");
    },
    async setOrientation(id, q) {
      const m = get(id).summary?.model;
      if (m) m.orientation = q;
    },
  };
}

/** Open the system's camera privacy settings. Resolves false when that isn't possible. */
export async function openCameraSettings(): Promise<boolean> {
  if (!isTauri) return false;
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke("open_camera_settings").then(
    () => true,
    () => false,
  );
}

let storage: Promise<ScanStorage> | null = null;
export function getScanStorage(): Promise<ScanStorage> {
  storage ??= isTauri ? tauriStorage() : Promise.resolve(memoryStorage());
  return storage;
}
