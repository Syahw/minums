import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Sparkles } from "lucide-react";
import { CHARM_SHOWCASE, STUDIO_MODES, type StudioMode } from "../data/content";

const RARITY_STYLES: Record<string, string> = {
  Common: "text-fg-2 border-black/[0.08] bg-bg-soft",
  Rare: "text-[#0891c7] border-[#0891c7]/20 bg-[#e7f8fd]",
  Epic: "text-[#7c3aed] border-[#7c3aed]/20 bg-[#f3eeff]",
  Legendary: "text-[#d97706] border-[#d97706]/25 bg-[#fff4e6]",
  Free: "text-[#0d9488] border-[#0d9488]/20 bg-[#e8f9f3]",
};

export function BottleStudio() {
  const [modeId, setModeId] = useState<StudioMode["id"]>("style");
  const mode = STUDIO_MODES.find((m) => m.id === modeId) ?? STUDIO_MODES[0];

  return (
    <section id="bottle-studio" className="scroll-mt-20 border-t border-line bg-bg py-24 sm:py-32">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <p className="text-[12.5px] font-semibold uppercase tracking-[0.12em] text-aqua">
              Bottle Studio
            </p>
            <h2 className="font-display mt-3 text-3xl font-semibold tracking-[-0.03em] text-fg sm:text-4xl">
              Your real bottle, styled and hanging in 3D.
            </h2>
            <p className="mt-4 text-[15.5px] leading-relaxed text-fg-2">
              Pick one of three built-in bottles (Trail, Summit, Carafe), import any{" "}
              <code className="rounded bg-surface-3 px-1.5 py-0.5 font-mono text-[13px] text-fg">
                .glb
              </code>{" "}
              model, or scan your own. Drinks you log empty the bottle in real time—tap Refill
              when you top up, or mark a drink as not from your bottle.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Bottle Studio modes"
            className="inline-flex self-start rounded-full border border-line bg-bg-soft p-1 lg:self-auto"
          >
            {STUDIO_MODES.map((item) => {
              const selected = item.id === modeId;
              return (
                <button
                  key={item.id}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  onClick={() => setModeId(item.id)}
                  className={`relative rounded-full px-4 py-1.5 text-[13px] font-medium transition-colors ${
                    selected ? "text-fg" : "text-fg-3 hover:text-fg-2"
                  }`}
                >
                  {selected && (
                    <motion.span
                      layoutId="studio-mode-pill"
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

        {/* Light-mode native window frame displaying real 2x Bottle Studio captures */}
        <div className="app-frame mt-10 overflow-hidden rounded-[24px]">
          <div className="flex h-9 items-center justify-between border-b border-black/[0.06] bg-[#f4f6f9] px-4">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-black/15" />
              <span className="h-2.5 w-2.5 rounded-full bg-black/15" />
              <span className="h-2.5 w-2.5 rounded-full bg-black/15" />
            </div>
            <span className="text-[11.5px] font-medium text-fg-3">
              Minums — Bottle Studio · {mode.label}
            </span>
            <span className="w-10" aria-hidden="true" />
          </div>

          <div className="relative aspect-[16/10] w-full bg-[#f6f7f9]">
            <AnimatePresence mode="wait">
              <motion.img
                key={mode.id}
                src={mode.image}
                alt={mode.alt}
                width={1920}
                height={1200}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.24 }}
                className="h-full w-full object-cover"
              />
            </AnimatePresence>
          </div>

          <div className="grid gap-6 border-t border-line bg-white p-6 sm:p-8 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-5">
              <h3 className="font-display text-xl font-semibold tracking-[-0.02em] text-fg">
                {mode.title}
              </h3>
              <p className="mt-2 text-[14px] leading-relaxed text-fg-2">{mode.description}</p>
            </div>
            <ul className="space-y-2.5 lg:col-span-7">
              {mode.highlights.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-[13.5px] text-fg-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-aqua" strokeWidth={2.2} />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Real 3D Charm Catalog Strip */}
        <div className="mt-16">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div>
              <div className="inline-flex items-center gap-2 text-[12.5px] font-semibold text-aqua">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Collectible 3D Charms</span>
              </div>
              <h3 className="font-display mt-1.5 text-xl font-semibold tracking-[-0.02em] text-fg sm:text-2xl">
                Earned by hydrating. Never sold.
              </h3>
            </div>
            <p className="max-w-md text-[13.5px] text-fg-2">
              11 earnable charms across streaks, challenges, and seasonal events—plus 4 free
              accessories available from day one.
            </p>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
            {CHARM_SHOWCASE.map((charm) => (
              <div
                key={charm.id}
                className="surface-card flex flex-col items-center rounded-2xl px-3.5 py-4 text-center transition-all hover:-translate-y-0.5 hover:shadow-md"
              >
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-bg-soft">
                  <img
                    src={charm.image}
                    alt={`${charm.name} 3D charm`}
                    width={64}
                    height={64}
                    loading="lazy"
                    className="h-13 w-13 object-contain drop-shadow-[0_6px_10px_rgba(15,23,42,0.14)]"
                  />
                </div>
                <span className="mt-2.5 text-[13.5px] font-semibold text-fg">{charm.name}</span>
                <span className="mt-0.5 text-[11.5px] text-fg-3">{charm.rule}</span>
                <span
                  className={`mt-2.5 rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${
                    RARITY_STYLES[charm.rarity]
                  }`}
                >
                  {charm.rarity}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
