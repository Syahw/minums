// Small pieces shared by the Awards views: a challenge card and a charm chip.

import { charmById } from "../../charms/catalog";
import { fmtMl } from "../../lib/format";
import type { Challenge } from "../../lib/types";
import { CheckIcon } from "../ui/Icons";
import { ProgressBar } from "../ui/ProgressBar";

const UNIT: Record<Challenge["unit"], [string, string]> = {
  ml: ["ml", "ml"],
  drinks: ["drink", "drinks"],
  hours: ["hour", "hours"],
  days: ["day", "days"],
  challenges: ["challenge", "challenges"],
};

/** "1,200 / 2,000 ml", "3 / 5 days", or "Done" for a yes/no challenge. */
export function progressText(c: Challenge): string {
  if (c.target === 1 && c.unit === "drinks") return c.progress >= 1 ? "Done" : "Not yet";
  const n = c.unit === "ml" ? `${fmtMl(c.progress)} / ${fmtMl(c.target)}` : `${c.progress} / ${c.target}`;
  return `${n} ${UNIT[c.unit][c.target === 1 ? 0 : 1]}`;
}

export function ChallengeCard({ c }: { c: Challenge }) {
  const done = c.completedAt != null;
  return (
    <div
      className="panel flex flex-col gap-2 px-3.5 py-3"
      style={done ? { boxShadow: "inset 0 0 0 1px color-mix(in srgb, var(--aqua) 45%, transparent)" } : undefined}
      aria-label={`${c.title}: ${c.description} ${done ? "Finished." : progressText(c)}`}
    >
      <div className="flex items-start gap-2.5">
        <span
          className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full"
          style={done ? { background: "var(--aqua)", color: "var(--on-accent)" } : { boxShadow: "inset 0 0 0 1.5px var(--line-strong, var(--line))" }}
          aria-hidden
        >
          {done && <CheckIcon size={12} strokeWidth={3} />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[13px] leading-[17px] font-semibold">{c.title}</div>
          <div className="text-fg-3 text-[11.5px] leading-[15px]">{c.description}</div>
        </div>
        {c.reward && <CharmChip id={c.reward} owned={c.rewardOwned} />}
      </div>
      <div className="flex items-center gap-2.5 pl-[30px]">
        <ProgressBar value={c.target ? c.progress / c.target : 0} height={5} done={done} className="flex-1" />
        <span className="num text-fg-2 shrink-0 text-[11px]">{done ? "Finished" : progressText(c)}</span>
      </div>
    </div>
  );
}

/** A charm as a little keyring tag: its picture and name, greyed until it's yours. */
export function CharmChip({ id, owned, label }: { id: string; owned: boolean; label?: string }) {
  const def = charmById(id);
  if (!def) return null;
  return (
    <span
      className="flex shrink-0 items-center gap-1 rounded-full py-0.5 pr-2 pl-0.5 text-[10.5px] font-medium"
      style={{ background: "var(--surface-3)", color: owned ? "var(--text)" : "var(--text-3)" }}
      title={owned ? `${def.name} is yours` : `Earns the ${def.name} charm`}
    >
      <img src={`/charms/${def.id}.png`} alt="" className="h-5 w-5 object-contain" style={owned ? undefined : { filter: "grayscale(1)", opacity: 0.55 }} />
      {label ?? def.name}
      {owned && <CheckIcon size={10} strokeWidth={3} style={{ color: "var(--aqua)" }} />}
    </span>
  );
}
