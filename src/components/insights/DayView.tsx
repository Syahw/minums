import { fmtMl, fmtTime, pct } from "../../lib/format";
import { HourChart } from "./charts";
import { dayLabel, minutes } from "./format";
import { Empty, Failed, Headline, Loading, PeriodNav, Section, Stats } from "./parts";
import { useInsight } from "./useInsight";

/** One day: total, first and last drink, the longest gap, and the day by hour. */
export function DayView({ day, onDay }: { day: string | null; onDay: (d: string | null) => void }) {
  const r = useInsight((b) => b.insightsDay(day ?? undefined), [day]);
  if (r.state === "loading") return <Loading />;
  if (r.state === "error") return <Failed />;
  const d = r.data;
  const isToday = d.day === d.today;
  return (
    <div className="flex flex-col gap-4">
      <PeriodNav
        title={isToday ? "Today" : dayLabel(d.day)}
        sub={isToday ? dayLabel(d.day) : undefined}
        onPrev={d.prev ? () => onDay(d.prev) : null}
        onNext={d.next ? () => onDay(d.next === d.today ? null : d.next) : null}
        onToday={isToday ? null : () => onDay(null)}
      />
      <Headline
        value={fmtMl(d.totalMl)}
        unit="ml"
        caption={
          <>
            {pct(d.totalMl, d.goalMl)}% of the {fmtMl(d.goalMl)} ml goal{d.met ? " · reached" : ""} · {d.drinks} {d.drinks === 1 ? "drink" : "drinks"}
          </>
        }
      />
      {d.drinks === 0 ? (
        <Empty title={isToday ? "Nothing logged yet today" : "Nothing logged on this day"} />
      ) : (
        <>
          <Stats
            items={[
              { label: "First drink", value: d.firstAt ? fmtTime(d.firstAt) : "–" },
              { label: "Last drink", value: d.lastAt ? fmtTime(d.lastAt) : "–" },
              {
                label: "Longest gap",
                value: d.longestGap ? minutes(d.longestGap.minutes) : "–",
                hint: d.longestGap ? `${fmtTime(d.longestGap.from)} – ${fmtTime(d.longestGap.to)}` : undefined,
              },
            ]}
          />
          <Section title="Through the day" aside={d.longestGap ? `longest gap ${fmtTime(d.longestGap.from)}–${fmtTime(d.longestGap.to)}` : undefined}>
            <HourChart hours={d.hours} label="Water by hour of the day" />
          </Section>
        </>
      )}
    </div>
  );
}
