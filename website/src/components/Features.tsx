import {
  Clock,
  Cpu,
  Database,
  Focus,
  Monitor,
  Moon,
  MousePointerClick,
  RefreshCw,
  ShieldCheck,
  Undo2,
} from "lucide-react";

export function Features() {
  return (
    <section id="features" className="scroll-mt-20 border-t border-line bg-bg-soft py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="max-w-2xl">
          <p className="text-[12.5px] font-semibold uppercase tracking-[0.12em] text-aqua">
            Thoughtful Desktop Craft
          </p>
          <h2 className="font-display mt-3 text-3xl font-semibold tracking-[-0.03em] text-fg sm:text-4xl">
            A calm companion, not notification spam.
          </h2>
          <p className="mt-4 text-[15.5px] leading-relaxed text-fg-2">
            Built natively with Tauri 2 and Rust so it stays light on memory and CPU while behaving
            like a first-class citizen on macOS and Windows.
          </p>
        </div>

        {/* Asymmetric Bento Grid */}
        <div className="mt-12 grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Card 1: Smart Rhythm / Active Hours (Wide) */}
          <div className="surface-card flex flex-col justify-between rounded-[22px] p-6 sm:p-7 lg:col-span-7">
            <div>
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#fff4e6] text-[#d97706]">
                <Clock className="h-[18px] w-[18px]" strokeWidth={1.9} />
              </div>
              <h3 className="font-display mt-4 text-[18px] font-semibold tracking-[-0.015em] text-fg">
                Reminders that read the room
              </h3>
              <p className="mt-2 max-w-xl text-[14px] leading-relaxed text-fg-2">
                Never fires outside active hours or during quiet time. Detects when you step away
                and won&apos;t ambush you with a backlog when you wake your laptop.
              </p>
            </div>

            {/* Micro-UI Active Window Bar */}
            <div className="mt-6 rounded-2xl border border-line bg-bg-soft p-3.5">
              <div className="flex items-center justify-between gap-2 text-[11px] font-medium whitespace-nowrap text-fg-3">
                <span className="inline-flex items-center gap-1">
                  <Moon className="h-3 w-3" /> Quiet hours
                </span>
                <span className="tabular font-semibold text-fg-2">09:00 – 21:00 active</span>
                <span className="hidden sm:inline">Away-aware</span>
              </div>
              <div className="mt-2.5 flex h-7 items-center gap-1.5 rounded-full bg-white p-1 ring-1 ring-black/[0.06]">
                <div className="flex h-full flex-[2] items-center justify-center rounded-full bg-surface-3 text-[10.5px] font-medium text-fg-3">
                  Quiet
                </div>
                <div className="flex h-full flex-[5] items-center justify-center whitespace-nowrap rounded-full bg-gradient-to-r from-[#55ddf2] to-[#0aa5e0] text-[11px] font-semibold text-white shadow-xs">
                  <span className="hidden sm:inline">Gentle nudges every&nbsp;</span>
                  <span className="sm:hidden">Nudge every&nbsp;</span>45m
                </div>
                <div className="flex h-full flex-[2] items-center justify-center rounded-full bg-surface-3 text-[10.5px] font-medium text-fg-3">
                  Sleep
                </div>
              </div>
            </div>
          </div>

          {/* Card 2: Native Rust + Tauri 2 Craft */}
          <div className="surface-card flex flex-col justify-between rounded-[22px] p-6 sm:p-7 lg:col-span-5">
            <div>
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#e7f8fd] text-[#0891c7]">
                <Cpu className="h-[18px] w-[18px]" strokeWidth={1.9} />
              </div>
              <h3 className="font-display mt-4 text-[18px] font-semibold tracking-[-0.015em] text-fg">
                Light on battery &amp; RAM
              </h3>
              <p className="mt-2 text-[14px] leading-relaxed text-fg-2">
                No 3D WebGL scene is mounted while the island is compact. Your 3D bottle renders
                only when the dashboard or Bottle Studio is open.
              </p>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-line bg-bg-soft px-3.5 py-2.5">
                <p className="tabular font-display text-[15px] font-bold text-fg">0% GPU</p>
                <p className="text-[11.5px] text-fg-3">When compact pill</p>
              </div>
              <div className="rounded-xl border border-line bg-bg-soft px-3.5 py-2.5">
                <p className="font-display text-[15px] font-bold text-fg">Rust + Tauri 2</p>
                <p className="text-[11.5px] text-fg-3">Native desktop shell</p>
              </div>
            </div>
          </div>

          {/* Card 3: One-click logging & Undo */}
          <div className="surface-card flex flex-col justify-between rounded-[22px] p-6 sm:p-7 lg:col-span-5">
            <div>
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#eef4ff] text-[#2563eb]">
                <MousePointerClick className="h-[18px] w-[18px]" strokeWidth={1.9} />
              </div>
              <h3 className="font-display mt-4 text-[18px] font-semibold tracking-[-0.015em] text-fg">
                One click to log, instant Undo
              </h3>
              <p className="mt-2 text-[14px] leading-relaxed text-fg-2">
                Tap <strong className="font-semibold text-fg">+</strong> on the compact pill to log
                your usual glass. No window switching, no forms, and one-tap Undo for misclicks.
              </p>
            </div>

            <div className="mt-6 flex items-center justify-between gap-2 rounded-2xl border border-line bg-bg-soft px-3 py-3 whitespace-nowrap sm:px-4">
              <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
                <span className="inline-flex h-7 items-center rounded-full bg-gradient-to-b from-[#1b9ee6] to-[#1d6ee8] px-3 text-[12px] font-semibold text-white">
                  +200 ml
                </span>
                <span className="tabular text-[12.5px] font-medium text-fg-2">
                  1,400<span className="hidden min-[360px]:inline"> / 2,000</span> ml
                </span>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2.5 py-1 text-[11.5px] font-medium text-fg-2">
                <Undo2 className="h-3 w-3" />
                Undo
              </span>
            </div>
          </div>

          {/* Card 4: Multi-display + Never Steals Focus (Wide) */}
          <div className="surface-card flex flex-col justify-between rounded-[22px] p-6 sm:p-7 lg:col-span-7">
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#f3eeff] text-[#7c3aed]">
                  <Focus className="h-[18px] w-[18px]" strokeWidth={1.9} />
                </span>
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#e8f9f3] text-[#0d9488]">
                  <Monitor className="h-[18px] w-[18px]" strokeWidth={1.9} />
                </span>
              </div>
              <h3 className="font-display mt-4 text-[18px] font-semibold tracking-[-0.015em] text-fg">
                Lives where you put it—never steals focus
              </h3>
              <p className="mt-2 max-w-xl text-[14px] leading-relaxed text-fg-2">
                Drag the island anywhere and Minums remembers its position per display. Near the
                bottom edge it expands upward, and reminders never pull keyboard focus from your
                editor or terminal.
              </p>
            </div>

            <div className="mt-6 flex flex-wrap gap-2">
              {[
                "Non-activating floating window",
                "Per-display position memory",
                "Bottom-edge upward expansion",
                "macOS menu bar & Windows tray",
              ].map((pill) => (
                <span
                  key={pill}
                  className="rounded-full border border-line bg-bg-soft px-3 py-1 text-[12px] font-medium text-fg-2"
                >
                  {pill}
                </span>
              ))}
            </div>
          </div>

          {/* Card 5: Offline & Private */}
          <div className="surface-card flex items-start gap-4 rounded-[22px] p-6 lg:col-span-6">
            <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ffeef4] text-[#db2777]">
              <ShieldCheck className="h-[18px] w-[18px]" strokeWidth={1.9} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-[16.5px] font-semibold tracking-[-0.015em] text-fg">
                  Offline and private by default
                </h3>
                <span className="inline-flex items-center gap-1 rounded-full bg-bg-soft px-2 py-0.5 font-mono text-[11px] text-fg-3 ring-1 ring-black/[0.06]">
                  <Database className="h-3 w-3" /> SQLite
                </span>
              </div>
              <p className="mt-1.5 text-[14px] leading-relaxed text-fg-2">
                No account, no cloud, no telemetry. Your drink logs, streaks, and bottle designs
                stay in a local SQLite database on your machine.
              </p>
            </div>
          </div>

          {/* Card 6: Signed Updates */}
          <div className="surface-card flex items-start gap-4 rounded-[22px] p-6 lg:col-span-6">
            <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#eef4ff] text-[#2563eb]">
              <RefreshCw className="h-[18px] w-[18px]" strokeWidth={1.9} />
            </div>
            <div>
              <h3 className="font-display text-[16.5px] font-semibold tracking-[-0.015em] text-fg">
                Signed, effortless updates
              </h3>
              <p className="mt-1.5 text-[14px] leading-relaxed text-fg-2">
                Optional automatic checks against GitHub Releases verify the maintainer&apos;s
                cryptographic signature before installing and relaunching.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
