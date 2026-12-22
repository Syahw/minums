import { useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AlarmClock,
  BatteryMedium,
  Bell,
  Check,
  ChevronUp,
  Clock,
  EyeOff,
  Flame,
  Maximize2,
  Moon,
  Pause,
  Plus,
  RotateCcw,
  Sun,
  Wifi,
} from "lucide-react";
import {
  ISLAND_STATES,
  SHOWCASE_TABS,
  type IslandStateId,
  type ShowcaseTab,
} from "../data/content";
import { AppleIcon, DropletTrayIcon } from "./Icons";

const SANDBOX_GOAL_ML = 2000;

export function ProductShowcase() {
  const [islandState, setIslandState] = useState<IslandStateId>("reminder");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [loggedMl, setLoggedMl] = useState(1200);
  const [lastLoggedMl, setLastLoggedMl] = useState(200);
  const [drinksCount, setDrinksCount] = useState(4);
  const [customMl, setCustomMl] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [editorText, setEditorText] = useState(
    "Type here, then click +200 ml above — focus never leaves this line!"
  );
  const [editorFocused, setEditorFocused] = useState(false);
  const [activeTab, setActiveTab] = useState<ShowcaseTab["id"]>("today");
  const editorInputRef = useRef<HTMLInputElement | null>(null);

  const currentIsland = ISLAND_STATES.find((s) => s.id === islandState) ?? ISLAND_STATES[0];
  const tab = SHOWCASE_TABS.find((t) => t.id === activeTab) ?? SHOWCASE_TABS[0];
  const progressPct = Math.min(100, Math.round((loggedMl / SANDBOX_GOAL_ML) * 100));
  const isDark = theme === "dark";

  const keepFocusOnMouseDown = (e: React.MouseEvent) => {
    // Mirrors Minums's non-activating floating window: clicking the island never blurs the editor
    if (document.activeElement === editorInputRef.current) {
      e.preventDefault();
    }
  };

  const handleLog = (amount: number, stayOnDashboard = false) => {
    setLastLoggedMl(amount);
    setLoggedMl((prev) => Math.min(3000, prev + amount));
    setDrinksCount((c) => c + 1);
    setStatusMessage(null);
    if (!stayOnDashboard) {
      setIslandState("logged");
    }
  };

  const handleUndo = (stayOnDashboard = false) => {
    setLoggedMl((prev) => Math.max(0, prev - lastLoggedMl));
    setDrinksCount((c) => Math.max(0, c - 1));
    setStatusMessage("Undid last drink");
    if (!stayOnDashboard) {
      setIslandState("reminder");
    }
  };

  const handleCustomDashboardLog = () => {
    const parsed = Number.parseInt(customMl, 10);
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 2000) return;
    handleLog(parsed, true);
    setCustomMl("");
  };

  const handleDismiss = (msg: string) => {
    setStatusMessage(msg);
    setIslandState("compact");
  };

  return (
    <section id="island" className="scroll-mt-20 border-t border-line bg-bg py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        {/* Part 1: Live Interactive Dynamic Island Desktop Sandbox */}
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-[12.5px] font-semibold uppercase tracking-[0.12em] text-aqua">
            Interactive Dynamic Island Sandbox
          </p>
          <h2 className="font-display mt-3 text-3xl font-semibold tracking-[-0.03em] text-fg sm:text-4xl">
            Stay hydrated without leaving your flow.
          </h2>
          <p className="mt-4 text-[15.5px] leading-relaxed text-fg-2">
            Try it right here: click a drink preset, toggle Dark Mode, or type inside the mock
            editor while clicking the reminder—your cursor never loses focus.
          </p>
        </div>

        {/* Island state switcher + Light/Dark Mode toggle */}
        <div className="mt-9 flex flex-wrap items-center justify-center gap-2">
          <div className="inline-flex items-center justify-center sm:gap-1 rounded-full border border-line bg-bg-soft p-1">
            {ISLAND_STATES.map((state) => {
              const selected = state.id === islandState;
              return (
                <button
                  key={state.id}
                  type="button"
                  onMouseDown={keepFocusOnMouseDown}
                  onClick={() => {
                    setStatusMessage(null);
                    setIslandState(state.id);
                  }}
                  className={`relative rounded-full px-2 py-1.5 text-[11.5px] whitespace-nowrap min-[360px]:px-2.5 min-[360px]:text-[12.5px] font-medium transition-colors sm:px-4 sm:text-[13px] ${
                    selected ? "text-white" : "text-fg-2 hover:text-fg"
                  }`}
                >
                  {selected && (
                    <motion.span
                      layoutId="island-state-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                      className="absolute inset-0 rounded-full bg-ink-btn shadow-sm"
                    />
                  )}
                  <span className="relative z-10">{state.label}</span>
                </button>
              );
            })}
          </div>

          <div
            role="group"
            aria-label="Desktop appearance"
            className="inline-flex items-center rounded-full border border-line bg-bg-soft p-1"
          >
            <button
              type="button"
              onMouseDown={keepFocusOnMouseDown}
              onClick={() => setTheme("light")}
              aria-pressed={!isDark}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium transition-all ${
                !isDark ? "bg-white text-fg shadow-xs" : "text-fg-3 hover:text-fg"
              }`}
            >
              <Sun className="h-3.5 w-3.5" />
              <span>Light</span>
            </button>
            <button
              type="button"
              onMouseDown={keepFocusOnMouseDown}
              onClick={() => setTheme("dark")}
              aria-pressed={isDark}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium transition-all ${
                isDark ? "bg-ink-btn text-white shadow-xs" : "text-fg-3 hover:text-fg"
              }`}
            >
              <Moon className="h-3.5 w-3.5" />
              <span>Dark</span>
            </button>
          </div>
        </div>

        {/* Interactive Desktop Stage */}
        <div className="app-frame mx-auto mt-5 max-w-4xl overflow-hidden rounded-[24px]">
          {/* macOS Menu Bar */}
          <div
            className={`flex h-8 items-center justify-between border-b px-4 text-[11.5px] font-medium backdrop-blur-md transition-colors duration-300 ${
              isDark
                ? "border-white/10 bg-[#101827]/90 text-slate-200"
                : "border-black/[0.06] bg-white/85 text-fg"
            }`}
          >
            <div className="flex items-center gap-4">
              <AppleIcon className="h-3.5 w-3.5" />
              <span className="font-semibold">Code</span>
              <span className="hidden opacity-55 sm:inline">File</span>
              <span className="hidden opacity-55 sm:inline">Edit</span>
              <span className="hidden opacity-55 sm:inline">Selection</span>
              <span className="hidden opacity-55 sm:inline">View</span>
            </div>
            <div className="flex items-center gap-3">
              <span title="Minums menu bar extra" className="inline-flex items-center text-aqua">
                <DropletTrayIcon className="h-3.5 w-3.5" />
              </span>
              <Wifi className="h-3.5 w-3.5 opacity-75" />
              <BatteryMedium className="h-4 w-4 opacity-75" />
              <span className="tabular text-[11px] opacity-80">Wed Dec 16 &nbsp; 15:00</span>
            </div>
          </div>

          {/* Desktop Wallpaper + Live Floating Island + Focus-Safe Editor */}
          <div
            className={`relative flex min-h-[340px] flex-col items-center justify-between gap-6 px-4 pt-5 pb-7 transition-colors duration-300 sm:min-h-[380px] sm:px-8 sm:pt-6 sm:pb-8 ${
              isDark ? "desktop-stage-dark" : "pastel-stage-soft"
            }`}
          >
            {/* Interactive Live Island Pill */}
            <div className="relative z-20 flex w-full justify-center">
              <AnimatePresence mode="wait">
                {islandState === "compact" && (
                  <motion.div
                    key="compact"
                    initial={{ opacity: 0, scale: 0.94, y: -6 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96, y: -4 }}
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className={`relative flex items-center gap-3.5 overflow-hidden rounded-full py-2 pr-2.5 pl-4 transition-colors ${
                      isDark
                        ? "bg-[#151e2e]/95 text-white shadow-[0_20px_40px_-10px_rgba(0,0,0,0.6)] ring-1 ring-white/12"
                        : "bg-white/95 text-fg shadow-[0_18px_36px_-10px_rgba(15,23,42,0.16)] ring-1 ring-black/[0.06]"
                    }`}
                  >
                    <button
                      type="button"
                      onMouseDown={keepFocusOnMouseDown}
                      onClick={() => setIslandState("reminder")}
                      title="Click to expand reminder"
                      className="inline-flex items-center gap-2.5 text-left"
                    >
                      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-aqua/15 text-aqua">
                        <DropletTrayIcon className="h-3.5 w-3.5" />
                      </span>
                      <span className="tabular text-[14px]">
                        <strong className="font-semibold">{loggedMl.toLocaleString()}</strong>{" "}
                        <span className={isDark ? "text-slate-400" : "text-fg-3"}>
                          / {SANDBOX_GOAL_ML.toLocaleString()} ml
                        </span>
                      </span>
                    </button>
                    <span
                      className={`inline-flex items-center gap-1 text-[12px] ${
                        isDark ? "text-slate-400" : "text-fg-3"
                      }`}
                    >
                      <Clock className="h-3.5 w-3.5" />
                      <span>{statusMessage ?? "45m"}</span>
                    </span>
                    <button
                      type="button"
                      onMouseDown={keepFocusOnMouseDown}
                      onClick={() => handleLog(200)}
                      aria-label="Quick log 200 ml"
                      title="Log +200 ml"
                      className="btn-primary h-8 w-8 p-0 text-white"
                    >
                      <Plus className="h-4 w-4" strokeWidth={2.5} />
                    </button>
                    <div
                      className={`pointer-events-none absolute inset-x-4 bottom-0.5 h-[3px] overflow-hidden rounded-full ${
                        isDark ? "bg-white/10" : "bg-black/[0.06]"
                      }`}
                    >
                      <motion.div
                        className="h-full rounded-full bg-gradient-to-r from-[#2563eb] to-[#0aa5e0]"
                        animate={{ width: `${progressPct}%` }}
                        transition={{ type: "spring", stiffness: 260, damping: 28 }}
                      />
                    </div>
                  </motion.div>
                )}

                {islandState === "reminder" && (
                  <motion.div
                    key="reminder"
                    initial={{ opacity: 0, scale: 0.94, y: -8 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96, y: -4 }}
                    transition={{ type: "spring", stiffness: 380, damping: 30 }}
                    className={`w-full max-w-[390px] rounded-[26px] p-4 sm:p-5 ${
                      isDark
                        ? "bg-[#151e2e]/95 text-white shadow-[0_22px_48px_-12px_rgba(0,0,0,0.65)] ring-1 ring-white/12"
                        : "bg-white/95 text-fg shadow-[0_22px_44px_-12px_rgba(15,23,42,0.18)] ring-1 ring-black/[0.06]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-aqua/15 text-aqua">
                          <DropletTrayIcon className="h-5 w-5" />
                        </span>
                        <div>
                          <p className="text-[14.5px] font-semibold leading-tight">
                            Hey, time to hydrate!
                          </p>
                          <p
                            className={`tabular mt-0.5 text-[12.5px] ${
                              isDark ? "text-slate-400" : "text-fg-2"
                            }`}
                          >
                            {loggedMl.toLocaleString()} of {SANDBOX_GOAL_ML.toLocaleString()} ml
                            today · try 200 ml
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onMouseDown={keepFocusOnMouseDown}
                        onClick={() => setIslandState("today")}
                        title="Open full dashboard"
                        aria-label="Open full dashboard"
                        className={`rounded-lg p-1.5 transition-colors ${
                          isDark
                            ? "text-slate-400 hover:bg-white/10 hover:text-white"
                            : "text-fg-3 hover:bg-black/[0.05] hover:text-fg"
                        }`}
                      >
                        <Maximize2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="mt-3.5 flex items-center gap-2.5">
                      <div
                        className={`h-1.5 flex-1 overflow-hidden rounded-full ${
                          isDark ? "bg-white/10" : "bg-black/[0.07]"
                        }`}
                      >
                        <motion.div
                          className="h-full rounded-full bg-gradient-to-r from-[#2563eb] to-[#0aa5e0]"
                          animate={{ width: `${progressPct}%` }}
                          transition={{ type: "spring", stiffness: 260, damping: 28 }}
                        />
                      </div>
                      <span
                        className={`tabular text-[12px] font-medium ${
                          isDark ? "text-slate-400" : "text-fg-3"
                        }`}
                      >
                        {progressPct}%
                      </span>
                    </div>

                    <div className="mt-3.5 grid grid-cols-3 gap-2">
                      {[100, 200, 300].map((amt) => {
                        const primary = amt === 200;
                        return (
                          <button
                            key={amt}
                            type="button"
                            onMouseDown={keepFocusOnMouseDown}
                            onClick={() => handleLog(amt)}
                            className={`rounded-full py-2 text-[13px] font-semibold transition-transform active:scale-95 ${
                              primary
                                ? "btn-primary text-white"
                                : isDark
                                  ? "border border-white/12 bg-white/[0.06] text-slate-100 hover:bg-white/[0.12]"
                                  : "border border-black/[0.08] bg-bg-soft text-fg hover:bg-surface-3"
                            }`}
                          >
                            +{amt} <span className="font-normal opacity-80">ml</span>
                          </button>
                        );
                      })}
                    </div>

                    <div
                      className={`mt-3.5 flex items-center gap-4 text-[12px] ${
                        isDark ? "text-slate-400" : "text-fg-2"
                      }`}
                    >
                      <button
                        type="button"
                        onMouseDown={keepFocusOnMouseDown}
                        onClick={() => handleDismiss("Snoozed 10m")}
                        className="inline-flex items-center gap-1.5 transition-colors hover:text-aqua"
                      >
                        <AlarmClock className="h-3.5 w-3.5" />
                        <span>Snooze 10m</span>
                      </button>
                      <button
                        type="button"
                        onMouseDown={keepFocusOnMouseDown}
                        onClick={() => handleDismiss("Dismissed")}
                        className="inline-flex items-center gap-1.5 transition-colors hover:text-aqua"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>Already drank</span>
                      </button>
                    </div>
                  </motion.div>
                )}

                {islandState === "logged" && (
                  <motion.div
                    key="logged"
                    initial={{ opacity: 0, scale: 0.94, y: -6 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96, y: -4 }}
                    transition={{ type: "spring", stiffness: 420, damping: 30 }}
                    className={`flex w-full max-w-[360px] items-center justify-between gap-3 rounded-[22px] px-4 py-3 ${
                      isDark
                        ? "bg-[#151e2e]/95 text-white shadow-[0_20px_42px_-12px_rgba(0,0,0,0.6)] ring-1 ring-white/12"
                        : "bg-white/95 text-fg shadow-[0_18px_36px_-10px_rgba(15,23,42,0.16)] ring-1 ring-black/[0.06]"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-mint text-white">
                        <Check className="h-4 w-4" strokeWidth={2.8} />
                      </span>
                      <div>
                        <p className="text-[13.5px] font-semibold">
                          +{lastLoggedMl} ml logged!
                        </p>
                        <p
                          className={`tabular text-[12px] ${
                            isDark ? "text-slate-400" : "text-fg-2"
                          }`}
                        >
                          {loggedMl.toLocaleString()} / {SANDBOX_GOAL_ML.toLocaleString()} ml (
                          {progressPct}%)
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onMouseDown={keepFocusOnMouseDown}
                        onClick={() => handleUndo(false)}
                        className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[12px] font-medium transition-colors ${
                          isDark
                            ? "border border-white/15 bg-white/[0.06] text-slate-200 hover:bg-white/[0.12]"
                            : "border border-black/[0.1] bg-bg-soft text-fg hover:bg-surface-3"
                        }`}
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Undo</span>
                      </button>
                      <button
                        type="button"
                        onMouseDown={keepFocusOnMouseDown}
                        onClick={() => setIslandState("compact")}
                        className={`rounded-full px-2.5 py-1.5 text-[12px] font-medium ${
                          isDark ? "text-slate-400 hover:text-white" : "text-fg-3 hover:text-fg"
                        }`}
                      >
                        Done
                      </button>
                    </div>
                  </motion.div>
                )}

                {islandState === "today" && (
                  <motion.div
                    key="today"
                    initial={{ opacity: 0, scale: 0.95, y: -8 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96, y: -4 }}
                    transition={{ type: "spring", stiffness: 360, damping: 32 }}
                    className={`w-full max-w-[356px] rounded-[26px] p-4 transition-colors duration-300 ${
                      isDark
                        ? "bg-[#141b27]/96 text-slate-100 shadow-[0_24px_54px_-14px_rgba(0,0,0,0.72)] ring-1 ring-white/12"
                        : "bg-white/98 text-fg shadow-[0_22px_48px_-14px_rgba(15,23,42,0.18)] ring-1 ring-black/[0.07]"
                    }`}
                  >
                    {/* Header */}
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-aqua/15 text-aqua">
                          <DropletTrayIcon className="h-4 w-4" />
                        </span>
                        <div>
                          <p className="text-[13.5px] font-semibold leading-tight">Minums</p>
                          <p
                            className={`text-[11px] leading-tight ${
                              isDark ? "text-slate-400" : "text-fg-3"
                            }`}
                          >
                            Wednesday, December 16
                          </p>
                        </div>
                      </div>
                      <div
                        className={`flex items-center gap-1.5 ${
                          isDark ? "text-slate-400" : "text-fg-3"
                        }`}
                      >
                        <span className="inline-flex h-6 w-6 items-center justify-center rounded-md">
                          <EyeOff className="h-3.5 w-3.5" />
                        </span>
                        <button
                          type="button"
                          onMouseDown={keepFocusOnMouseDown}
                          onClick={() => setIslandState("compact")}
                          title="Collapse to compact pill"
                          aria-label="Collapse dashboard to compact pill"
                          className={`inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
                            isDark
                              ? "hover:bg-white/10 hover:text-white"
                              : "hover:bg-black/[0.05] hover:text-fg"
                          }`}
                        >
                          <ChevronUp className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Segmented tabs */}
                    <div
                      className={`mt-3 grid grid-cols-4 rounded-xl p-0.5 text-center text-[11.5px] font-medium ${
                        isDark ? "bg-white/[0.06]" : "bg-[#eef1f5]"
                      }`}
                    >
                      {["Today", "Insights", "Awards", "Settings"].map((label, idx) => (
                        <span
                          key={label}
                          className={`rounded-[9px] py-1 ${
                            idx === 0
                              ? isDark
                                ? "bg-[#232f44] text-white shadow-xs"
                                : "bg-white text-fg shadow-xs"
                              : isDark
                                ? "text-slate-400"
                                : "text-fg-2"
                          }`}
                        >
                          {label}
                        </span>
                      ))}
                    </div>

                    {/* Animated Water Glass + Live Daily Total */}
                    <div className="mt-4 flex items-center gap-4 px-1">
                      <svg
                        viewBox="0 0 74 96"
                        className="h-[88px] w-[68px] shrink-0"
                        aria-hidden="true"
                      >
                        <defs>
                          <clipPath id="sandbox-glass-clip">
                            <path d="M9 8 L65 8 L58 84 C57.6 88 54.8 90 51 90 L23 90 C19.2 90 16.4 88 16 84 Z" />
                          </clipPath>
                          <linearGradient id="sandbox-water-grad" x1="0" x2="0" y1="0" y2="1">
                            <stop offset="0%" stopColor="#6ce3fc" />
                            <stop offset="100%" stopColor="#2f9df5" />
                          </linearGradient>
                        </defs>
                        <path
                          d="M9 8 L65 8 L58 84 C57.6 88 54.8 90 51 90 L23 90 C19.2 90 16.4 88 16 84 Z"
                          fill={isDark ? "rgba(255,255,255,0.06)" : "#f3f6fa"}
                          stroke={isDark ? "rgba(255,255,255,0.18)" : "rgba(15,23,42,0.14)"}
                          strokeWidth="1.5"
                        />
                        <g clipPath="url(#sandbox-glass-clip)">
                          <motion.rect
                            x="6"
                            width="62"
                            height="88"
                            fill="url(#sandbox-water-grad)"
                            animate={{ y: 90 - Math.max(8, (progressPct / 100) * 78) }}
                            transition={{ type: "spring", stiffness: 200, damping: 24 }}
                          />
                        </g>
                        <line x1="2" y1="14" x2="8" y2="14" stroke="#38bdf8" strokeWidth="1.6" />
                      </svg>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-1 tabular">
                          <span className="font-display text-[32px] leading-none font-bold tracking-[-0.03em]">
                            {loggedMl.toLocaleString()}
                          </span>
                          <span className={`text-[13px] ${isDark ? "text-slate-400" : "text-fg-3"}`}>
                            ml
                          </span>
                        </div>
                        <p
                          className={`mt-1 text-[12px] ${isDark ? "text-slate-400" : "text-fg-2"}`}
                        >
                          of {SANDBOX_GOAL_ML.toLocaleString()} ml daily goal
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11.5px]">
                          <span
                            className={`tabular rounded-full px-2 py-0.5 font-semibold ${
                              isDark
                                ? "bg-sky-500/20 text-sky-300"
                                : "bg-[#dff4fe] text-[#0284c7]"
                            }`}
                          >
                            {progressPct}%
                          </span>
                          <span className={`tabular ${isDark ? "text-slate-400" : "text-fg-2"}`}>
                            {Math.max(0, SANDBOX_GOAL_ML - loggedMl).toLocaleString()} ml to go
                          </span>
                        </div>
                        <p
                          className={`mt-1.5 inline-flex items-center gap-1 text-[11.5px] ${
                            isDark ? "text-slate-300" : "text-fg-2"
                          }`}
                        >
                          <Flame className="h-3.5 w-3.5 text-amber-500" />
                          <span>13-day streak</span>
                        </p>
                      </div>
                    </div>

                    {/* Working Quick-Log & Custom Controls */}
                    <div className="mt-4 flex items-center gap-1.5">
                      {[100, 200, 300].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onMouseDown={keepFocusOnMouseDown}
                          onClick={() => handleLog(amt, true)}
                          className={`tabular rounded-full px-2.5 py-1.5 text-[12px] font-semibold transition-all active:scale-95 ${
                            isDark
                              ? "border border-white/10 bg-white/[0.06] text-slate-100 hover:bg-white/[0.12]"
                              : "border border-black/[0.08] bg-bg-soft text-fg hover:bg-surface-3"
                          }`}
                        >
                          +{amt}
                        </button>
                      ))}
                      <div
                        className={`flex min-w-0 flex-1 items-center gap-1 rounded-full border py-0.5 pr-0.5 pl-2.5 ${
                          isDark
                            ? "border-white/10 bg-white/[0.05]"
                            : "border-black/[0.08] bg-bg-soft"
                        }`}
                      >
                        <input
                          type="number"
                          inputMode="numeric"
                          min={10}
                          max={2000}
                          placeholder="Custom"
                          value={customMl}
                          onChange={(e) => setCustomMl(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") handleCustomDashboardLog();
                          }}
                          className="w-full min-w-0 bg-transparent text-[11.5px] outline-none placeholder:opacity-55"
                        />
                        <button
                          type="button"
                          onClick={handleCustomDashboardLog}
                          aria-label="Log custom ml"
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-aqua text-white transition-transform active:scale-90"
                        >
                          <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
                        </button>
                      </div>
                    </div>

                    {/* Next Reminder Strip */}
                    <div
                      className={`mt-3 flex items-center justify-between rounded-2xl border px-3 py-2 text-[11.5px] ${
                        isDark
                          ? "border-white/10 bg-white/[0.04] text-slate-300"
                          : "border-black/[0.06] bg-bg-soft/75 text-fg-2"
                      }`}
                    >
                      <span className="inline-flex items-center gap-2">
                        <Bell className="h-3.5 w-3.5 opacity-70" />
                        <span>
                          Next reminder <strong className={isDark ? "text-white" : "text-fg"}>in 45 min</strong> · 16:15
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1 opacity-70">
                        <Pause className="h-3 w-3" /> 1h
                      </span>
                    </div>

                    {/* On-Pace Timeline Card */}
                    <div
                      className={`mt-2.5 rounded-2xl border p-3 ${
                        isDark
                          ? "border-white/10 bg-white/[0.04]"
                          : "border-black/[0.06] bg-bg-soft/65"
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold">Timeline</span>
                        <span className={isDark ? "text-slate-400" : "text-fg-3"}>
                          <span className="font-bold text-aqua">—</span> you &nbsp; --- on pace
                        </span>
                      </div>
                      <svg viewBox="0 0 280 56" className="mt-2 h-14 w-full" aria-hidden="true">
                        <line
                          x1="8"
                          y1="10"
                          x2="272"
                          y2="10"
                          stroke={isDark ? "rgba(255,255,255,0.1)" : "rgba(15,23,42,0.08)"}
                          strokeWidth="1"
                        />
                        <line
                          x1="8"
                          y1="48"
                          x2="272"
                          y2="12"
                          stroke={isDark ? "rgba(148,163,184,0.45)" : "rgba(100,116,139,0.45)"}
                          strokeDasharray="3 3"
                          strokeWidth="1.2"
                        />
                        <polyline
                          fill="none"
                          stroke="#0aa5e0"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          points={`8,48 72,40 130,31 174,${Math.max(10, 48 - (progressPct / 100) * 38)}`}
                        />
                        <circle
                          cx="174"
                          cy={Math.max(10, 48 - (progressPct / 100) * 38)}
                          r="4"
                          fill={isDark ? "#141b27" : "#ffffff"}
                          stroke="#0aa5e0"
                          strokeWidth="2"
                        />
                      </svg>
                    </div>

                    {/* 7-Day Streak Rings + Today's Drinks */}
                    <div
                      className={`mt-2.5 flex items-center justify-between rounded-2xl border px-3 py-2.5 ${
                        isDark
                          ? "border-white/10 bg-white/[0.04]"
                          : "border-black/[0.06] bg-bg-soft/65"
                      }`}
                    >
                      <div>
                        <p className="inline-flex items-center gap-1 text-[13px] font-bold">
                          <Flame className="h-3.5 w-3.5 text-amber-500" /> 13
                        </p>
                        <p className={`text-[10px] ${isDark ? "text-slate-400" : "text-fg-3"}`}>
                          day streak
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {["T", "F", "S", "S", "M", "T", "W"].map((day, idx) => {
                          const todayRing = idx === 6;
                          return (
                            <div key={`${day}-${idx}`} className="flex flex-col items-center gap-0.5">
                              <span
                                className={`flex h-5 w-5 items-center justify-center rounded-full border-2 ${
                                  todayRing
                                    ? progressPct >= 100
                                      ? "border-mint"
                                      : "border-aqua border-t-transparent"
                                    : "border-[#0d9488]"
                                }`}
                              >
                                {!todayRing || progressPct >= 100 ? (
                                  <span className="h-1.5 w-1.5 rounded-full bg-[#0d9488]" />
                                ) : null}
                              </span>
                              <span
                                className={`text-[9.5px] font-medium ${
                                  todayRing
                                    ? "text-aqua"
                                    : isDark
                                      ? "text-slate-400"
                                      : "text-fg-3"
                                }`}
                              >
                                {day}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div
                      className={`mt-2.5 flex items-center justify-between px-1 text-[11.5px] ${
                        isDark ? "text-slate-300" : "text-fg-2"
                      }`}
                    >
                      <span className="tabular font-medium">Today&apos;s drinks · {drinksCount}</span>
                      <button
                        type="button"
                        onMouseDown={keepFocusOnMouseDown}
                        onClick={() => handleUndo(true)}
                        className="inline-flex items-center gap-1 font-medium transition-colors hover:text-aqua"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Undo last</span>
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Focus-Safe Mock Editor Window underneath the Island */}
            {islandState !== "today" && (
              <div
                className={`relative z-10 w-full max-w-2xl rounded-2xl border p-4 transition-colors duration-300 sm:p-5 ${
                  isDark
                    ? "border-white/10 bg-[#0f172a]/75 text-slate-200"
                    : "border-black/[0.06] bg-white/80 text-fg"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
                    <span
                      className={`ml-2 font-mono text-[11.5px] ${
                        isDark ? "text-slate-400" : "text-fg-3"
                      }`}
                    >
                      notes.md — Active editor
                    </span>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                      editorFocused
                        ? "bg-mint/15 text-mint"
                        : isDark
                          ? "bg-white/[0.07] text-slate-400"
                          : "bg-black/[0.04] text-fg-3"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        editorFocused ? "bg-mint" : "bg-current opacity-50"
                      }`}
                    />
                    {editorFocused ? "Cursor focused — click island above!" : "Click line to test focus"}
                  </span>
                </div>

                <label htmlFor="focus-sandbox-input" className="sr-only">
                  Test typing while clicking the Minums island
                </label>
                <input
                  id="focus-sandbox-input"
                  ref={editorInputRef}
                  type="text"
                  value={editorText}
                  onChange={(e) => setEditorText(e.target.value)}
                  onFocus={() => setEditorFocused(true)}
                  onBlur={() => setEditorFocused(false)}
                  className={`mt-3 w-full rounded-xl border px-3 py-2.5 font-mono text-[12.5px] outline-none transition-colors ${
                    isDark
                      ? "border-white/10 bg-black/25 text-slate-100 focus:border-aqua/60"
                      : "border-black/[0.07] bg-bg-soft/80 text-fg focus:border-aqua/60 focus:bg-white"
                  }`}
                />
              </div>
            )}
          </div>

          <div className="flex flex-col items-start justify-between gap-2 border-t border-line bg-white px-5 py-4 sm:flex-row sm:items-center sm:px-6">
            <div>
              <p className="text-[13.5px] font-semibold text-fg">{currentIsland.caption}</p>
              <p className="mt-0.5 text-[13px] text-fg-2">{currentIsland.detail}</p>
            </div>
            <span className="shrink-0 rounded-full border border-line bg-bg-soft px-3 py-1 text-[11.5px] font-medium text-fg-3">
              {isDark ? "Dark Mode active" : "Light Mode active"} · Non-activating window
            </span>
          </div>
        </div>

        {/* Part 2: Today, Insights & Awards Showcase */}
        <div className="mt-24 flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="max-w-xl">
            <p className="text-[12.5px] font-semibold uppercase tracking-[0.12em] text-aqua">
              Inside the Dashboard
            </p>
            <h2 className="font-display mt-3 text-3xl font-semibold tracking-[-0.03em] text-fg sm:text-4xl">
              Small when you work. Deep when you look.
            </h2>
          </div>

          <div
            role="tablist"
            aria-label="Dashboard views"
            className="inline-flex self-start rounded-full border border-line bg-bg-soft p-1 md:self-auto"
          >
            {SHOWCASE_TABS.map((item) => {
              const selected = item.id === activeTab;
              return (
                <button
                  key={item.id}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  onClick={() => setActiveTab(item.id)}
                  className={`relative rounded-full px-4 py-1.5 text-[13px] font-medium transition-colors ${
                    selected ? "text-fg" : "text-fg-3 hover:text-fg-2"
                  }`}
                >
                  {selected && (
                    <motion.span
                      layoutId="showcase-tab-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                      className="absolute inset-0 rounded-full bg-white shadow-sm ring-1 ring-black/[0.06]"
                    />
                  )}
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-10 grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-5">
            <AnimatePresence mode="wait">
              <motion.div
                key={tab.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.25 }}
              >
                <p className="text-[12.5px] font-medium text-fg-3">{tab.eyebrow}</p>
                <h3 className="font-display mt-2 text-2xl font-semibold tracking-[-0.025em] text-fg sm:text-[28px]">
                  {tab.title}
                </h3>
                <p className="mt-4 text-[15px] leading-relaxed text-fg-2">{tab.description}</p>

                <ul className="mt-7 space-y-3.5">
                  {tab.bullets.map((bullet) => (
                    <li key={bullet} className="flex items-start gap-3 text-[14px] text-fg-2">
                      <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-aqua/12 text-aqua">
                        <Check className="h-3 w-3" strokeWidth={2.5} />
                      </span>
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="lg:col-span-7">
            <div className="pastel-stage-soft relative overflow-hidden rounded-[24px] border border-line p-5 sm:p-10">
              <AnimatePresence mode="wait">
                <motion.div
                  key={tab.id}
                  initial={{ opacity: 0, scale: 0.97, y: 8 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.98, y: -6 }}
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                  className="relative z-10 flex items-center justify-center gap-3 sm:gap-5"
                >
                  <img
                    src={tab.primaryImage}
                    alt={tab.primaryAlt}
                    width={895}
                    height={1303}
                    className={`h-auto select-none drop-shadow-[0_20px_38px_rgba(15,23,42,0.14)] ${
                      tab.secondaryImage ? "w-[48%] max-w-[285px]" : "w-full max-w-[325px]"
                    }`}
                  />
                  {tab.secondaryImage && (
                    <img
                      src={tab.secondaryImage}
                      alt={tab.secondaryAlt ?? ""}
                      width={895}
                      height={1303}
                      className="h-auto w-[48%] max-w-[285px] select-none drop-shadow-[0_20px_38px_rgba(15,23,42,0.14)]"
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
