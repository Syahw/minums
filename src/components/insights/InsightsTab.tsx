import { useState } from "react";
import { Segmented } from "../ui/Controls";
import { DayView } from "./DayView";
import { OverviewView } from "./OverviewView";
import { PeriodView } from "./PeriodView";
import { TrendsView } from "./TrendsView";

type View = "overview" | "day" | "week" | "month" | "trends";
const VIEWS: { value: View; label: string }[] = [
  { value: "overview", label: "Overview" },
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "trends", label: "Trends" },
];

/** Hydration Insights: what your logged drinks say about your habit. */
export function InsightsTab() {
  const [view, setView] = useState<View>("overview");
  // null = the current day / week / month.
  const [day, setDay] = useState<string | null>(null);
  const [week, setWeek] = useState<string | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const openDay = (d: string) => {
    setDay(d);
    setView("day");
  };
  return (
    <div className="flex flex-col gap-4">
      <Segmented size="sm" label="Insights view" value={view} options={VIEWS} onChange={setView} />
      {view === "overview" && <OverviewView />}
      {view === "day" && <DayView day={day} onDay={setDay} />}
      {view === "week" && <PeriodView key="week" period="week" anchor={week} onAnchor={setWeek} onOpenDay={openDay} />}
      {view === "month" && <PeriodView key="month" period="month" anchor={month} onAnchor={setMonth} onOpenDay={openDay} />}
      {view === "trends" && <TrendsView />}
    </div>
  );
}
