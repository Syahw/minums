import { useMemo, useRef } from "react";
import { petState, type PetState } from "../lib/pet";
import type { Snapshot } from "../lib/types";
import { useNow } from "./useNow";

/** Something to celebrate; `n` makes repeats distinct. */
export interface Cheer {
  n: number;
  times: number;
}

/** The bottle's companion right now (its mood follows the day), stable while nothing about it changes. */
export function usePet(snap: Snapshot | null): PetState | null {
  const now = useNow(60_000);
  const p = snap ? petState(snap, now) : null;
  const kind = p?.kind;
  const mood = p?.mood;
  const stage = p?.stage;
  return useMemo(() => (kind && mood && stage !== undefined ? { kind, mood, stage } : null), [kind, mood, stage]);
}

/** A new cheer whenever today's total goes up, and a bigger one when that reaches the goal. */
export function useCheer(snap: Snapshot | null): Cheer | null {
  const cheer = useRef<Cheer | null>(null);
  const seen = useRef<{ day: string; total: number } | null>(null);
  if (snap) {
    const { day, totalMl, goalMl } = snap.today;
    const was = seen.current;
    if (was && was.day === day && totalMl > was.total) {
      cheer.current = { n: (cheer.current?.n ?? 0) + 1, times: was.total < goalMl && totalMl >= goalMl ? 3 : 1 };
    }
    if (was?.day !== day || was.total !== totalMl) seen.current = { day, total: totalMl };
  }
  return cheer.current;
}
