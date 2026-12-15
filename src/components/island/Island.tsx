import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { collapse, getState, useStore, type Mode } from "../../lib/store";
import { Dashboard } from "../dashboard/Dashboard";
import { ActionView } from "./ActionView";
import { CompactView } from "./CompactView";
import { ISLAND_SPRING, PAD, SHELL, windowSize } from "./geometry";
import { LoggedView } from "./LoggedView";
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
    transition: { duration: 0.24, delay: s.shrink ? 0.08 : 0.04 },
  }),
  exit: (s: Swap) => ({
    opacity: 0,
    scale: 0.98,
    filter: blur(3, s),
    transition: { duration: s.shrink ? 0.18 : 0.14 },
  }),
};

/**
 * The morphing island. The native window is resized *around* the animation:
 * grown before expanding, shrunk after collapsing, so the spring never clips.
 */
export function Island() {
  const mode = useStore((s) => s.mode);
  const backend = useStore((s) => s.backend);
  const pending = useStore((s) => s.snapshot?.reminder.pending ?? false);
  const [shown, setShown] = useState<Mode>(mode);
  const [swap, setSwap] = useState<Swap>({ shrink: false, heavy: false });
  const shownRef = useRef<Mode>(mode);
  const [hovered, setHovered] = useState(false);
  // Low on the screen the island grows upward, pinned by its bottom edge.
  const [growUp, setGrowUp] = useState(false);
  const frame = useRef({ ...windowSize("compact"), interactive: false });

  const setFrame = useCallback(
    (w: number, h: number, interactive: boolean) => {
      const f = frame.current;
      if (f.w === w && f.h === h && f.interactive === interactive) return Promise.resolve();
      frame.current = { w, h, interactive };
      return (backend?.setIslandFrame(w, h, interactive) ?? Promise.resolve(false)).then((up) => {
        if (typeof up === "boolean") setGrowUp(up);
      });
    },
    [backend],
  );

  // 1) Mode changed: grow the window to fit both states, then morph.
  useEffect(() => {
    let cancelled = false;
    const target = windowSize(mode);
    const f = frame.current;
    setFrame(Math.max(f.w, target.w), Math.max(f.h, target.h), mode === "dashboard")
      .catch(() => {})
      .finally(() => {
        if (cancelled) return;
        const prev = shownRef.current;
        setSwap({ shrink: area(mode) < area(prev), heavy: mode === "dashboard" || prev === "dashboard" });
        shownRef.current = mode;
        setShown(mode);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, setFrame]);

  // 2) Morph finished: shrink the window to the new state's exact size.
  const settle = useCallback(() => {
    const m = getState().mode;
    if (m !== shown) return; // another change is already in flight
    const t = windowSize(m);
    setFrame(t.w, t.h, m === "dashboard").catch(() => {});
  }, [shown, setFrame]);

  useEffect(() => {
    const t = window.setTimeout(settle, 700); // fallback if no animation ran
    return () => window.clearTimeout(t);
  }, [shown, settle]);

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

  return (
    <div
      className={`flex h-full w-full justify-center ${growUp ? "items-end" : "items-start"}`}
      style={growUp ? { paddingBottom: PAD.bottom } : { paddingTop: PAD.top }}
    >
      <motion.div
        className="island-shell"
        data-mode={shown}
        data-attention={shown === "compact" && pending}
        initial={false}
        animate={{ width: size.w, height: size.h, borderRadius: size.r }}
        transition={ISLAND_SPRING}
        onAnimationComplete={settle}
        onHoverStart={() => setHovered(true)}
        onHoverEnd={() => setHovered(false)}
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
