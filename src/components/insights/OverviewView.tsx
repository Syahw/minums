import { fmtMl, fmtVolume } from "../../lib/format";
import { PATTERN_MIN_DAYS } from "./constants";
import { Empty, Failed, Headline, InsightList, Loading, Section, Stats } from "./parts";
import { percent } from "./format";
import { useInsight } from "./useInsight";

const PART = { morning: "Morning", afternoon: "Afternoon", evening: "Evening", night: "Night" } as const;

/** All-time numbers and "Your Hydration Patterns". */
export function OverviewView() {
  const r = useInsight((b) => b.insightsOverview(), []);
  if (r.state === "loading") return <Loading />;
  if (r.state === "error") return <Failed />;
  const o = r.data;
  if (o.empty) {
    return <Empty title="Nothing to look back on yet">Log your first drink on the Today tab. Your insights start from there.</Empty>;
  }
  const s = o.summary;
  const tracked = PATTERN_MIN_DAYS - o.daysUntilPatterns;
  return (
    <div className="flex flex-col gap-4">
      <Headline
        value={s.avgMl == null ? "–" : fmtMl(s.avgMl)}
        unit="ml a day"
        caption={`on average, over the ${s.trackedDays} ${s.trackedDays === 1 ? "day" : "days"} you've logged`}
      />
      <Stats
        items={[
          { label: "Goal reached", value: percent(s.goalRate), hint: `${s.goalDays} of ${s.countedDays} days since you started` },
          { label: "Days logged", value: percent(s.consistency), hint: `${s.trackedDays} of ${s.countedDays} days since you started` },
          { label: "Streak", value: `${o.currentStreak} ${o.currentStreak === 1 ? "day" : "days"}`, hint: `Longest: ${o.longestStreak} days` },
          { label: "Longest streak", value: `${o.longestStreak} ${o.longestStreak === 1 ? "day" : "days"}` },
          { label: "All together", value: fmtVolume(o.totalMl), hint: `${fmtMl(o.drinks)} drinks` },
          { label: "Steadiest time", value: o.steadyPart ? PART[o.steadyPart] : "–", hint: "The part of the day you drink in most reliably", accent: !!o.steadyPart },
        ]}
      />
      <Section title="Your Hydration Patterns" aside="last 4 weeks">
        {o.daysUntilPatterns > 0 ? (
          <div className="rounded-[12px] px-3 py-2.5" style={{ background: "var(--surface-3)" }}>
            <div className="text-[12.5px] leading-[17px]">
              Patterns appear after a week of logging.{" "}
              <span className="text-fg-2">
                {o.daysUntilPatterns} more {o.daysUntilPatterns === 1 ? "day" : "days"} to go.
              </span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full" style={{ background: "var(--line)" }}>
              <div className="h-full rounded-full" style={{ width: `${(tracked / PATTERN_MIN_DAYS) * 100}%`, background: "var(--aqua)" }} />
            </div>
          </div>
        ) : o.patterns.length ? (
          <InsightList items={o.patterns} />
        ) : (
          <p className="text-fg-3 px-1 text-[12px]">No clear patterns yet. They'll show up here as your routine settles.</p>
        )}
      </Section>
      <p className="text-fg-3 px-1 text-[11px] leading-[15px]">These are observations about the drinks you've logged, not health advice.</p>
    </div>
  );
}
