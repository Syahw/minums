import { useMemo } from "react";
import { bottleMood, NO_MOOD, type BottleMood } from "../lib/mood";
import type { Snapshot } from "../lib/types";
import { useNow } from "./useNow";

/** The bottle's mood right now, stable while nothing about it changes. */
export function useMood(snap: Snapshot | null): BottleMood {
  const now = useNow(60_000);
  const { dusk, snow, glow } = snap ? bottleMood(snap, now) : NO_MOOD;
  return useMemo(() => ({ dusk, snow, glow }), [dusk, snow, glow]);
}
