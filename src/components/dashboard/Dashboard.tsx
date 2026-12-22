import { AnimatePresence, motion } from "motion/react";
import { useRef } from "react";
import { achievementById } from "../../lib/achievements";
import { fmtDayLong, progress } from "../../lib/format";
import { call, collapse, installUpdate, setState, useStore, type Tab } from "../../lib/store";
import { Confetti } from "../ui/Confetti";
import { Droplet } from "../ui/Droplet";
import { BottleIcon, ChevronUp, EyeOffIcon } from "../ui/Icons";
import { Medal } from "../ui/Medal";
import { Segmented } from "../ui/Controls";
import { InsightsTab } from "../insights/InsightsTab";
import { AwardsTab } from "./AwardsTab";
import { SettingsTab } from "./SettingsTab";
import { TodayTab } from "./TodayTab";

const TABS: { value: Tab; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "insights", label: "Insights" },
  { value: "awards", label: "Awards" },
  { value: "settings", label: "Settings" },
];

export function Dashboard() {
  const snap = useStore((s) => s.snapshot);
  const tab = useStore((s) => s.tab);
  const party = useStore((s) => s.partyKey);
  const drag = useRef<{ x: number; y: number } | null>(null);
  if (!snap) return null;

  const hasIsland = snap.capabilities.island;

  // The header doubles as a drag handle on desktop (buttons excluded).
  const onPointerDown = (e: React.PointerEvent) => {
    if (hasIsland && e.button === 0 && !(e.target as HTMLElement).closest("button")) drag.current = { x: e.screenX, y: e.screenY };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (hasIsland && d && e.buttons === 1 && Math.hypot(e.screenX - d.x, e.screenY - d.y) > 4) {
      drag.current = null;
      void call((b) => b.startDragging());
    }
  };

  return (
    <div className="relative flex h-full flex-col">
      <Confetti play={party} />
      <header
        className="flex h-[52px] shrink-0 items-center gap-2.5 pr-3 pl-4"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => (drag.current = null)}
      >
        <Droplet level={progress(snap.today.totalMl, snap.today.goalMl)} size={18} className="text-fg" />
        <div className="leading-tight">
          <div className="text-[14px] font-semibold tracking-[-0.01em]">Minums</div>
          <div className="text-fg-3 text-[11px]">{fmtDayLong(snap.today.day)}</div>
        </div>
        {hasIsland && (
          <div className="ml-auto flex items-center">
            <button
              className="icon-btn"
              onClick={() => void call((b) => b.openStudio())}
              aria-label="Open Bottle Studio"
              title="Bottle Studio"
            >
              <BottleIcon size={15} />
            </button>
            <button
              className="icon-btn"
              onClick={() => void call((b) => b.hideIsland(60))}
              aria-label="Hide island for one hour"
              title="Hide for 1 hour (bring it back from the menu bar / tray)"
            >
              <EyeOffIcon size={15} />
            </button>
            <button className="icon-btn" onClick={collapse} aria-label="Collapse" title="Collapse (Esc)">
              <ChevronUp size={16} />
            </button>
          </div>
        )}
      </header>

      <div className="shrink-0 px-4 pb-3">
        <Segmented label="Section" value={tab} options={TABS} onChange={(t) => setState({ tab: t })} />
      </div>

      <UpdateBanner />

      <div className="scroll relative min-h-0 flex-1 px-4 pb-4">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16 }}
          >
            {tab === "today" && <TodayTab />}
            {tab === "insights" && <InsightsTab />}
            {tab === "awards" && <AwardsTab />}
            {tab === "settings" && <SettingsTab />}
          </motion.div>
        </AnimatePresence>
      </div>

      <ToastLayer />
    </div>
  );
}

function ToastLayer() {
  const toast = useStore((s) => s.toast);
  const meta = toast?.achievement ? achievementById(toast.achievement) : undefined;
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-4 z-20 flex justify-center" aria-live="polite">
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            className="flex items-center gap-2.5 rounded-full py-1.5 pr-4 pl-2 text-[12.5px] font-medium"
            style={{
              background: "var(--island)",
              boxShadow: "inset 0 0 0 1px var(--island-edge), var(--shadow)",
              color: "var(--text)",
            }}
            initial={{ opacity: 0, y: 16, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.95 }}
            transition={{ type: "spring", stiffness: 500, damping: 32 }}
          >
            {meta ? <Medal meta={meta} unlocked size={26} /> : <span className="pl-1.5">💧</span>}
            <span>{meta ? `${toast.text}: ${meta.title}` : toast.text}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function UpdateBanner() {
  const u = useStore((s) => s.update);
  if (u.state !== "available" && u.state !== "downloading" && u.state !== "installing") return null;
  const label =
    u.state === "available"
      ? `Minums ${u.info.version} is available`
      : u.state === "downloading"
        ? `Downloading update${u.pct == null ? "…" : ` ${u.pct}%`}`
        : "Installing — restarting…";
  return (
    <div className="mx-4 mb-3 flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-[12px]" style={{ background: "var(--surface-3)" }} role="status">
      <span aria-hidden>✨</span>
      <span className="flex-1 font-medium">{label}</span>
      {u.state === "available" && (
        <button className="ghost -mr-1.5" onClick={() => void installUpdate()}>
          Install & restart
        </button>
      )}
    </div>
  );
}
