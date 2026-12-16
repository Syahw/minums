// Challenge history: every challenge you've finished, newest first, grouped by day.

import { fmtTime } from "../../lib/format";
import type { CompletedChallenge } from "../../lib/types";
import { dayLabel } from "../insights/format";
import { Empty, Section } from "../insights/parts";

const CADENCE: Record<CompletedChallenge["cadence"], string> = { daily: "Daily", weekly: "Weekly", monthly: "Monthly", season: "Seasonal" };

const pad = (n: number) => String(n).padStart(2, "0");
const localDay = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export function HistoryView({ history }: { history: CompletedChallenge[] }) {
  if (!history.length) return <Empty title="No challenges finished yet">Finished challenges show up here, with the day you finished them.</Empty>;
  const groups: [string, CompletedChallenge[]][] = [];
  for (const h of history) {
    const day = localDay(h.completedAt);
    const g = groups.find(([d]) => d === day);
    if (g) g[1].push(h);
    else groups.push([day, [h]]);
  }
  return (
    <div className="flex flex-col gap-4">
      {groups.map(([day, items]) => (
        <Section key={day} title={dayLabel(day)}>
          <ul className="panel flex flex-col divide-y divide-[var(--line)] px-3.5">
            {items.map((h) => (
              <li key={`${h.challenge}:${h.period}`} className="flex items-center gap-2 py-2.5">
                <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium">{h.title}</span>
                <span className="text-fg-3 shrink-0 text-[11px]">{CADENCE[h.cadence]}</span>
                <span className="text-fg-3 num w-11 shrink-0 text-right text-[11px]">{fmtTime(h.completedAt)}</span>
              </li>
            ))}
          </ul>
        </Section>
      ))}
    </div>
  );
}
