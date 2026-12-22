// Challenges: today's three dailies, this week's and this month's, and any
// season that's running. Progress comes from the drinks you logged.

import { charmById, CHARMS } from "../../charms/catalog";
import type { MysteryStatus, RewardsBoard } from "../../lib/types";
import { range } from "../insights/format";
import { Section } from "../insights/parts";
import { SparkleIcon } from "../ui/Icons";
import { ProgressBar } from "../ui/ProgressBar";
import { ChallengeCard, CharmChip, progressText } from "./parts";

export function ChallengesView({ board, owned }: { board: RewardsBoard; owned: string[] }) {
  const done = (list: { completedAt: number | null }[]) => list.filter((c) => c.completedAt != null).length;
  const week = board.weekly[0];
  const month = board.monthly[0];
  return (
    <div className="flex flex-col gap-4">
      {board.seasons.map((s) => (
        <section
          key={s.id}
          className="panel flex flex-col gap-2.5 p-3.5"
          aria-label={s.name}
          style={{ background: "linear-gradient(135deg, color-mix(in srgb, #5B8DEF 16%, var(--surface-2)), var(--surface-2))" }}
        >
          <div className="flex items-start gap-2">
            <span className="mt-0.5" style={{ color: "#7fb0ff" }} aria-hidden>
              <SparkleIcon size={15} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-[14px] font-semibold">{s.name}</h3>
                <span className="text-fg-3 num shrink-0 text-[11px]">
                  {s.daysLeft === 1 ? "Last day" : `${s.daysLeft} days left`}
                </span>
              </div>
              <p className="text-fg-3 text-[11.5px] leading-[15px]">
                {s.blurb} {range(s.start, s.end)}. What you earn stays yours after it ends.
              </p>
            </div>
          </div>
          {s.challenges.map((c) => (
            <ChallengeCard key={c.id} c={c} />
          ))}
        </section>
      ))}

      <Section title="Today" aside={`${done(board.daily)} of ${board.daily.length} done`}>
        {board.daily.map((c) => (
          <ChallengeCard key={c.id} c={c} />
        ))}
        <DailyMilestone dailiesDone={board.dailiesDone} owned={owned} />
      </Section>

      <MysteryCard m={board.mystery} />

      <Section title="This week" aside={week ? `${range(week.start, week.end)} · ${done(board.weekly)} of ${board.weekly.length} done` : undefined}>
        {board.weekly.map((c) => (
          <ChallengeCard key={c.id} c={c} />
        ))}
      </Section>

      <Section title="This month" aside={month ? `${done(board.monthly)} of ${board.monthly.length} done` : undefined}>
        {board.monthly.map((c) => (
          <ChallengeCard key={c.id} c={c} />
        ))}
      </Section>
    </div>
  );
}

/** The weekly surprise. What it is stays secret until it's earned. */
function MysteryCard({ m }: { m: MysteryStatus }) {
  const c = m.challenge;
  const done = c.completedAt != null;
  const all = m.found >= m.total;
  // Everything found: nothing left to be surprised by.
  if (all && !m.charm) return null;
  return (
    <section
      className="panel flex items-center gap-3 p-3.5"
      aria-label="Weekly mystery charm"
      style={{ background: "linear-gradient(135deg, color-mix(in srgb, #A78BFA 18%, var(--surface-2)), var(--surface-2))" }}
    >
      <span
        className="grid h-12 w-12 shrink-0 place-items-center rounded-[14px] text-[22px] font-bold"
        style={{ background: "color-mix(in srgb, #A78BFA 22%, var(--surface-3))", color: "var(--mystery)" }}
        aria-hidden
      >
        {m.charm ? <img src={`/charms/${m.charm}.png`} alt="" className="h-11 w-11 object-contain" /> : "?"}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-[13px] leading-[17px] font-semibold">{m.charm ? `It was ${charmById(m.charm)?.name ?? "a charm"}!` : "Mystery charm"}</h3>
          <span className="text-fg-3 num shrink-0 text-[11px]">
            {m.found} of {m.total} found
          </span>
        </div>
        <p className="text-fg-3 text-[11.5px] leading-[15px]">
          {done ? (all ? "You've found them all." : "A new mystery starts on Monday.") : `${c.description} How much doesn't matter.`}
        </p>
        {done && m.charm ? (
          <div className="mt-1.5 flex">
            <CharmChip id={m.charm} owned label="Try it on" />
          </div>
        ) : (
          <div className="mt-2 flex items-center gap-2.5">
            <ProgressBar value={c.progress / c.target} height={5} done={done} className="flex-1" />
            <span className="num text-fg-2 shrink-0 text-[11px]">{progressText(c)}</span>
          </div>
        )}
      </div>
    </section>
  );
}

/** Charms earned by finishing a number of daily challenges in all. */
function DailyMilestone({ dailiesDone, owned }: { dailiesDone: number; owned: string[] }) {
  const next = CHARMS.filter((c) => c.unlock?.kind === "dailies")
    .map((c) => ({ id: c.id, count: c.unlock?.kind === "dailies" ? c.unlock.count : 0 }))
    .sort((a, b) => a.count - b.count)
    .find((m) => !owned.includes(m.id));
  if (!next) return null;
  return (
    <div className="flex items-center gap-2.5 px-1 pt-0.5">
      <CharmChip id={next.id} owned={false} />
      <ProgressBar value={dailiesDone / next.count} height={4} className="flex-1" />
      <span className="text-fg-3 num shrink-0 text-[11px]" title={`Finish ${next.count} daily challenges to earn ${charmById(next.id)?.name}`}>
        {Math.min(dailiesDone, next.count)} / {next.count} dailies
      </span>
    </div>
  );
}
