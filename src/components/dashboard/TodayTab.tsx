import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { useNow } from "../../hooks/useNow";
import { fmtIn, fmtMl, fmtTime, fmtWhen, pct, weekdayInitial } from "../../lib/format";
import { call, getState, useStore } from "../../lib/store";
import type { Snapshot } from "../../lib/types";
import { Ring } from "../island/SummaryView";
import { BellIcon, BellOffIcon, DropIcon, FlameIcon, MoonIcon, PauseIcon, PlusIcon, SnoozeIcon, UndoIcon, XIcon } from "../ui/Icons";
import { WaterGlass } from "../ui/WaterGlass";
import { Timeline } from "./Timeline";

export function TodayTab() {
  const snap = useStore((s) => s.snapshot);
  const loggedKey = useStore((s) => s.loggedKey);
  if (!snap) return null;
  return (
    <div className="flex flex-col gap-3">
      <Hero snap={snap} pourKey={loggedKey} />
      <QuickAdd />
      <ReminderCard snap={snap} />
      <Timeline snap={snap} />
      <WeekStreak snap={snap} />
      <History snap={snap} />
    </div>
  );
}

function Hero({ snap, pourKey }: { snap: Snapshot; pourKey: number }) {
  const { totalMl, goalMl } = snap.today;
  const remaining = Math.max(0, goalMl - totalMl);
  const done = totalMl >= goalMl;
  return (
    <section className="flex items-center gap-5 px-1 pt-1">
      <div className="pl-4">
        <WaterGlass ratio={totalMl / goalMl} pourKey={pourKey} width={100} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="num flex items-baseline gap-1">
          <motion.span
            key={totalMl}
            initial={{ y: 10, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ type: "spring", stiffness: 400, damping: 26 }}
            className="text-[38px] leading-none font-semibold tracking-[-0.03em]"
          >
            {fmtMl(totalMl)}
          </motion.span>
          <span className="text-fg-3 text-[14px] font-medium">ml</span>
        </div>
        <div className="text-fg-2 num mt-1 text-[12.5px]">of {fmtMl(goalMl)} ml daily goal</div>
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span
            className="num rounded-full px-2 py-0.5 text-[11.5px] font-semibold"
            style={{
              background: done ? "color-mix(in srgb, var(--mint) 18%, transparent)" : "color-mix(in srgb, var(--aqua) 15%, transparent)",
              color: done ? "var(--mint)" : "var(--aqua)",
            }}
          >
            {pct(totalMl, goalMl)}%
          </span>
          <span className="text-fg-2 num text-[12px]">{done ? "Goal reached 🎉" : `${fmtMl(remaining)} ml to go`}</span>
        </div>
        {snap.streak.current > 0 && (
          <div className="text-fg-2 num mt-2 flex items-center gap-1 text-[12px]">
            <FlameIcon size={13} className="text-warm" />
            {snap.streak.current}-day streak
          </div>
        )}
      </div>
    </section>
  );
}

const PRESETS = [100, 200, 300];

function QuickAdd() {
  const [custom, setCustom] = useState("");
  const add = (ml: number) => void call((b) => b.logDrink(ml));
  const submit = () => {
    const ml = Math.round(Number(custom));
    if (Number.isFinite(ml) && ml >= 10 && ml <= 3000) {
      add(ml);
      setCustom("");
    }
  };
  return (
    <section className="flex gap-2" aria-label="Log a drink">
      {PRESETS.map((ml) => (
        <button key={ml} className="chip num flex-1" onClick={() => add(ml)} aria-label={`Log ${ml} ml`}>
          +{ml}
        </button>
      ))}
      <form
        className="field flex w-[124px] shrink-0 items-center gap-1 pr-[3px]! pl-2.5! h-8!"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <input
          aria-label="Custom amount in ml"
          className="num w-full min-w-0 bg-transparent text-[13px] outline-none"
          inputMode="numeric"
          placeholder="Custom"
          value={custom}
          onChange={(e) => setCustom(e.target.value.replace(/[^\d]/g, "").slice(0, 4))}
        />
        <span className="text-fg-3 text-[11px]">ml</span>
        <button
          type="submit"
          className="grid h-[26px] w-[26px] shrink-0 place-items-center rounded-full disabled:opacity-40"
          style={{ background: "var(--aqua)", color: "var(--on-accent)" }}
          disabled={!custom}
          aria-label="Add custom amount"
        >
          <PlusIcon size={14} strokeWidth={2.4} />
        </button>
      </form>
    </section>
  );
}

function ReminderCard({ snap }: { snap: Snapshot }) {
  const now = useNow(15_000);
  const r = snap.reminder;
  let icon = <BellIcon size={15} />;
  let text: React.ReactNode;
  let actions: React.ReactNode = null;

  switch (r.state) {
    case "due":
      icon = <DropIcon size={15} className="text-aqua" />;
      text = <span className="text-fg font-medium">It's sip time</span>;
      actions = (
        <button className="ghost" onClick={() => void call((b) => b.snooze())}>
          <SnoozeIcon size={13} /> Snooze {snap.settings.snoozeMin}m
        </button>
      );
      break;
    case "paused":
      icon = <PauseIcon size={15} />;
      text =
        r.pausedUntil && r.pausedUntil < 8.64e15 ? `Paused until ${fmtWhen(r.pausedUntil, now)}` : "Paused until you resume";
      actions = (
        <button className="ghost" onClick={() => void call((b) => b.resumeReminders())}>
          Resume
        </button>
      );
      break;
    case "disabled":
      icon = <BellOffIcon size={15} />;
      text = "Reminders are off";
      actions = (
        <button
          className="ghost"
          onClick={() => {
            const s = getState().snapshot!.settings;
            void call((b) => b.updateSettings({ ...s, remindersEnabled: true }));
          }}
        >
          Turn on
        </button>
      );
      break;
    case "quiet":
    case "outside_hours":
      icon = <MoonIcon size={15} />;
      text = r.nextAt ? `Resting · back ${fmtWhen(r.nextAt, now)}` : "Resting";
      break;
    case "away":
      text = "Waiting for you to come back";
      break;
    case "snoozed":
      icon = <SnoozeIcon size={15} />;
      text = r.snoozedUntil ? `Snoozed · ${fmtIn(r.snoozedUntil - now)}` : "Snoozed";
      break;
    default:
      text = r.nextAt ? (
        <>
          Next reminder <span className="text-fg font-medium">{fmtIn(r.nextAt - now)}</span>
          <span className="text-fg-3"> · {fmtTime(r.nextAt)}</span>
        </>
      ) : (
        "Reminders on"
      );
      actions = (
        <button className="ghost" onClick={() => void call((b) => b.pauseReminders(60))} title="Pause reminders for an hour">
          <PauseIcon size={12} /> 1h
        </button>
      );
  }

  return (
    <section className="panel flex h-11 items-center gap-2.5 pr-1.5 pl-3.5">
      <span className="text-fg-2">{icon}</span>
      <span className="text-fg-2 num min-w-0 flex-1 truncate text-[12.5px]">{text}</span>
      {actions}
    </section>
  );
}

function WeekStreak({ snap }: { snap: Snapshot }) {
  return (
    <section className="panel flex items-center gap-3 px-3.5 py-3">
      <div className="min-w-[78px]">
        <div className="num flex items-center gap-1 text-[20px] leading-6 font-semibold">
          <FlameIcon size={17} className={snap.streak.current > 0 ? "text-warm" : "text-fg-3"} />
          {snap.streak.current}
        </div>
        <div className="text-fg-3 num text-[11px] leading-[14px]">
          day streak
          <br />
          best {snap.streak.longest}
        </div>
      </div>
      <div className="ml-auto flex gap-[7px]" aria-label="Last 7 days">
        {snap.week.map((d, i) => {
          const isToday = i === snap.week.length - 1;
          return (
            <div key={d.day} className="flex flex-col items-center gap-1" title={`${d.day}: ${fmtMl(d.totalMl)} / ${fmtMl(d.goalMl)} ml`}>
              <div className="relative grid place-items-center">
                <Ring value={d.totalMl / d.goalMl} size={26} stroke={3.2} done={d.met} />
                {d.met && <span className="absolute h-1.5 w-1.5 rounded-full" style={{ background: "var(--mint)" }} />}
              </div>
              <span className={`text-[10px] font-semibold ${isToday ? "text-aqua" : "text-fg-3"}`}>{weekdayInitial(d.day)}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function History({ snap }: { snap: Snapshot }) {
  const drinks = [...snap.today.drinks].reverse();
  return (
    <section className="panel px-1.5 pt-2 pb-1.5">
      <div className="flex items-center justify-between pr-0.5 pl-2">
        <h3 className="text-fg-2 text-[12px] font-semibold">
          Today's drinks <span className="text-fg-3 num font-medium">· {drinks.length}</span>
        </h3>
        {drinks.length > 0 && (
          <button className="ghost h-6!" onClick={() => void call((b) => b.undoLast())}>
            <UndoIcon size={12} /> Undo last
          </button>
        )}
      </div>
      {drinks.length === 0 ? (
        <p className="text-fg-3 px-2 py-4 text-center text-[12px]">No drinks yet — your first sip is one tap away.</p>
      ) : (
        <ul className="mt-1">
          <AnimatePresence initial={false}>
            {drinks.map((d) => (
              <motion.li
                key={d.id}
                layout
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 34 }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ type: "spring", stiffness: 500, damping: 40 }}
                className="group hover:bg-[var(--hover)] flex items-center gap-2.5 overflow-hidden rounded-[10px] px-2"
              >
                <DropIcon size={14} className="text-aqua shrink-0" />
                <span className="num text-[13px] font-semibold">{fmtMl(d.amountMl)} ml</span>
                <span className="text-fg-3 text-[11.5px] capitalize">{d.drinkType}</span>
                <span className="text-fg-3 num ml-auto text-[12px]">{fmtTime(d.loggedAt)}</span>
                <button
                  className="icon-btn h-6! w-6! opacity-0 group-hover:opacity-100 focus:opacity-100"
                  onClick={() => void call((b) => b.deleteDrink(d.id))}
                  aria-label={`Delete ${d.amountMl} ml at ${fmtTime(d.loggedAt)}`}
                >
                  <XIcon size={12} />
                </button>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </section>
  );
}
