// Live camera guidance: turns a stream of small preview measurements into a
// single instruction, and decides when a frame is worth capturing.

import { THRESHOLDS, viewChange, type PhotoMetrics } from "./quality";

export type Cue = "dark" | "bright" | "moving" | "blurry" | "same" | "ready";

export interface Guidance {
  cue: Cue;
  message: string;
  /** Frames in a row that were ready; auto-capture waits for a steady view. */
  steady: number;
}

export const GUIDE = {
  /** Share of the view changing between preview frames above which it's still moving. */
  moving: 0.02,
  /** Share of the view that must differ from the last photo: the bottle has turned. */
  turned: 0.04,
  /** Steady ready frames needed before an automatic capture. */
  steadyFrames: 3,
};

const MESSAGES: Record<Cue, string> = {
  dark: "Too dark. Add soft, even light.",
  bright: "Too bright. Move away from direct light.",
  moving: "Hold still…",
  blurry: "Out of focus. Move the bottle a little further from the camera.",
  same: "Turn the bottle about 30°.",
  ready: "Looks good.",
};

export function guide(cur: PhotoMetrics, prevFrame: PhotoMetrics | null, lastShot: PhotoMetrics | null, prev: Guidance | null): Guidance {
  let cue: Cue;
  if (cur.brightness < THRESHOLDS.dark) cue = "dark";
  else if (cur.brightness > THRESHOLDS.bright || cur.clipped > THRESHOLDS.clipped * 1.5) cue = "bright";
  else if (prevFrame && viewChange(cur.signature, prevFrame.signature) > GUIDE.moving) cue = "moving";
  else if (cur.sharpness < THRESHOLDS.blurry) cue = "blurry";
  else if (lastShot && viewChange(cur.signature, lastShot.signature) < GUIDE.turned) cue = "same";
  else cue = "ready";
  const steady = cue === "ready" ? (prev?.cue === "ready" ? prev.steady + 1 : 1) : 0;
  return { cue, message: MESSAGES[cue], steady };
}

/** Auto-capture fires once per steady view that differs enough from the last photo. */
export const shouldAutoCapture = (g: Guidance) => g.cue === "ready" && g.steady >= GUIDE.steadyFrames;
