import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight, Check, Sparkles } from "lucide-react";
import {
  CHARM_SHOWCASE,
  STUDIO_MODES,
  type CharmCategory,
  type StudioMode,
} from "../data/content";
import type { HeroCharmId } from "./heroBottle";

interface BottleStudioProps {
  onTryCharm?: (id: HeroCharmId) => void;
}

const TRYABLE_HERO_CHARMS = new Set<HeroCharmId>(["droplet", "bow", "teddy", "berry", "beads"]);

const RARITY_STYLES: Record<string, string> = {
  Common: "text-fg-2 border-black/[0.08] bg-bg-soft",
  Rare: "text-[#0891c7] border-[#0891c7]/20 bg-[#e7f8fd]",
  Epic: "text-[#7c3aed] border-[#7c3aed]/20 bg-[#f3eeff]",
  Legendary: "text-[#d97706] border-[#d97706]/25 bg-[#fff4e6]",
  Free: "text-[#0d9488] border-[#0d9488]/20 bg-[#e8f9f3]",
};

const CARD_RARITY_ACCENT: Record<string, string> = {
  Legendary:
    "border border-amber-400/35 bg-gradient-to-b from-[#fffdf7] to-[#fff7e6]/80 hover:border-amber-400/60",
  Epic: "border border-violet-400/25 bg-gradient-to-b from-white to-[#f8f4ff]/75 hover:border-violet-400/50",
};

const CHARM_FILTERS: { id: "all" | CharmCategory; label: string }[] = [
  { id: "all", label: "All (15)" },
  { id: "streak", label: "Streaks" },
  { id: "challenge", label: "Challenges" },
  { id: "seasonal", label: "Seasonal" },
  { id: "free", label: "Free" },
];

export function BottleStudio({ onTryCharm }: BottleStudioProps) {
  const [modeId, setModeId] = useState<StudioMode["id"]>("style");
  const [charmFilter, setCharmFilter] = useState<"all" | CharmCategory>("all");
  const mode = STUDIO_MODES.find((m) => m.id === modeId) ?? STUDIO_MODES[0];

  const visibleCharms = useMemo(() => {
    if (charmFilter === "all") return CHARM_SHOWCASE;
    return CHARM_SHOWCASE.filter((c) => c.category === charmFilter);
  }, [charmFilter]);

  return (
    <section id="bottle-studio" className="scroll-mt-20 border-t border-line bg-bg py-20 sm:py-28">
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
                  className={`relative rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-colors sm:px-4 sm:text-[13px] ${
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
            <span className="truncate px-2 text-[11.5px] font-medium text-fg-3">
              <span className="hidden sm:inline">Minums — </span>Bottle Studio · {mode.label}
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

        {/* Filterable 3D Charm Catalog */}
        <div className="mt-16">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <div className="inline-flex items-center gap-2 text-[12.5px] font-semibold text-aqua">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Collectible 3D Charms</span>
              </div>
              <h3 className="font-display mt-1.5 text-xl font-semibold tracking-[-0.02em] text-fg sm:text-2xl">
                Earned by hydrating. Never sold.
              </h3>
              <p className="mt-1.5 max-w-lg text-[13.5px] text-fg-2">
                11 earnable charms across streaks, challenges, and seasonal events—plus 4 free
                accessories available from day one.
              </p>
            </div>

            {/* Category filter pills (scrollable on narrow phones) */}
            <div
              role="tablist"
              aria-label="Filter charms by unlock category"
              className="flex max-w-full items-center gap-1 overflow-x-auto rounded-full border border-line bg-bg-soft p-1"
            >
              {CHARM_FILTERS.map((f) => {
                const active = charmFilter === f.id;
                return (
                  <button
                    key={f.id}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    onClick={() => setCharmFilter(f.id)}
                    className={`shrink-0 rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-colors ${
                      active
                        ? "bg-white text-fg shadow-xs ring-1 ring-black/[0.06]"
                        : "text-fg-3 hover:text-fg"
                    }`}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sky Friends Collection Callout */}
          <div className="mt-5 flex flex-col items-start justify-between gap-3 rounded-2xl border border-amber-400/25 bg-gradient-to-r from-[#fffdf7] via-white to-[#f0fbff] px-4 py-3.5 sm:flex-row sm:items-center sm:px-5">
            <div className="flex items-center gap-3">
              <div className="flex shrink-0 -space-x-2">
                {["cloudy", "little_sun", "starry"].map((id) => (
                  <img
                    key={id}
                    src={`/images/charms/${id}.png`}
                    alt=""
                    width={28}
                    height={28}
                    className="h-7 w-7 rounded-full border border-white bg-bg-soft object-contain p-0.5 shadow-xs"
                  />
                ))}
              </div>
              <p className="text-[13px] text-fg-2">
                <strong className="font-semibold text-fg">Sky Friends collection:</strong> Collect
                Cloudy, Little Sun, and Starry to unlock the Legendary{" "}
                <strong className="font-semibold text-amber-700">Rainbow</strong> charm.
              </p>
            </div>
            <img
              src="/images/charms/rainbow.png"
              alt="Rainbow Legendary charm"
              width={32}
              height={32}
              className="hidden h-8 w-8 shrink-0 object-contain drop-shadow-xs sm:block"
            />
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
            {visibleCharms.map((charm) => {
              const canTryIn3D = TRYABLE_HERO_CHARMS.has(charm.id as HeroCharmId) && Boolean(onTryCharm);
              const accentClass = CARD_RARITY_ACCENT[charm.rarity] ?? "surface-card";

              return (
                <div
                  key={charm.id}
                  className={`${accentClass} flex flex-col items-center justify-between rounded-2xl px-3.5 py-4 text-center transition-all hover:-translate-y-0.5 hover:shadow-md`}
                >
                  <div className="flex flex-col items-center">
                    <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-bg-soft/90">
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
                  </div>

                  <div className="mt-2.5 flex flex-col items-center gap-1.5">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${
                        RARITY_STYLES[charm.rarity]
                      }`}
                    >
                      {charm.rarity}
                    </span>

                    {canTryIn3D && (
                      <button
                        type="button"
                        onClick={() => onTryCharm?.(charm.id as HeroCharmId)}
                        className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-aqua transition-colors hover:text-blue"
                      >
                        <span>Try in 3D</span>
                        <ArrowUpRight className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
