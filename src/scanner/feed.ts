// Spotting a camera that runs but sends only black frames. Continuity Camera
// does this when the iPhone is unlocked, lying flat, covered or paused; a
// webcam does it with its privacy shutter closed. A dark room is never this
// dark: real sensors always leave some noise above pure black.

import type { PhotoMetrics } from "./quality";

/** Mean luma below this, with nearly every pixel crushed, is a blank frame. */
const MAX_BRIGHTNESS = 0.012;
const MIN_CRUSHED = 0.985;
/** How long the feed must stay blank before we say so. */
export const BLANK_AFTER_MS = 2500;

export function isBlankFrame(m: Pick<PhotoMetrics, "brightness" | "crushed">): boolean {
  return m.brightness < MAX_BRIGHTNESS && m.crushed > MIN_CRUSHED;
}

/** Feed it every sampled frame; `blank` turns on after a steady run of blank frames. */
export class BlankFeedWatch {
  private since: number | null = null;
  blank = false;

  /** Returns true when `blank` changed. */
  update(m: Pick<PhotoMetrics, "brightness" | "crushed">, now: number): boolean {
    const was = this.blank;
    if (isBlankFrame(m)) {
      this.since ??= now;
      this.blank = now - this.since >= BLANK_AFTER_MS;
    } else {
      this.since = null;
      this.blank = false;
    }
    return this.blank !== was;
  }
}
