import type { Mode } from "../../lib/store";
import type { IslandHit, IslandLayout } from "../../lib/types";

/** Visible island size per mode (logical px) and its corner radius. */
export const SHELL: Record<Mode, { w: number; h: number; r: number }> = {
  compact: { w: 260, h: 38, r: 19 },
  quick: { w: 372, h: 148, r: 30 },
  reminder: { w: 384, h: 192, r: 34 },
  logged: { w: 320, h: 84, r: 30 },
  summary: { w: 364, h: 212, r: 34 },
  dashboard: { w: 400, h: 612, r: 28 },
};

/** Transparent margin around the shell so its shadow isn't clipped by the window. */
export const PAD = { x: 16, top: 4, bottom: 22 };

/**
 * A mode's box: the island plus room for its shadow. The compact box must match
 * `COMPACT_SIZE` in window.rs, and the dashboard's (the largest) `WINDOW_SIZE`.
 */
export const windowSize = (mode: Mode) => ({
  w: SHELL[mode].w + PAD.x * 2,
  h: SHELL[mode].h + PAD.top + PAD.bottom,
});

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, Math.max(lo, hi)));

/** Where a mode's island goes inside the window: on its anchor, kept inside the window. */
export function shellRect(mode: Mode, l: IslandLayout): IslandHit {
  const { w, h } = SHELL[mode];
  const x = clamp(l.ax - w / 2, PAD.x, l.width - PAD.x - w);
  const ideal = l.growUp ? l.ay + windowSize("compact").h - PAD.bottom - h : l.ay + PAD.top;
  const y = clamp(ideal, PAD.top, l.height - PAD.bottom - h);
  return { x, y, w, h };
}

export const union = (a: IslandHit, b: IslandHit): IslandHit => {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};

/** The springy morph that gives the island its personality. */
export const ISLAND_SPRING = { type: "spring", stiffness: 420, damping: 34, mass: 0.9 } as const;

/**
 * Shrinking: fast at first and no overshoot, so the big shell doesn't linger
 * as an empty box behind the smaller content.
 */
export const ISLAND_SHRINK = { type: "tween", duration: 0.28, ease: [0.2, 0.9, 0.1, 1] } as const;
