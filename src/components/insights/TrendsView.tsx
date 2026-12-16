import { useState } from "react";
import { fmtMl } from "../../lib/format";
import { useStore } from "../../lib/store";
import type { InsightBucket } from "../../lib/types";
import { Ring } from "../island/SummaryView";
import { Segmented } from "../ui/Controls";
import { BarChart, type Bar } from "./charts";
import { TRENDS_MIN_DAYS } from "./constants";
import { dayMonth, monthRange, monthShort, monthYear, percent, range } from "./format";
import { Empty, Failed, Headline, InsightList, Loading, PeriodNav, Section, Stats } from "./parts";
import { useInsight } from "./useInsight";

type Span = "quarter" | "half" | "year";
const SPANS: { value: Span; label: string }[] = [
  { value: "quarter", label: "3 months" },
  { value: "half", label: "6 months" },
  { value: "year", label: "Year" },
];

/** Three, six or twelve months: average intake and how regularly you log. */
export function TrendsView() {
  const [span, setSpan] = useState<Span>("quarter");
  const [anchor, setAnchor] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const goal = useStore((s) => s.snapshot?.settings.dailyGoalMl ?? 2000);
  const r = useInsight((b) => b.insightsPeriod(span, anchor ?? undefined), [span, anchor]);

  const head = (
    <Segmented
      size="sm"
      label="Time span"
      value={span}
      options={SPANS}
      onChange={(v) => {
        setSpan(v);
        setAnchor(null);
        setSel(null);
      }}
    />
  );
  if (r.state === "loading") return <div className="flex flex-col gap-4">{head}<Loading /></div>;
  if (r.state === "error") return <Failed />;
  const p = r.data;
  const s = p.summary;
  // Not enough history to call anything a trend (and nothing earlier to page to).
  if (p.empty || (s.trackedDays < TRENDS_MIN_DAYS && !p.prev)) {
    return (
      <div className="flex flex-col gap-4">
        {head}
        <Empty title="Trends need a few weeks of history">
          {p.empty
            ? "Log your drinks for a couple of weeks and your long-term trends will appear here."
            : `You've logged on ${s.trackedDays} ${s.trackedDays === 1 ? "day" : "days"} so far. Trends appear after ${TRENDS_MIN_DAYS}.`}
        </Empty>
      </div>
    );
  }

  const weekly = span !== "year";
  const bars: Bar[] = p.buckets.map((b, i) => ({
    key: b.start,
    value: b.summary.avgMl ?? 0,
    goal,
    met: (b.summary.avgMl ?? 0) >= goal,
    muted: b.summary.countedDays === 0,
    today: p.today >= b.start && p.today <= b.end,
    // Weekly bars: name the month at its first week. Monthly bars: its initial.
    label: weekly ? (i === 0 || p.buckets[i - 1].start.slice(0, 7) !== b.start.slice(0, 7) ? monthShort(b.start) : "") : monthShort(b.start).slice(0, 1),
  }));

  return (
    <div className="flex flex-col gap-4">
      {head}
      <PeriodNav
        title={monthRange(p.start, p.end)}
        onPrev={p.prev ? () => (setSel(null), setAnchor(p.prev)) : null}
        onNext={p.next ? () => (setSel(null), setAnchor(p.next)) : null}
        onToday={p.next ? () => (setSel(null), setAnchor(null)) : null}
      />
      <Headline
        value={s.avgMl == null ? "–" : fmtMl(s.avgMl)}
        unit="ml a day"
        caption={`on average, over ${s.trackedDays} ${s.trackedDays === 1 ? "day" : "days"} logged`}
      />
      <Section title={weekly ? "Average per day, by week" : "Average per day, by month"}>
        <BarChart
          bars={bars}
          height={110}
          label={`Average water per day, ${monthRange(p.start, p.end)}`}
          selected={sel}
          onSelect={setSel}
          tooltip={(b) => <BucketTip b={p.buckets.find((x) => x.start === b.key)!} weekly={weekly} today={p.today} />}
        />
      </Section>
      <Section title="Days logged" aside="how regularly you log">
        <ConsistencyRow buckets={p.buckets} today={p.today} selected={sel} onSelect={setSel} />
      </Section>
      <Stats
        items={[
          { label: "Goal reached", value: percent(s.goalRate), hint: `${s.goalDays} of ${s.countedDays} days` },
          { label: "Days logged", value: percent(s.consistency), hint: `${s.trackedDays} of ${s.countedDays} days` },
          ...(s.best ? [{ label: "Best day", value: dayMonth(s.best.day), hint: `${fmtMl(s.best.totalMl)} ml` }] : []),
        ]}
      />
      <InsightList items={p.insights} />
    </div>
  );
}

/** One ring per bar: the share of days with a drink. */
function ConsistencyRow({
  buckets,
  today,
  selected,
  onSelect,
}: {
  buckets: InsightBucket[];
  today: string;
  selected: string | null;
  onSelect: (k: string | null) => void;
}) {
  const size = buckets.length > 16 ? 9 : buckets.length > 12 ? 13 : 16;
  return (
    <div className="flex justify-around px-0.5" role="list">
      {buckets.map((b) => {
        const c = b.summary.consistency;
        const on = selected === b.start;
        const label = notCounted(b, today);
        return (
          <button
            key={b.start}
            role="listitem"
            className="grid place-items-center rounded-full p-0.5"
            style={{ outline: on ? "1.5px solid var(--aqua)" : undefined }}
            onClick={() => onSelect(on ? null : b.start)}
            title={c == null ? `${range(b.start, b.end)}: ${label?.toLowerCase()}` : `${range(b.start, b.end)}: logged on ${b.summary.trackedDays} of ${b.summary.countedDays} days`}
            aria-label={c == null ? `${range(b.start, b.end)}, ${label?.toLowerCase()}` : `${range(b.start, b.end)}, ${percent(c)} of days logged`}
          >
            {c == null ? (
              // Not counted: a small dot, so it never reads as "0%".
              <span className="grid place-items-center" style={{ width: size, height: size }}>
                <span className="h-1 w-1 rounded-full" style={{ background: "var(--text-3)" }} />
              </span>
            ) : (
              <Ring value={c} size={size} stroke={size < 12 ? 2 : 2.6} done={c >= 0.999} />
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Why a bucket has no numbers, if it has none. */
function notCounted(b: InsightBucket, today: string): string | null {
  if (b.summary.countedDays > 0) return null;
  return b.start > today ? "Still to come" : "Before you started";
}

function BucketTip({ b, weekly, today }: { b: InsightBucket; weekly: boolean; today: string }) {
  const s = b.summary;
  const none = notCounted(b, today);
  return (
    <>
      <div className="text-fg-2">{weekly ? range(b.start, b.end) : monthYear(b.start)}</div>
      {none ? (
        <div className="text-fg-3">{none}</div>
      ) : (
        <>
          <div className="num font-semibold">{s.avgMl == null ? "Nothing logged" : `${fmtMl(s.avgMl)} ml a day`}</div>
          <div className="text-fg-3 num">
            Logged {s.trackedDays} of {s.countedDays} days · goal reached on {s.goalDays}
          </div>
        </>
      )}
    </>
  );
}
