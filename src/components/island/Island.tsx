import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { collapse, getState, useStore, type Mode } from "../../lib/store";
import { Dashboard } from "../dashboard/Dashboard";
import { ActionView } from "./ActionView";
import { CompactView } from "./CompactView";
import type { IslandHit, IslandLayout } from "../../lib/types";
import { ISLAND_SHRINK, ISLAND_SPRING, SHELL, shellRect, union, windowSize } from "./geometry";
import { LoggedView } from "./LoggedView";
import { Ripples } from "./Ripples";
import { SummaryView } from "./SummaryView";

/** How long an expanded state lingers (while not hovered) before collapsing. */
const LINGER: Partial<Record<Mode, number>> = {
  quick: 8_000,
  reminder: 45_000,
  summary: 16_000,
};

const area = (m: Mode) => SHELL[m].w * SHELL[m].h;

type Swap = { shrink: boolean; heavy: boolean };

/**
 * Content swap. The old and new views always overlap, so the shell is never an
 * empty box mid-morph. When shrinking, the old view lingers a little longer and
 * the new one arrives slightly later, once the shell has mostly caught up.
 * `heavy` (the dashboard is involved) skips the blur: filtering a 400x612 layer
 * every frame is what makes the big transitions stutter.
 */
const blur = (px: number, { heavy }: Swap) => (heavy ? "blur(0px)" : `blur(${px}px)`);

const SWAP = {
  hidden: (s: Swap) => ({ opacity: 0, scale: s.shrink ? 0.97 : 0.94, filter: blur(5, s) }),
  show: (s: Swap) => ({
    opacity: 1,
    scale: 1,
    filter: "blur(0px)",
    // Leaving the dashboard, wait until the shell has mostly shrunk.
    transition: { duration: 0.22, delay: s.shrink ? (s.heavy ? 0.13 : 0.08) : 0.04 },
  }),
  exit: (s: Swap) => ({
    opacity: 0,
    scale: 0.98,
    filter: blur(3, s),
    transition: { duration: s.shrink ? 0.18 : 0.14 },
  }),
};

/** The browser preview has no native window: the island sits at the top centre of the page. */
function usePreviewLayout(): IslandLayout {
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return { width: size.w, height: size.h, ax: size.w / 2, ay: 0, growUp: false };
}

/** Until the app reports its layout: the island centred at the top of its window. */
const fallback = windowSize("dashboard");
const INITIAL: IslandLayout = { width: fallback.w, height: fallback.h, ax: fallback.w / 2, ay: 0, growUp: false };

const same = (a: IslandHit, b: IslandHit) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

/**
 * The morphing island. Its native window never changes size (a resize shows a
 * frame of stale layout); the island is drawn inside it, and the window lets
 * the mouse through everywhere except over the area reported with
 * `setIslandHit`: both states while morphing, the final one once settled.
 */
export function Island() {
  const mode = useStore((s) => s.mode);
  const backend = useStore((s) => s.backend);
  const ripple = useStore((s) => s.rippleKey);
  const pending = useStore((s) => s.snapshot?.reminder.pending ?? false);
  const [shown, setShown] = useState<Mode>(mode);
  const [swap, setSwap] = useState<Swap>({ shrink: false, heavy: false });
  const shownRef = useRef<Mode>(mode);
  const [hovered, setHovered] = useState(false);
  const preview = usePreviewLayout();
  const [native, setNative] = useState<IslandLayout | null>(null);
  const isNative = backend?.isNative ?? false;
  const layout = isNative ? (native ?? INITIAL) : preview;
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const reported = useRef<{ hit: IslandHit; interactive: boolean } | null>(null);

  const report = useCallback(
    (hit: IslandHit, interactive: boolean) => {
      const r = reported.current;
      if (r && r.interactive === interactive && same(r.hit, hit)) return;
      reported.current = { hit, interactive };
      backend
        ?.setIslandHit(hit, interactive)
        .then((l) => l && setNative((old) => (old && JSON.stringify(old) === JSON.stringify(l) ? old : l)))
        .catch(() => {});
    },
    [backend],
  );

  // Native layout changes (a drag, another display) and native hover.
  useEffect(() => {
    if (!backend?.isNative) return;
    let off: (() => void) | undefined;
    let disposed = false;
    void backend.onIsland({ layout: setNative, hover: setHovered }).then((f) => (disposed ? f() : (off = f)));
    return () => {
      disposed = true;
      off?.();
    };
  }, [backend]);

  // 1) Mode changed: take the mouse over both states, then morph.
  useEffect(() => {
    const prev = shownRef.current;
    if (prev === mode) return;
    const l = layoutRef.current;
    report(union(shellRect(prev, l), shellRect(mode, l)), mode === "dashboard");
    setSwap({ shrink: area(mode) < area(prev), heavy: mode === "dashboard" || prev === "dashboard" });
    shownRef.current = mode;
    setShown(mode);
  }, [mode, report]);

  // 2) Morph finished (or the layout moved): only the island itself takes the mouse.
  const settle = useCallback(() => {
    const m = getState().mode;
    if (m !== shownRef.current) return; // another change is already in flight
    report(shellRect(m, layoutRef.current), m === "dashboard");
  }, [report]);

  useEffect(() => {
    const t = window.setTimeout(settle, 700); // fallback if no animation ran
    return () => window.clearTimeout(t);
  }, [shown, settle]);

  // At start, and whenever the layout moves: report the island where it now is.
  const layoutKey = `${layout.width}|${layout.height}|${layout.ax}|${layout.ay}|${layout.growUp}`;
  useEffect(() => {
    settle();
  }, [layoutKey, settle]);

  // Auto-collapse transient states unless the pointer is resting on them.
  useEffect(() => {
    const ms = LINGER[shown];
    if (!ms || hovered) return;
    const t = window.setTimeout(collapse, ms);
    return () => window.clearTimeout(t);
  }, [shown, hovered]);

  // Dashboard behaves like a popover: Esc or clicking elsewhere closes it.
  useEffect(() => {
    if (shown !== "dashboard") return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && collapse();
    const onBlur = () => {
      if (backend?.isNative) window.setTimeout(() => !document.hasFocus() && collapse(), 120);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("blur", onBlur);
    };
  }, [shown, backend]);

  const size = SHELL[shown];
  const rect = shellRect(shown, layout);

  return (
    <div className="relative h-full w-full">
      {ripple > 0 && shown === "logged" && <Ripples key={ripple} rect={rect} />}
      <motion.div
        className="island-shell"
        data-mode={shown}
        data-attention={shown === "compact" && pending}
        initial={false}
        style={{ position: "absolute" }}
        animate={{ left: rect.x, top: rect.y, width: size.w, height: size.h, borderRadius: size.r }}
        transition={swap.shrink && swap.heavy ? ISLAND_SHRINK : ISLAND_SPRING}
        onAnimationComplete={settle}
        onHoverStart={() => setHovered(true)}
        // Natively, leaving is reported by the hit tester (the window stops getting events).
        onHoverEnd={() => !isNative && setHovered(false)}
        role="region"
        aria-label="Minums"
      >
        <AnimatePresence initial={false} custom={swap}>
          <motion.div
            key={shown}
            className="absolute inset-x-0 top-0 z-10 mx-auto"
            style={{ width: size.w, height: size.h }}
            custom={swap}
            variants={SWAP}
            initial="hidden"
            animate="show"
            exit="exit"
          >
            <View mode={shown} />
          </motion.div>
        </AnimatePresence>
      </motion.div>
    </div>
  );
}

function View({ mode }: { mode: Mode }) {
  switch (mode) {
    case "compact":
      return <CompactView />;
    case "quick":
      return <ActionView variant="quick" />;
    case "reminder":
      return <ActionView variant="reminder" />;
    case "logged":
      return <LoggedView />;
    case "summary":
      return <SummaryView />;
    case "dashboard":
      return <Dashboard />;
  }
}
