// Reconstruction state for the Studio: which engines can run here, and the
// current job. The job itself runs in the shell (it survives closing this
// window), so on open we ask for its status and then follow its events.

import { useSyncExternalStore } from "react";
import type { Quat } from "../bottle3d/orient";
import { getScan, upsertSet } from "../scanner/session";
import { getScanStorage, type ProviderInfo, type ReconStatus } from "../scanner/storage";
import { notify, selectScanWhenReady } from "./state";

export interface ReconState {
  providers: ProviderInfo[] | null;
  status: ReconStatus | null;
}

let state: ReconState = { providers: null, status: null };
const listeners = new Set<() => void>();
const set = (patch: Partial<ReconState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};

export function useRecon<T>(sel: (s: ReconState) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => sel(state),
  );
}

export const availableProvider = (s: ReconState) => s.providers?.find((p) => p.available) ?? null;

let started = false;
/** Call once when the Studio opens. */
export async function initRecon() {
  if (started) return;
  started = true;
  const st = await getScanStorage();
  await st.onRecon((e) => {
    const was = state.status;
    set({ status: e.status });
    if (e.summary) {
      // Show the new model straight away (the gallery picks it up from the set).
      if (e.status.state === "done") selectScanWhenReady(e.summary.id);
      upsertSet(e.summary);
    }
    const finished = was?.state === "running" && was.scanId === e.status.scanId;
    if (finished && e.status.state === "done") notify(`“${e.summary?.name ?? "Your bottle"}” is ready in 3D.`);
    if (finished && e.status.state === "failed") notify("The 3D model couldn't be made. See the photo set for details.", "error");
  });
  const [providers, status] = await Promise.all([st.providers(), st.reconStatus()]);
  set({ providers, status: state.status ?? status });
}

export async function refreshProviders() {
  set({ providers: await (await getScanStorage()).providers() });
}

export async function startRecon(scanId: string, highSensitivity = false) {
  await (await getScanStorage()).reconstruct(scanId, highSensitivity);
}

export async function cancelRecon() {
  await (await getScanStorage()).cancelReconstruct();
}

/** Store an upright correction (null = automatic) and update the set. */
export async function saveOrientation(scanId: string, q: Quat | null) {
  await (await getScanStorage()).setOrientation(scanId, q);
  const set_ = getScan().sets.find((x) => x.id === scanId);
  if (set_?.model) upsertSet({ ...set_, model: { ...set_.model, orientation: q } });
}

/** Human labels for Object Capture's processing stages. */
export function stageLabel(stage: string | null): string {
  switch (stage) {
    case "preparing":
      return "Preparing photos";
    case "processing":
    case "preProcessing":
      return "Starting";
    case "imageAlignment":
      return "Lining up photos";
    case "pointCloudGeneration":
      return "Finding the shape";
    case "meshGeneration":
      return "Building the surface";
    case "textureMapping":
      return "Painting the texture";
    case "optimization":
      return "Optimising";
    case "finishing":
    case "converting":
      return "Saving the model";
    default:
      return "Working";
  }
}

export function fmtRemaining(secs: number | null): string | null {
  if (secs == null || !isFinite(secs) || secs <= 0) return null;
  if (secs < 60) return "less than a minute left";
  const m = Math.round(secs / 60);
  return `about ${m} minute${m === 1 ? "" : "s"} left`;
}
