import { useEffect, useState } from "react";

/** Current time, refreshed every `ms` (aligned to the next tick boundary). */
export function useNow(ms = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let timer: number;
    const schedule = () => {
      const delay = ms - (Date.now() % ms) + 5;
      timer = window.setTimeout(() => {
        setNow(Date.now());
        schedule();
      }, delay);
    };
    schedule();
    return () => window.clearTimeout(timer);
  }, [ms]);
  return now;
}
