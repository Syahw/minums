import type { Mode } from "../../lib/store";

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

/** Native window size for a mode. Compact must match `COMPACT_SIZE` in window.rs. */
export const windowSize = (mode: Mode) => ({
  w: SHELL[mode].w + PAD.x * 2,
  h: SHELL[mode].h + PAD.top + PAD.bottom,
});

/** The springy morph that gives the island its personality. */
export const ISLAND_SPRING = { type: "spring", stiffness: 420, damping: 34, mass: 0.9 } as const;
