import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { useCheer, usePet } from "../../hooks/usePet";
import { useMood } from "../../hooks/useMood";
import { type Pour, usePour } from "../../hooks/usePour";
import { useNow } from "../../hooks/useNow";
import { fmtIn, fmtMl, fmtTime, fmtWhen, pct, weekdayInitial } from "../../lib/format";
import { call, getState, useStore } from "../../lib/store";
import { MAX_POUR } from "../../lib/pour";
import type { Bottle, DrinkType, Snapshot } from "../../lib/types";
import { drinkStyle } from "../../look/drinks";
import { DrinkPicker } from "../drink/DrinkPicker";
import { PourButton } from "../drink/PourButton";
import { Ring } from "../island/SummaryView";
import { Segmented } from "../ui/Controls";
import { BellIcon, BellOffIcon, BottleIcon, DropIcon, ExpandIcon, FlameIcon, MoonIcon, PauseIcon, PlusIcon, SnoozeIcon, SoundIcon, SoundOffIcon, UndoIcon, XIcon } from "../ui/Icons";
import { WaterGlass } from "../ui/WaterGlass";
import { ActiveBottle } from "./ActiveBottle";
import { Timeline } from "./Timeline";

export function TodayTab() {
  const snap = useStore((s) => s.snapshot);
  const loggedKey = useStore((s) => s.loggedKey);
  if (!snap) return null;
  return <Today snap={snap} pourKey={loggedKey} />;
}

function Today({ snap, pourKey }: { snap: Snapshot; pourKey: number }) {
  const bottle = activeBottle(snap);
  // Where the next drinks come from. Resets to the bottle each time the dashboard opens.
  const [preferBottle, setPreferBottle] = useState(true);
  const fromBottle = !!bottle && preferBottle;
  // What they are, when they aren't from the bottle.
  const [other, setOther] = useState<DrinkType>("water");
  const add = (ml: number) => void call((b) => b.logDrink(ml, fromBottle ? bottle.drinkType : other, fromBottle));
  const max = fromBottle ? Math.min(MAX_POUR, bottle.currentMl) : MAX_POUR;
  const pour = usePour({ max, onPour: add, from: fromBottle ? bottle.id : "other", actual: snap.today.totalMl });
  return (
    <div className="flex flex-col gap-3">
      <Hero snap={snap} pourKey={pourKey} pour={pour} fromBottle={fromBottle} />
      <QuickAdd bottle={bottle} fromBottle={fromBottle} setFromBottle={setPreferBottle} other={other} setOther={setOther} add={add} pour={pour} max={max} />
      <ReminderCard snap={snap} />
      <Timeline snap={snap} />
      <WeekStreak snap={snap} />
      <History snap={snap} />
    </div>
  );
}

export const activeBottle = (snap: Snapshot) => snap.bottles.find((b) => b.id === snap.activeBottleId) ?? null;

const NOT_POURING = { ml: 0, holding: false };

function Hero({ snap, pourKey, pour, fromBottle }: { snap: Snapshot; pourKey: number; pour: Pour; fromBottle: boolean }) {
  const pet = usePet(snap);
  const mood = useMood(snap);
  const cheer = useCheer(snap);
  const { totalMl, goalMl } = snap.today;
  const remaining = Math.max(0, goalMl - totalMl);
  const done = totalMl >= goalMl;
  const bottle = activeBottle(snap);
  return (
    <section className="flex items-center gap-5 px-1 pt-1">
      <div className="relative pl-4">
        {bottle && snap.settings.bottle3d && <MuteButton sounds={snap.settings.waterSounds} />}
        {bottle ? (
          // Not a button: in 3D, dragging turns the bottle. The Studio opens from the bottle line.
          <ActiveBottle bottle={bottle} use3d={snap.settings.bottle3d} pet={pet} mood={mood} cheer={cheer} pour={fromBottle ? pour : NOT_POURING} />
        ) : (
          <WaterGlass ratio={(totalMl + pour.ml) / goalMl} pourKey={pourKey} width={100} />
        )}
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
          {bottle && <Ring value={totalMl / goalMl} size={16} stroke={2.6} done={done} />}
        </div>
        {bottle && <BottleLine bottle={bottle} left={bottle.currentMl - (fromBottle ? pour.ml : 0)} canOpenStudio={snap.capabilities.island} />}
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

/** Mute the water, tucked in beside the bottle. */
function MuteButton({ sounds }: { sounds: boolean }) {
  return (
    <button
      className="icon-btn absolute! bottom-0 -left-1 z-10 h-6! w-6!"
      onClick={() => void call((b) => b.updateSettings({ ...getState().snapshot!.settings, waterSounds: !sounds }))}
      title={sounds ? "Mute the water" : "Turn the water's sounds on"}
      aria-label="Water sounds"
      aria-pressed={sounds}
    >
      {sounds ? <SoundIcon size={12} /> : <SoundOffIcon size={12} />}
    </button>
  );
}

/** The bottle in use: what's left, and Refill (which never changes intake). */
function BottleLine({ bottle, left, canOpenStudio }: { bottle: Bottle; left: number; canOpenStudio: boolean }) {
  const full = bottle.currentMl >= bottle.capacityMl;
  const empty = bottle.currentMl <= 0;
  return (
    <div className="mt-2.5 flex items-center gap-1.5">
      <BottleIcon size={13} className="text-fg-3 shrink-0" />
      <span className="text-fg-2 num min-w-0 truncate text-[12px]" title={bottle.name}>
        <span className="text-fg font-medium">{fmtMl(left)}</span> of {fmtMl(bottle.capacityMl)} ml left
      </span>
      <button
        className="ghost h-6! px-2! shrink-0"
        style={empty ? { color: "var(--aqua)" } : undefined}
        disabled={full}
        onClick={() => void call((b) => b.refillBottle(bottle.id))}
        title={full ? "The bottle is full" : `Refill ${bottle.name}`}
      >
        <DropIcon size={12} /> Refill
      </button>
      {canOpenStudio && (
        <button
          className="icon-btn h-6! w-6! shrink-0"
          onClick={() => void call((b) => b.openStudio())}
          title={`Open ${bottle.name} in Bottle Studio`}
          aria-label={`Open ${bottle.name} in Bottle Studio`}
        >
          <ExpandIcon size={12} />
        </button>
      )}
    </div>
  );
}

const PRESETS = [100, 200, 300];

interface QuickAddProps {
  bottle: Bottle | null;
  fromBottle: boolean;
  setFromBottle: (on: boolean) => void;
  other: DrinkType;
  setOther: (d: DrinkType) => void;
  add: (ml: number) => void;
  pour: Pour;
  max: number;
}

function QuickAdd({ bottle, fromBottle, setFromBottle, other, setOther, add, pour, max }: QuickAddProps) {
  const [custom, setCustom] = useState("");
  const submit = () => {
    const ml = Math.round(Number(custom));
    if (Number.isFinite(ml) && ml >= 10 && ml <= 3000) {
      add(ml);
      setCustom("");
    }
  };
  return (
    <section className="flex flex-col gap-1.5" aria-label="Log a drink">
      {bottle && (
        <div className="flex items-center justify-between gap-2 px-1">
          <span className="text-fg-3 text-[11.5px]">{fromBottle ? `Taken from ${bottle.name}` : "Not from your bottle"}</span>
          <Segmented
            size="sm"
            label="Where the drink comes from"
            value={fromBottle ? "bottle" : "other"}
            options={[
              { value: "bottle", label: "Bottle" },
              { value: "other", label: "Other" },
            ]}
            onChange={(v) => setFromBottle(v === "bottle")}
          />
        </div>
      )}
      <div className="flex gap-2">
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
      </div>
      <div className="flex items-center justify-between gap-2 pl-0.5">
        {bottle && fromBottle ? (
          <DrinkPicker
            label={`What's in ${bottle.name}`}
            value={bottle.drinkType}
            onChange={(drinkType) => void call((b) => b.updateBottle(bottle.id, { drinkType }))}
            ice={bottle.ice}
            onIce={(ice) => void call((b) => b.updateBottle(bottle.id, { ice }))}
          />
        ) : (
          <DrinkPicker label="What you're drinking" value={other} onChange={setOther} />
        )}
        <PourButton pour={pour} max={max} disabled={max <= 0 ? "The bottle is empty. Refill it first." : undefined} className="w-[124px] shrink-0 px-2!" />
      </div>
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
  const bottleName = (id: number | null) => snap.bottles.find((b) => b.id === id)?.name;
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
                <span className="shrink-0" style={{ color: d.drinkType === "water" ? "var(--aqua)" : drinkStyle(d.drinkType).bottom }} title={drinkStyle(d.drinkType).label}>
                  <DropIcon size={14} />
                </span>
                <span className="num text-[13px] font-semibold">{fmtMl(d.amountMl)} ml</span>
                {d.bottleId != null && bottleName(d.bottleId) ? (
                  <span className="text-fg-3 flex min-w-0 items-center gap-1 text-[11.5px]" title={`${fmtMl(d.bottleMl)} ml taken from ${bottleName(d.bottleId)}`}>
                    <BottleIcon size={11} className="shrink-0" />
                    <span className="truncate">
                      {d.drinkType !== "water" && `${drinkStyle(d.drinkType).label} · `}
                      {bottleName(d.bottleId)}
                    </span>
                  </span>
                ) : (
                  <span className="text-fg-3 text-[11.5px]">{drinkStyle(d.drinkType).label}</span>
                )}
                <span className="text-fg-3 num ml-auto shrink-0 text-[12px]">{fmtTime(d.loggedAt)}</span>
                {d.bottleId != null && (
                  <button
                    className="ghost h-6! shrink-0 px-2! text-[11px]! opacity-0 group-hover:opacity-100 focus:opacity-100"
                    onClick={() => void call((b) => b.detachDrink(d.id))}
                    title="This drink still counts; its water goes back into the bottle"
                  >
                    Not from bottle
                  </button>
                )}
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
