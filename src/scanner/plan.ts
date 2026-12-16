// The guided capture plan and the session-level readiness checks.
// Apple's Object Capture guidance: 20–200 photos with heavy overlap, taken
// in rings around the object at several heights, plus the object flipped so
// the base is seen. We aim for 3 rings × 12 shots (one every 30°).

import { isUsable, type Issue } from "./quality";

/** Photos with a shorter long edge than this (720p webcams) capture noticeably less detail. */
export const LOW_RES_EDGE = 1900;

export type RingId = "level" | "high" | "flipped";

export interface Ring {
  id: RingId;
  label: string;
  short: string;
  /** How to get this angle with a fixed laptop webcam or a handheld phone. */
  howTo: string;
  /** Camera elevation for the diagram, in degrees above the bottle's middle. */
  elevation: number;
}

export const SHOTS_PER_RING = 12;
export const MIN_USABLE = 20;
export const RECOMMENDED = 30;
export const MAX_PHOTOS = 200;

export const RINGS: Ring[] = [
  {
    id: "level",
    label: "Eye level",
    short: "Level",
    howTo: "Raise the bottle so its middle is at camera height. Turn it about 30° between photos.",
    elevation: 0,
  },
  {
    id: "high",
    label: "From above",
    short: "Above",
    howTo: "Lower the bottle, or tilt the camera down, so you can see the top of the lid. Turn it 30° each time.",
    elevation: 35,
  },
  {
    id: "flipped",
    label: "Flipped",
    short: "Flipped",
    howTo: "Lay the bottle on its side, base towards the camera at an angle. Roll it 30° each time so the base is covered.",
    elevation: -20,
  },
];

export const ringById = (id: RingId) => RINGS.find((r) => r.id === id) ?? RINGS[0];

export interface PlanPhoto {
  ring: RingId;
  width: number;
  height: number;
  issues: Issue[];
}

export interface Check {
  id: string;
  level: "ok" | "warn" | "error";
  message: string;
}

export interface SessionReport {
  usable: number;
  total: number;
  /** True when nothing blocks saving the photo set for reconstruction. */
  ready: boolean;
  checks: Check[];
  perRing: Record<RingId, number>;
}

export function assessSession(photos: PlanPhoto[]): SessionReport {
  const usablePhotos = photos.filter((p) => isUsable(p.issues));
  const usable = usablePhotos.length;
  const perRing = { level: 0, high: 0, flipped: 0 } as Record<RingId, number>;
  for (const p of usablePhotos) perRing[p.ring]++;
  const checks: Check[] = [];

  if (usable < MIN_USABLE) {
    checks.push({ id: "count", level: "error", message: `${usable} usable photo${usable === 1 ? "" : "s"}. At least ${MIN_USABLE} are needed.` });
  } else if (usable < RECOMMENDED) {
    checks.push({ id: "count", level: "warn", message: `${usable} usable photos. ${RECOMMENDED} or more give a cleaner model.` });
  } else {
    checks.push({ id: "count", level: "ok", message: `${usable} usable photos.` });
  }
  if (photos.length > MAX_PHOTOS) {
    checks.push({ id: "max", level: "error", message: `${photos.length} photos. Keep it to ${MAX_PHOTOS} or fewer.` });
  }

  const thin = RINGS.filter((r) => perRing[r.id] < SHOTS_PER_RING / 2);
  if (usable > 0 && thin.length === RINGS.length - 1) {
    checks.push({ id: "rings", level: "warn", message: "Almost all photos come from one angle. Add a ring from above and one with the bottle flipped." });
  } else if (usable > 0 && thin.length > 0) {
    checks.push({ id: "rings", level: "warn", message: `Few photos ${thin.map((r) => r.label.toLowerCase()).join(" and ")}. That side of the bottle may come out rough.` });
  } else if (usable > 0) {
    checks.push({ id: "rings", level: "ok", message: "All three angles are covered." });
  }

  // Reconstruction expects one camera: mixed sizes usually mean mixed sources.
  const sizes = new Set(usablePhotos.map((p) => `${Math.max(p.width, p.height)}x${Math.min(p.width, p.height)}`));
  if (sizes.size > 1) {
    checks.push({ id: "consistent", level: "warn", message: "Photos have different sizes, so they may come from different cameras. One camera gives the best result." });
  }
  const longEdges = usablePhotos.map((p) => Math.max(p.width, p.height)).sort((a, b) => a - b);
  const median = longEdges[Math.floor(longEdges.length / 2)] ?? 0;
  if (median > 0 && median < LOW_RES_EDGE) {
    checks.push({ id: "resolution", level: "warn", message: `Photos are ${median} px wide. A phone or a 1080p+ camera will capture more detail.` });
  }

  const warned = photos.filter((p) => isUsable(p.issues) && p.issues.length > 0).length;
  if (warned > 0) {
    checks.push({ id: "warnings", level: "warn", message: `${warned} photo${warned === 1 ? " has" : "s have"} minor issues but will still be used.` });
  }
  const excluded = photos.length - usable;
  if (excluded > 0) {
    checks.push({ id: "excluded", level: "warn", message: `${excluded} photo${excluded === 1 ? " is" : "s are"} unusable and will be left out.` });
  }

  return { usable, total: photos.length, ready: usable >= MIN_USABLE && photos.length <= MAX_PHOTOS, checks, perRing };
}
