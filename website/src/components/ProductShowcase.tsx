import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BatteryMedium, Check, Wifi } from "lucide-react";
import {
  ISLAND_STATES,
  SHOWCASE_TABS,
  type IslandStateId,
  type ShowcaseTab,
} from "../data/content";
import { AppleIcon, DropletTrayIcon } from "./Icons";

export function ProductShowcase() {
  const [islandState, setIslandState] = useState<IslandStateId>("reminder");
  const [activeTab, setActiveTab] = useState<ShowcaseTab["id"]>("today");

  const currentIsland = ISLAND_STATES.find((s) => s.id === islandState) ?? ISLAND_STATES[0];
  const tab = SHOWCASE_TABS.find((t) => t.id === activeTab) ?? SHOWCASE_TABS[0];

  return (
    <section id="island" className="scroll-mt-20 border-t border-line bg-bg py-24 sm:py-32">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        {/* Part 1: Interactive Light-Mode Dynamic Island Desktop Preview */}
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-[12.5px] font-semibold uppercase tracking-[0.12em] text-aqua">
            Dynamic Island Companion
          </p>
          <h2 className="font-display mt-3 text-3xl font-semibold tracking-[-0.03em] text-fg sm:text-4xl">
            Stay hydrated without leaving your flow.
          </h2>
          <p className="mt-4 text-[15.5px] leading-relaxed text-fg-2">
            Minums lives quietly at the top of your screen, expands gently when it&apos;s time to
            sip without stealing keyboard focus, and folds right back away.
          </p>
        </div>

        {/* Island state switcher */}
        <div className="mt-10 flex flex-wrap items-center justify-center gap-1.5">
          {ISLAND_STATES.map((state) => {
            const selected = state.id === islandState;
            return (
              <button
                key={state.id}
                type="button"
                onClick={() => setIslandState(state.id)}
                className={`relative rounded-full px-4 py-1.5 text-[13px] font-medium transition-colors ${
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

        {/* Light-Mode macOS Desktop Stage */}
        <div className="app-frame mx-auto mt-5 max-w-4xl overflow-hidden rounded-[24px]">
          <div className="flex h-8 items-center justify-between border-b border-black/[0.06] bg-white/80 px-4 text-[11.5px] font-medium text-fg backdrop-blur-md">
            <div className="flex items-center gap-4">
              <AppleIcon className="h-3.5 w-3.5 text-fg" />
              <span className="font-semibold">Finder</span>
              <span className="hidden text-fg-3 sm:inline">File</span>
              <span className="hidden text-fg-3 sm:inline">Edit</span>
              <span className="hidden text-fg-3 sm:inline">View</span>
              <span className="hidden text-fg-3 sm:inline">Window</span>
            </div>
            <div className="flex items-center gap-3 text-fg-2">
              <span title="Minums menu bar extra" className="inline-flex items-center text-aqua">
                <DropletTrayIcon className="h-3.5 w-3.5" />
              </span>
              <Wifi className="h-3.5 w-3.5" />
              <BatteryMedium className="h-4 w-4" />
              <span className="tabular text-[11px]">Wed Dec 16 &nbsp; 15:00</span>
            </div>
          </div>

          <div className="pastel-stage-soft relative flex min-h-[290px] flex-col items-center justify-start px-4 pt-5 pb-10 transition-all duration-300 sm:min-h-[340px] sm:pt-6">
            {/* Subtle light mock document window behind the island */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-8 bottom-6 top-16 mx-auto hidden max-w-3xl rounded-xl border border-black/[0.05] bg-white/65 p-5 sm:block"
            >
              <div className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-black/10" />
                <span className="h-2.5 w-2.5 rounded-full bg-black/10" />
                <span className="h-2.5 w-2.5 rounded-full bg-black/10" />
              </div>
              <div className="mt-6 space-y-2.5 opacity-35">
                <div className="h-2 w-40 rounded bg-slate-400/50" />
                <div className="h-2 w-64 rounded bg-slate-400/35" />
                <div className="h-2 w-52 rounded bg-slate-400/25" />
                <div className="mt-5 h-2 w-48 rounded bg-slate-400/30" />
                <div className="h-2 w-72 rounded bg-slate-400/20" />
              </div>
            </div>

            <div className="relative z-10 flex w-full justify-center">
              <AnimatePresence mode="wait">
                <motion.div
                  key={currentIsland.id}
                  initial={{ opacity: 0, scale: 0.94, y: -8 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96, y: -4 }}
                  transition={{ type: "spring", stiffness: 380, damping: 32 }}
                  className="flex justify-center"
                >
                  <img
                    src={currentIsland.image}
                    alt={`Minums ${currentIsland.label} — ${currentIsland.caption}`}
                    width={currentIsland.width}
                    height={currentIsland.height}
                    style={{ width: `min(100%, ${currentIsland.displayWidth}px)` }}
                    className="h-auto select-none drop-shadow-[0_18px_36px_rgba(15,23,42,0.14)]"
                  />
                </motion.div>
              </AnimatePresence>
            </div>
          </div>

          <div className="flex flex-col items-start justify-between gap-2 border-t border-line bg-white px-5 py-4 sm:flex-row sm:items-center sm:px-6">
            <div>
              <p className="text-[13.5px] font-semibold text-fg">{currentIsland.caption}</p>
              <p className="mt-0.5 text-[13px] text-fg-2">{currentIsland.detail}</p>
            </div>
            <span className="shrink-0 rounded-full border border-line bg-bg-soft px-3 py-1 text-[11.5px] font-medium text-fg-3">
              Light Mode · Dark Mode included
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

        <div className="mt-10 grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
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
            <div className="pastel-stage-soft relative overflow-hidden rounded-[24px] border border-line p-6 sm:p-10">
              <AnimatePresence mode="wait">
                <motion.div
                  key={tab.id}
                  initial={{ opacity: 0, scale: 0.97, y: 8 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.98, y: -6 }}
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                  className="relative z-10 flex items-center justify-center gap-5"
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
                      className="hidden h-auto w-[48%] max-w-[285px] select-none drop-shadow-[0_20px_38px_rgba(15,23,42,0.14)] sm:block"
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
