// Hold to pour: the amount grows while held, releasing logs it. While held, and
// until the poured amount arrives with the next snapshot, `ml` is what to take
// off (or add to) whatever is drawn.

import { useCallback, useEffect, useRef, useState } from "react";
import { pourLevel, startPour, stopPour } from "../lib/waterSound";
import { MIN_POUR, pourAmount } from "../lib/pour";

export interface Pour {
  /** Poured so far (ml), 0 when idle. */
  ml: number;
  holding: boolean;
  /** It was let go too soon to be a pour. */
  tooShort: boolean;
  start(): void;
  /** Let go: log it. */
  finish(): void;
  cancel(): void;
}

interface Options {
  /** The most there is to pour. */
  max: number;
  onPour: (ml: number) => void;
  /** What's poured from: pouring stops if it changes. */
  from: string | number;
  /** The real amount: once it changes after pouring, the preview has served its purpose. */
  actual: number;
}

const IDLE = { ml: 0, holding: false, tooShort: false };

export function usePour({ max, onPour, from, actual }: Options): Pour {
  const [state, setState] = useState(IDLE);
  const live = useRef({ ml: 0, holding: false, raf: 0, timer: 0 });
  const opts = useRef({ max, onPour });
  opts.current = { max, onPour };

  const stop = useCallback((next: typeof IDLE) => {
    const l = live.current;
    cancelAnimationFrame(l.raf);
    window.clearTimeout(l.timer);
    if (l.holding) stopPour();
    l.holding = false;
    l.ml = next.ml;
    setState(next);
  }, []);
  const cancel = useCallback(() => stop(IDLE), [stop]);

  const start = useCallback(() => {
    const l = live.current;
    if (l.holding || opts.current.max <= 0) return;
    stop(IDLE);
    l.holding = true;
    setState({ ...IDLE, holding: true });
    startPour();
    const began = performance.now();
    const tick = () => {
      const ml = pourAmount((performance.now() - began) / 1000, opts.current.max);
      if (ml !== l.ml) {
        l.ml = ml;
        pourLevel(ml / 500);
        setState({ ml, holding: true, tooShort: false });
      }
      l.raf = requestAnimationFrame(tick);
    };
    l.raf = requestAnimationFrame(tick);
  }, [stop]);

  const finish = useCallback(() => {
    const l = live.current;
    if (!l.holding) return;
    const ml = l.ml;
    // The last drops of a nearly empty bottle count too.
    const enough = ml >= Math.min(MIN_POUR, opts.current.max);
    stop({ ml: enough ? ml : 0, holding: false, tooShort: !enough });
    // In case the new amount never arrives (logging failed).
    l.timer = window.setTimeout(cancel, 1500);
    if (enough) opts.current.onPour(ml);
  }, [stop, cancel]);

  // Something else is being poured from now, or it's gone.
  useEffect(() => cancel, [from, cancel]);
  useEffect(() => {
    if (!live.current.holding && live.current.ml) cancel();
  }, [actual, cancel]);

  // Escape, or switching to another window, calls it off.
  useEffect(() => {
    if (!state.holding) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Escape also closes the dashboard; here it only means "don't pour".
      e.preventDefault();
      e.stopImmediatePropagation();
      cancel();
    };
    window.addEventListener("keydown", key, true);
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("blur", cancel);
    };
  }, [state.holding, cancel]);

  return { ...state, start, finish, cancel };
}
