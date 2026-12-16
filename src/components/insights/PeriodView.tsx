import { useState } from "react";
import { fmtMl, fmtVolume } from "../../lib/format";
import type { DayPoint } from "../../lib/types";
import { ChevronRight } from "../ui/Icons";
import { BarChart, HourChart, type Bar } from "./charts";
import { dayLabel, dayNum, monthYear, percent, range, weekday } from "./format";
import { Empty, Failed, Headline, InsightList, Loading, PeriodNav, Section, Stats } from "./parts";
import { useInsight } from "./useInsight";

/** A week or a month: intake per day against the goal, and when you drink. */
export function PeriodView({
  period,
  anchor,
  onAnchor,
  onOpenDay,
}: {
  period: "week" | "month";
  anchor: string | null;
  onAnchor: (a: string | null) => void;
  onOpenDay: (day: string) => void;
}) {
  const r = useInsight((b) => b.insightsPeriod(period, anchor ?? undefined), [period, anchor]);
  const [sel, setSel] = useState<string | null>(null);
  if (r.state === "loading") return <Loading />;
  if (r.state === "error") return <Failed />;
  const p = r.data;
  if (p.empty) return <Empty title="Nothing to look back on yet">Log your first drink on the Today tab. Your insights start from there.</Empty>;

  const current = p.today >= p.start && p.today <= p.end;
  const s = p.summary;
  const word = period === "week" ? "week" : "month";
  const bars: Bar[] = p.days.map((d, i) => ({
    key: d.day,
    value: d.totalMl,
    goal: d.goalMl,
    met: d.met,
    muted: d.state === "future" || d.state === "untracked",
    today: d.state === "today",
    label: period === "week" ? weekday(d.day).slice(0, 2) : i % 7 === 0 || i === p.days.length - 1 ? dayNum(d.day) : "",
  }));
  const selected = p.days.find((d) => d.day === sel) ?? null;

  return (
    <div className="flex flex-col gap-4">
      <PeriodNav
        title={current ? `This ${word}` : period === "week" ? range(p.start, p.end) : monthYear(p.start)}
        sub={current ? (period === "week" ? range(p.start, p.end) : monthYear(p.start)) : undefined}
        onPrev={p.prev ? () => (setSel(null), onAnchor(p.prev)) : null}
        onNext={p.next ? () => (setSel(null), onAnchor(p.next)) : null}
        onToday={current ? null : () => (setSel(null), onAnchor(null))}
      />
      <Headline
        value={s.avgMl == null ? "–" : fmtMl(s.avgMl)}
        unit="ml a day"
        caption={s.trackedDays ? `on average, over ${s.trackedDays} ${s.trackedDays === 1 ? "day" : "days"} logged` : `Nothing logged this ${word}`}
      />
      <div className="flex flex-col gap-1.5">
        <BarChart
          bars={bars}
          height={period === "week" ? 120 : 110}
          label={`Water per day, ${range(p.start, p.end)}. Use the arrow keys to read each day.`}
          selected={sel}
          onSelect={setSel}
          tooltip={(b) => <DayTip d={p.days.find((d) => d.day === b.key)!} />}
        />
        {selected && selected.state !== "future" && selected.state !== "untracked" && (
          <button className="ghost h-7! self-start text-[12px]!" onClick={() => onOpenDay(selected.day)}>
            Open {dayLabel(selected.day)} <ChevronRight size={12} />
          </button>
        )}
      </div>
      <Stats
        items={[
          { label: "Goal reached", value: s.countedDays ? `${s.goalDays} of ${s.countedDays}` : "–", hint: percent(s.goalRate) },
          { label: "Days logged", value: percent(s.consistency), hint: `${s.trackedDays} of ${s.countedDays} days` },
          { label: `This ${word}`, value: fmtVolume(s.totalMl), hint: `${s.drinks} drinks` },
          ...(s.best ? [{ label: "Best day", value: weekdayDay(s.best.day), hint: `${fmtMl(s.best.totalMl)} ml` }] : []),
          ...(s.lowest ? [{ label: "Lightest day", value: weekdayDay(s.lowest.day), hint: `${fmtMl(s.lowest.totalMl)} ml` }] : []),
        ]}
      />
      <InsightList items={p.insights} />
      {s.drinks > 0 && (
        <Section title="When you drink" aside={`${word} by hour`}>
          <HourChart hours={p.hours} label={`Water by hour of the day, ${range(p.start, p.end)}`} />
        </Section>
      )}
    </div>
  );
}

const weekdayDay = (k: string) => `${weekday(k)} ${dayNum(k)}`;

function DayTip({ d }: { d: DayPoint }) {
  return (
    <>
      <div className="text-fg-2">{dayLabel(d.day)}</div>
      {d.state === "future" ? (
        <div className="text-fg-3">Still to come</div>
      ) : d.state === "untracked" ? (
        <div className="text-fg-3">Before you started</div>
      ) : (
        <>
          <div className="num font-semibold">
            {fmtMl(d.totalMl)} <span className="text-fg-3 font-normal">/ {fmtMl(d.goalMl)} ml</span>
          </div>
          <div className="num" style={{ color: d.met ? "var(--mint)" : "var(--text-3)" }}>
            {d.met ? "Goal reached" : `${d.drinks} ${d.drinks === 1 ? "drink" : "drinks"}`}
          </div>
        </>
      )}
    </>
  );
}
