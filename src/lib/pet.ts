// How the bottle's companion is doing. It follows today's pace and grows with
// the longest streak, so it can be sleepy but never shrinks, suffers or dies.

import type { PetKind, Settings, Snapshot } from "./types";

export type PetMood = "sleepy" | "calm" | "lively" | "happy";

export interface PetState {
  kind: PetKind;
  mood: PetMood;
  /** 0 (baby) … 3 (crowned). */
  stage: number;
}

/** Longest streak (days) that reaches each stage after the first. */
export const PET_STAGES = [3, 7, 30] as const;
export const PET_NAMES: Record<PetKind, string> = { fish: "Fish", axolotl: "Axolotl" };

export const petStage = (longestStreak: number) => PET_STAGES.filter((d) => longestStreak >= d).length;

/** Share of the active hours that has passed, 0…1 (they may cross midnight). */
export function dayElapsed(s: Pick<Settings, "activeStartMin" | "activeEndMin" | "dayStartHour">, now: number): number {
  const DAY = 1440;
  const mod = (v: number) => ((v % DAY) + DAY) % DAY;
  const d = new Date(now);
  // Minutes since the hydration day began.
  const at = mod(d.getHours() * 60 + d.getMinutes() - s.dayStartHour * 60);
  const start = mod(s.activeStartMin - s.dayStartHour * 60);
  const length = mod(s.activeEndMin - s.activeStartMin) || DAY;
  return Math.min(1, Math.max(0, (at - start) / length));
}

export function petMood(snap: Pick<Snapshot, "today" | "settings">, now: number): PetMood {
  const { totalMl, goalMl } = snap.today;
  if (totalMl >= goalMl) return "happy";
  const expected = goalMl * dayElapsed(snap.settings, now);
  // Up to a glass behind is on pace.
  if (totalMl >= expected - 250) return totalMl > 0 ? "lively" : "calm";
  return totalMl < expected * 0.5 ? "sleepy" : "calm";
}

export function petState(snap: Pick<Snapshot, "today" | "settings" | "streak">, now: number): PetState | null {
  const kind = snap.settings.pet;
  if (kind !== "fish" && kind !== "axolotl") return null;
  return { kind, mood: petMood(snap, now), stage: petStage(snap.streak.longest) };
}

/** What it takes to grow, for the picker. */
export function petGrowth(longestStreak: number): string {
  const next = PET_STAGES[petStage(longestStreak)];
  return next ? `Grows at a ${next}-day streak (your best is ${longestStreak}).` : "Fully grown, and wearing its crown.";
}
