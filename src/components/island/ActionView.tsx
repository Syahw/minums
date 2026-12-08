import { motion } from "motion/react";
import { useNow } from "../../hooks/useNow";
import { fmtIn, fmtMl, pct, progress } from "../../lib/format";
import { call, collapse, openDashboard, useStore } from "../../lib/store";
import { Droplet } from "../ui/Droplet";
import { CheckIcon, ExpandIcon, SnoozeIcon, UndoIcon } from "../ui/Icons";
import { ProgressBar } from "../ui/ProgressBar";
import { dropTone } from "./CompactView";

const AMOUNTS = [100, 200, 300];

const nearest = (target: number) =>
  AMOUNTS.reduce((best, a) => (Math.abs(a - target) <= Math.abs(best - target) ? a : best), AMOUNTS[0]);

/**
 * Expanded island with one-tap logging. `reminder` adds the friendly nudge,
 * snooze and "already drank"; `quick` is what a click on the island opens.
 */
export function ActionView({ variant }: { variant: "quick" | "reminder" }) {
  const snap = useStore((s) => s.snapshot);
  const reminder = useStore((s) => s.reminder);
  const now = useNow(30_000);
  if (!snap) return null;

  const { totalMl, goalMl, drinks } = snap.today;
  const p = progress(totalMl, goalMl);
  const remaining = Math.max(0, goalMl - totalMl);
  const suggested = (variant === "reminder" && reminder?.suggestedMl) || snap.suggestedMl;
  const highlight = nearest(suggested);
  const isReminder = variant === "reminder";

  const log = (ml: number) => void call((b) => b.logDrink(ml));

  const title = isReminder ? (reminder?.title ?? "Time for a little hydration!") : null;
  const subtitle = isReminder
    ? reminder?.body || `${fmtMl(totalMl)} of ${fmtMl(goalMl)} ml today · try ${suggested} ml`
    : remaining > 0
      ? `${fmtMl(remaining)} ml to go · try ${suggested} ml`
      : "Goal reached — anything extra is a bonus ✨";

  return (
    <div className="flex h-full flex-col px-[18px] pt-[14px] pb-3">
      <div className="flex items-start gap-3">
        <motion.div
          initial={{ scale: 0.6, rotate: -12 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: "spring", stiffness: 380, damping: 14, delay: 0.08 }}
          className="mt-0.5"
        >
          <Droplet level={p} size={isReminder ? 30 : 26} flowing tone={dropTone(snap, now)} className="text-fg" />
        </motion.div>
        <div className="min-w-0 flex-1">
          {isReminder ? (
            <div className="truncate text-[15px] leading-5 font-semibold tracking-[-0.01em]" title={title ?? ""}>
              {title}
            </div>
          ) : (
            <div className="num flex items-baseline gap-1.5 text-[15px] leading-5">
              <span className="font-semibold">{fmtMl(totalMl)}</span>
              <span className="text-fg-3">of {fmtMl(goalMl)} ml</span>
              <span className="text-fg-3">·</span>
              <span className="text-aqua font-medium">{pct(totalMl, goalMl)}%</span>
            </div>
          )}
          <div className="text-fg-2 mt-0.5 truncate text-[12px]">{subtitle}</div>
        </div>
        <button
          className="icon-btn -mt-1 -mr-1.5"
          onClick={() => openDashboard()}
          aria-label="Open dashboard"
          title="Open dashboard"
        >
          <ExpandIcon size={14} />
        </button>
      </div>

      {isReminder && (
        <div className="mt-3 flex items-center gap-2.5">
          <ProgressBar value={p} height={5} done={totalMl >= goalMl} className="flex-1" />
          <span className="num text-fg-2 text-[11.5px]">{pct(totalMl, goalMl)}%</span>
        </div>
      )}

      <div className={`flex gap-2 ${isReminder ? "mt-3" : "mt-3.5"}`}>
        {AMOUNTS.map((ml, i) => (
          <motion.button
            key={ml}
            className="chip num flex-1"
            data-accent={ml === highlight}
            onClick={() => log(ml)}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 + i * 0.04, type: "spring", stiffness: 500, damping: 30 }}
            aria-label={`Log ${ml} ml`}
          >
            +{ml} <span className="text-[11px] font-medium opacity-70">ml</span>
          </motion.button>
        ))}
      </div>

      <div className="mt-auto flex items-center gap-1 pt-2">
        {isReminder ? (
          <>
            <button
              className="ghost -ml-2"
              onClick={() => {
                void call((b) => b.snooze());
                collapse();
              }}
            >
              <SnoozeIcon size={13} /> Snooze {snap.settings.snoozeMin}m
            </button>
            <button
              className="ghost"
              onClick={() => {
                void call((b) => b.dismissReminder());
                collapse();
              }}
              title="Restart the timer without logging"
            >
              <CheckIcon size={13} /> Already drank
            </button>
          </>
        ) : (
          <>
            {drinks.length > 0 && (
              <button className="ghost -ml-2" onClick={() => void call((b) => b.undoLast())}>
                <UndoIcon size={13} /> Undo last
              </button>
            )}
            {snap.reminder.nextAt && snap.reminder.state === "scheduled" && (
              <span className="text-fg-3 ml-auto text-[11.5px]">Next reminder {fmtIn(snap.reminder.nextAt - now)}</span>
            )}
          </>
        )}
      </div>
    </div>
  );
}
