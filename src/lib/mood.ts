// How the bottle's water reflects the day: dusk in the evening, snow in
// December, a glow while a long streak lasts. Pure rules; the scene draws them.

import type { Snapshot } from "./types";

export interface BottleMood {
  /** 0 (daylight) … 1 (sunset), in quarters. */
  dusk: number;
  snow: boolean;
  /** 0, or how strongly the water glows. */
  glow: number;
}

export const NO_MOOD: BottleMood = { dusk: 0, snow: false, glow: 0 };
/** The streak that makes the water glow, and the one that makes it shine. */
export const GLOW_STREAK = 7;
export const SHINE_STREAK = 30;

/** Sunset comes on from 17:00, is full from 18:30 to 20:30 and gone by 22:00. */
function duskAt(minutes: number): number {
  const rise = (minutes - 17 * 60) / 90;
  const fall = (22 * 60 - minutes) / 90;
  // In steps, so the bottle isn't redrawn every minute of the evening.
  return Math.ceil(Math.min(1, Math.max(0, Math.min(rise, fall))) * 4) / 4;
}

export function bottleMood(snap: { settings: Pick<Snapshot["settings"], "moods">; streak: Pick<Snapshot["streak"], "current"> }, now: number): BottleMood {
  if (!snap.settings.moods) return NO_MOOD;
  const d = new Date(now);
  const streak = snap.streak.current;
  return {
    dusk: duskAt(d.getHours() * 60 + d.getMinutes()),
    snow: d.getMonth() === 11,
    glow: streak >= SHINE_STREAK ? 1 : streak >= GLOW_STREAK ? 0.6 : 0,
  };
}
