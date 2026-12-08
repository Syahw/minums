import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { useNow } from "../../hooks/useNow";
import { expectedPace, fmtCountdown, fmtMl, fmtWhen, progress } from "../../lib/format";
import { call, expandFromCompact, getState, useStore } from "../../lib/store";
import type { Snapshot } from "../../lib/types";
import { Droplet, type DropTone } from "../ui/Droplet";
import { BellOffIcon, ClockIcon, MoonIcon, PauseIcon, PlusIcon, SnoozeIcon } from "../ui/Icons";

/** Droplet tone reflects how the day is going, gently. */
export function dropTone(snap: Snapshot, now: number): DropTone {
  const { totalMl, goalMl } = snap.today;
  if (totalMl >= goalMl) return "done";
  const s = snap.settings;
  const behind = expectedPace(now, s.activeStartMin, s.activeEndMin) - totalMl / goalMl;
  return behind > 0.3 ? "thirsty" : "aqua";
}

function StatusChip({ snap, now }: { snap: Snapshot; now: number }) {
  const r = snap.reminder;
  const base = "flex items-center gap-1 text-[12px] font-medium text-fg-2 num";
  switch (r.state) {
    case "due":
      return (
        <motion.span
          className="text-[12px] font-semibold text-aqua"
          animate={{ opacity: [1, 0.55, 1] }}
          transition={{ duration: 2.4, repeat: Infinity }}
        >
          Sip time
        </motion.span>
      );
    case "paused":
      return (
        <span className={base} title="Reminders paused">
          <PauseIcon size={12} /> Paused
        </span>
      );
    case "disabled":
      return (
        <span className={base} title="Reminders off">
          <BellOffIcon size={13} />
        </span>
      );
    case "snoozed":
      return (
        <span className={base} title="Snoozed">
          <SnoozeIcon size={12} /> {fmtCountdown((r.snoozedUntil ?? now) - now)}
        </span>
      );
    case "quiet":
    case "outside_hours":
      return (
        <span className={base} title={r.nextAt ? `Reminders resume ${fmtWhen(r.nextAt, now)}` : "Reminders resting"}>
          <MoonIcon size={12} />
        </span>
      );
    case "away":
      return <span className={base}>Away</span>;
    default:
      if (!snap.settings.showCountdown || !r.nextAt) return null;
      return (
        <span className={base} title={`Next reminder at ${fmtWhen(r.nextAt, now)}`}>
          <ClockIcon size={12} className="opacity-70" /> {fmtCountdown(r.nextAt - now)}
        </span>
      );
  }
}

export function CompactView() {
  const snap = useStore((s) => s.snapshot);
  const loggedKey = useStore((s) => s.loggedKey);
  const now = useNow(15_000);
  const [flowing, setFlowing] = useState(false);
  const drag = useRef<{ x: number; y: number; dragging: boolean } | null>(null);

  // Let the water move for a moment after each drink, then rest (saves CPU).
  useEffect(() => {
    if (loggedKey === 0) return;
    setFlowing(true);
    const t = window.setTimeout(() => setFlowing(false), 4000);
    return () => window.clearTimeout(t);
  }, [loggedKey]);

  if (!snap) return null;
  const { totalMl, goalMl } = snap.today;
  const p = progress(totalMl, goalMl);
  const done = totalMl >= goalMl;

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    drag.current = { x: e.screenX, y: e.screenY, dragging: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.dragging || e.buttons !== 1) return;
    if (Math.hypot(e.screenX - d.x, e.screenY - d.y) > 4) {
      d.dragging = true;
      void call((b) => b.startDragging());
    }
  };
  const onClick = () => {
    const wasDrag = drag.current?.dragging;
    drag.current = null;
    if (!wasDrag) expandFromCompact();
  };

  const quickAdd = (e: React.MouseEvent) => {
    e.stopPropagation();
    void call((b) => b.logDrink(getState().snapshot?.settings.quickAmountMl ?? 250));
  };

  return (
    <div
      className="wiggle-on-hover relative flex h-full items-center gap-2 pr-[5px] pl-3"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onClick={onClick}
      title="Click to log water · drag to move"
    >
      <Droplet level={p} size={17} flowing={flowing || snap.reminder.pending} tone={dropTone(snap, now)} className="text-fg shrink-0" />

      <div className="num flex min-w-0 items-baseline gap-1 text-[13px] whitespace-nowrap">
        <motion.span
          key={totalMl}
          initial={{ y: 6, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          className={`font-semibold ${done ? "text-mint" : "text-fg"}`}
        >
          {fmtMl(totalMl)}
        </motion.span>
        <span className="text-fg-3">/ {fmtMl(goalMl)} ml</span>
      </div>

      <div className="ml-auto flex items-center gap-2">
        <StatusChip snap={snap} now={now} />
        <button
          className="grid h-[28px] w-[28px] place-items-center rounded-full transition-transform hover:scale-105 active:scale-90"
          style={{
            background: "linear-gradient(180deg, var(--aqua), color-mix(in srgb, var(--aqua) 65%, var(--blue)))",
            color: "var(--on-accent)",
          }}
          onClick={quickAdd}
          onPointerDown={(e) => e.stopPropagation()}
          aria-label={`Log ${snap.settings.quickAmountMl} ml`}
          title={`Log ${snap.settings.quickAmountMl} ml`}
        >
          <PlusIcon size={15} strokeWidth={2.4} />
        </button>
      </div>

      {/* waterline: a hairline of progress along the bottom edge */}
      <div className="pointer-events-none absolute right-5 bottom-0 left-5 h-[2px] overflow-hidden rounded-full">
        <motion.div
          className="h-full rounded-full"
          style={{
            background: done ? "linear-gradient(90deg, var(--mint), var(--aqua))" : "linear-gradient(90deg, var(--blue), var(--aqua))",
            opacity: 0.85,
          }}
          initial={false}
          animate={{ width: `${p * 100}%` }}
          transition={{ type: "spring", stiffness: 120, damping: 20 }}
        />
      </div>
    </div>
  );
}
