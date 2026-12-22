import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { charmById, isMystery } from "../../charms/catalog";
import { STREAK_MILESTONES, achievementById } from "../../lib/achievements";
import { fmtMl, pct } from "../../lib/format";
import { call, collapse, setState, useStore } from "../../lib/store";
import { Burst } from "../ui/Burst";
import { Droplet } from "../ui/Droplet";
import { CheckIcon, FlameIcon, UndoIcon } from "../ui/Icons";
import { Medal } from "../ui/Medal";

type Step =
  | { kind: "logged" }
  | { kind: "goal" }
  | { kind: "achievement"; id: string }
  | { kind: "challenge"; id: string; title: string }
  | { kind: "charm"; id: string }
  | { kind: "undone" };

const DURATION: Record<Step["kind"], number> = { logged: 2400, goal: 2800, achievement: 2700, challenge: 2400, charm: 3600, undone: 900 };

/** Confirmation after logging, followed by any celebrations it earned. */
export function LoggedView() {
  const logged = useStore((s) => s.logged);
  const loggedKey = useStore((s) => s.loggedKey);

  const steps = useMemo<Step[]>(() => {
    if (!logged) return [];
    return [
      { kind: "logged" },
      ...(logged.goalReached ? [{ kind: "goal" } as Step] : []),
      ...logged.unlocked.map((id) => ({ kind: "achievement", id }) as Step),
      // Several challenges at once: show the first, they're all in Awards.
      ...(logged.challenges ?? []).slice(0, 2).map((c) => ({ kind: "challenge", id: c.id, title: c.title }) as Step),
      ...(logged.charms ?? []).filter((id) => charmById(id)).map((id) => ({ kind: "charm", id }) as Step),
    ];
  }, [logged]);

  const [index, setIndex] = useState(0);
  const [undone, setUndone] = useState(false);
  useEffect(() => {
    setIndex(0);
    setUndone(false);
  }, [loggedKey]);

  const step: Step | undefined = undone ? { kind: "undone" } : steps[index];

  const kind = step?.kind;
  useEffect(() => {
    if (!kind) return;
    const t = window.setTimeout(() => {
      if (kind !== "undone" && index < steps.length - 1) setIndex(index + 1);
      else collapse();
    }, DURATION[kind]);
    return () => window.clearTimeout(t);
  }, [kind, index, steps.length]);

  if (!logged || !step) return null;

  return (
    <div className="relative h-full">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={step.kind === "achievement" || step.kind === "charm" || step.kind === "challenge" ? `${step.kind}-${step.id}` : step.kind}
          className="absolute inset-0 flex items-center gap-3 px-[18px]"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.22 }}
        >
          {step.kind === "logged" && <Poured onUndo={() => setUndone(true)} />}
          {step.kind === "goal" && <GoalReached />}
          {step.kind === "achievement" && <Unlocked id={step.id} />}
          {step.kind === "challenge" && <ChallengeDone title={step.title} />}
          {step.kind === "charm" && <CharmUnlocked id={step.id} />}
          {step.kind === "undone" && (
            <div className="text-fg-2 flex w-full items-center justify-center gap-2 text-[13px]">
              <UndoIcon size={14} /> Removed {logged.drink.amountMl} ml
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function Poured({ onUndo }: { onUndo: () => void }) {
  const logged = useStore((s) => s.logged)!;
  const before = (logged.totalMl - logged.drink.amountMl) / logged.goalMl;
  const after = logged.totalMl / logged.goalMl;
  const [level, setLevel] = useState(before);
  useEffect(() => {
    const t = window.setTimeout(() => setLevel(after), 120);
    return () => window.clearTimeout(t);
  }, [after]);

  return (
    <>
      <motion.div
        initial={{ scale: 0.7, y: -6 }}
        animate={{ scale: [0.7, 1.12, 1], y: 0 }}
        transition={{ duration: 0.55, times: [0, 0.55, 1] }}
        className="relative"
      >
        <Droplet level={level} size={36} flowing tone={after >= 1 ? "done" : "aqua"} className="text-fg" />
        <motion.span
          className="absolute -right-1 -bottom-0.5 grid h-4 w-4 place-items-center rounded-full"
          style={{ background: "var(--mint)", color: "var(--on-accent)" }}
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ delay: 0.35, type: "spring", stiffness: 600, damping: 18 }}
        >
          <CheckIcon size={11} strokeWidth={3} />
        </motion.span>
      </motion.div>
      <div className="min-w-0 flex-1">
        <div className="num text-[19px] leading-6 font-semibold">
          +{fmtMl(logged.drink.amountMl)} <span className="text-fg-3 text-[13px] font-medium">ml</span>
        </div>
        <div className="num text-fg-2 text-[12px]">
          {fmtMl(logged.totalMl)} / {fmtMl(logged.goalMl)} ml · {pct(logged.totalMl, logged.goalMl)}%
        </div>
      </div>
      <button
        className="ghost -mr-2"
        onClick={() => {
          void call((b) => b.undoLast());
          onUndo();
        }}
      >
        <UndoIcon size={13} /> Undo
      </button>
    </>
  );
}

function GoalReached() {
  useEffect(() => setState((s) => ({ rippleKey: s.rippleKey + 1 })), []);
  const logged = useStore((s) => s.logged)!;
  const streak = logged.streak.current;
  const milestone = STREAK_MILESTONES.includes(streak);
  return (
    <>
      <Burst count={18} radius={110} />
      <motion.div
        initial={{ rotate: -20, scale: 0.5 }}
        animate={{ rotate: 0, scale: 1 }}
        transition={{ type: "spring", stiffness: 300, damping: 12 }}
      >
        <Droplet level={1} size={36} flowing tone="done" className="text-fg" />
      </motion.div>
      <div className="min-w-0 flex-1">
        <div className="text-[16px] leading-6 font-semibold">Goal reached! 🎉</div>
        <div className="text-fg-2 flex items-center gap-1 text-[12px]">
          {streak > 1 ? (
            <>
              <FlameIcon size={12} className="text-warm" />
              <span className="num">
                {streak}-day streak{milestone ? " — milestone!" : ""}
              </span>
            </>
          ) : (
            "Beautifully hydrated today."
          )}
        </div>
      </div>
    </>
  );
}

function Unlocked({ id }: { id: string }) {
  const meta = achievementById(id);
  if (!meta) return null;
  return (
    <>
      <motion.div
        initial={{ rotateY: 180, scale: 0.6 }}
        animate={{ rotateY: 0, scale: 1 }}
        transition={{ type: "spring", stiffness: 200, damping: 14 }}
      >
        <Medal meta={meta} unlocked size={46} />
      </motion.div>
      <div className="min-w-0 flex-1">
        <div className="text-aqua text-[11px] font-semibold tracking-[0.06em] uppercase">Achievement unlocked</div>
        <div className="truncate text-[15px] font-semibold">{meta.title}</div>
        <div className="text-fg-2 truncate text-[11.5px]">{meta.description}</div>
      </div>
    </>
  );
}

/** A challenge finished. */
function ChallengeDone({ title }: { title: string }) {
  return (
    <>
      <motion.span
        className="grid h-10 w-10 shrink-0 place-items-center rounded-full"
        style={{ background: "var(--aqua)", color: "var(--on-accent)" }}
        initial={{ scale: 0.4, rotate: -30 }}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ type: "spring", stiffness: 380, damping: 14 }}
      >
        <CheckIcon size={20} strokeWidth={3} />
      </motion.span>
      <div className="min-w-0 flex-1">
        <div className="text-aqua text-[11px] font-semibold tracking-[0.06em] uppercase">Challenge complete</div>
        <div className="truncate text-[15px] font-semibold">{title}</div>
      </div>
    </>
  );
}

/** A charm earned: it swings in on its keyring. The picture is a static asset, so the island never loads 3D. */
function CharmUnlocked({ id }: { id: string }) {
  const def = charmById(id);
  if (!def) return null;
  return (
    <>
      <div className="relative grid h-[52px] w-[52px] shrink-0 place-items-center">
        <Burst count={12} radius={40} />
        <motion.img
          src={`/charms/${def.id}.png`}
          alt=""
          draggable={false}
          className="h-[56px] w-[56px] object-contain"
          style={{ transformOrigin: "50% 6%", filter: `drop-shadow(0 4px 10px color-mix(in srgb, ${def.accent} 55%, transparent))` }}
          initial={{ rotate: -40, scale: 0.5, opacity: 0 }}
          animate={{ rotate: 0, scale: 1, opacity: 1 }}
          transition={{ rotate: { type: "spring", stiffness: 90, damping: 6 }, scale: { type: "spring", stiffness: 300, damping: 14 }, opacity: { duration: 0.2 } }}
        />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-aqua text-[11px] font-semibold tracking-[0.06em] uppercase">{isMystery(def) ? "Mystery charm revealed" : "Charm unlocked"}</div>
        <div className="truncate text-[15px] font-semibold">{def.name}</div>
        <div className="text-fg-2 truncate text-[11.5px]">Try it on your bottle.</div>
      </div>
      <button className="chip h-[28px] shrink-0 text-[12px]" onClick={() => void call((b) => b.openStudio())}>
        Open
      </button>
    </>
  );
}
