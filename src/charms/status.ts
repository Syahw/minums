// How to describe a charm you don't have yet: its rule, how far along you
// are, and whether its season is open. The numbers come from the backend
// (`RewardsBoard.charms`); this only words them.

import type { CharmStatus, ChallengeUnit } from "../lib/types";
import type { CharmDef } from "./catalog";

const UNIT: Record<ChallengeUnit, [string, string]> = {
  ml: ["ml", "ml"],
  drinks: ["drink", "drinks"],
  hours: ["hour", "hours"],
  days: ["day", "days"],
  challenges: ["challenge", "challenges"],
  charms: ["charm", "charms"],
};

/** "1 Dec" for a `YYYY-MM-DD` day. */
export function shortDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export interface LockedNote {
  /** One short line for a card. */
  line: string;
  /** Shown as a bar when the goal is counted (not yes/no). */
  progress: { value: number; label: string } | null;
  /** Everything, as a sentence (tooltips, notices, screen readers). */
  full: string;
  ended: boolean;
}

export function lockedNote(def: CharmDef, s?: CharmStatus): LockedNote {
  const rule = def.unlock?.requirement ?? "";
  if (!s) return { line: rule, progress: null, full: rule, ended: false };
  if (s.availability === "ended") {
    const line = `${s.season ?? "Its season"} has ended.`;
    return { line, progress: null, full: `${line} ${def.name} can't be earned any more.`, ended: true };
  }
  if (s.availability === "upcoming") {
    const starts = s.seasonStart ? `Starts ${shortDay(s.seasonStart)}.` : "Coming soon.";
    return { line: `${starts} ${rule}`, progress: null, full: `${rule} ${s.season ?? "Its season"} ${starts.toLowerCase()}`, ended: false };
  }
  if (s.target <= 1) return { line: rule, progress: null, full: rule, ended: false };
  const label = `${s.progress} / ${s.target}`;
  const words = `${s.progress} of ${s.target} ${UNIT[s.unit][s.target === 1 ? 0 : 1]} so far.`;
  return { line: rule, progress: { value: s.progress / s.target, label }, full: `${rule} ${words}`, ended: false };
}
