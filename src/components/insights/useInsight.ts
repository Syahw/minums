import { useEffect, useState } from "react";
import type { Backend } from "../../lib/backend";
import { useStore } from "../../lib/store";

export type Loaded<T> = { state: "loading" } | { state: "ready"; data: T } | { state: "error" };

/**
 * Load an Insights report and reload it whenever drinks or settings change
 * (a new snapshot with different totals). Keeps showing the previous report
 * while the next one loads, so charts don't flash when paging.
 */
export function useInsight<T>(load: (b: Backend) => Promise<T>, deps: unknown[]): Loaded<T> {
  const backend = useStore((s) => s.backend);
  // What can change a report: any drink, the goal or the day-start hour.
  const version = useStore((s) => {
    const snap = s.snapshot;
    return snap ? `${snap.lifetime.drinks}:${snap.lifetime.totalMl}:${snap.today.day}:${snap.settings.dailyGoalMl}:${snap.settings.dayStartHour}` : "";
  });
  const [res, setRes] = useState<Loaded<T>>({ state: "loading" });
  useEffect(() => {
    if (!backend) return;
    let live = true;
    load(backend)
      .then((data) => live && setRes({ state: "ready", data }))
      .catch((e) => {
        console.error("[minums] insights", e);
        if (live) setRes({ state: "error" });
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backend, version, ...deps]);
  return res;
}
