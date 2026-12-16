import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDown, Droplets, Eye, Palette, Sparkles, Sticker } from "lucide-react";
import {
  HeroBottle3D,
  type HeroBottleId,
  type HeroCharmId,
  type HeroFinishId,
} from "./HeroBottle3D";
import { detectVisitorOs, type ReleaseDownloads } from "../hooks/useLatestRelease";
import { AppleIcon, WindowsIcon } from "./Icons";

interface HeroProps {
  release: ReleaseDownloads;
}

const BOTTLES: { id: HeroBottleId; name: string; wordmark: string; capacity: string }[] = [
  { id: "trail", name: "Trail", wordmark: "Trail", capacity: "750 ml" },
  { id: "summit", name: "Summit", wordmark: "Minums", capacity: "1,000 ml" },
  { id: "carafe", name: "Carafe", wordmark: "Carafe", capacity: "500 ml" },
];

const SWATCHES = [
  { color: "#55ddf2", name: "Minums Aqua" },
  { color: "#ff8fa3", name: "Bubblegum" },
  { color: "#b59cf0", name: "Lilac" },
  { color: "#ff7a59", name: "Coral" },
  { color: "#74b4a8", name: "Sage" },
  { color: "#f5f3ee", name: "Cloud" },
  { color: "#1d2633", name: "Midnight" },
];

const FINISHES: { id: HeroFinishId; label: string }[] = [
  { id: "soft-touch", label: "Soft-touch" },
  { id: "glossy", label: "Glossy" },
  { id: "frosted", label: "Frosted" },
  { id: "steel", label: "Steel" },
];

const DOCK_CHARMS: { id: HeroCharmId; name: string; image: string }[] = [
  { id: "droplet", name: "Droplet", image: "/images/charms/droplet.png" },
  { id: "bow", name: "Satin Bow", image: "/images/charms/bow.png" },
  { id: "teddy", name: "Teddy", image: "/images/charms/teddy.png" },
  { id: "berry", name: "Berry", image: "/images/charms/berry.png" },
  { id: "beads", name: "Beads", image: "/images/charms/beads.png" },
];

export function Hero({ release }: HeroProps) {
  const os = useMemo(() => detectVisitorOs(), []);
  const [bottleId, setBottleId] = useState<HeroBottleId>("summit");
  const [color, setColor] = useState("#55ddf2");
  const [finish, setFinish] = useState<HeroFinishId>("soft-touch");
  const [showStickers, setShowStickers] = useState(true);
  const [charms, setCharms] = useState<HeroCharmId[]>(["droplet", "bow"]);
  const [peekWater, setPeekWater] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const currentBottle = BOTTLES.find((b) => b.id === bottleId) ?? BOTTLES[1];
  const primaryHref = os === "windows" ? release.winExe : release.macArm;
  const primaryLabel = os === "windows" ? "Download for Windows" : "Download for macOS";

  const toggleCharm = (id: HeroCharmId) => {
    setCharms((prev) => {
      if (prev.includes(id)) return prev.filter((c) => c !== id);
      if (prev.length >= 3) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  return (
    <section className="pastel-hero-bg relative flex min-h-[100svh] flex-col justify-between overflow-hidden pt-20 pb-6 sm:pt-22 sm:pb-8">
      {/* Subtle top tagline pill */}
      <div className="relative z-20 mx-auto flex max-w-6xl flex-col items-center px-5 pt-2 text-center sm:px-8">
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45 }}
          className="glass-pill inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-[12px] font-medium text-fg-2"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-aqua" />
          <span className="tabular font-semibold text-fg">v{release.version}</span>
          <span className="text-fg-3">·</span>
          <span>Dynamic Island hydration companion</span>
          <span className="hidden text-fg-3 sm:inline">·</span>
          <span className="hidden sm:inline">macOS &amp; Windows</span>
        </motion.div>
      </div>

      {/* Center Stage: Giant White Playful Wordmark BEHIND Interactive 3D Bottle */}
      <div className="relative mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-4 sm:px-8">
        {/* Giant white display wordmark behind the bottle */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center pb-8 select-none"
        >
          <AnimatePresence mode="wait">
            <motion.span
              key={currentBottle.wordmark}
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.03 }}
              transition={{ duration: 0.3 }}
              className="font-playful text-[21vw] leading-none font-bold tracking-[-0.04em] text-white/90 sm:text-[18vw] lg:text-[210px]"
              style={{ textShadow: "0 10px 36px rgba(135, 110, 125, 0.08)" }}
            >
              {currentBottle.wordmark}
            </motion.span>
          </AnimatePresence>
        </div>

        {/* Live Interactive Three.js Bottle */}
        <div className="relative z-10 h-[54svh] min-h-[380px] w-full max-w-[480px] sm:h-[62svh] sm:max-w-[540px]">
          <HeroBottle3D
            bottleId={bottleId}
            color={color}
            finish={finish}
            showStickers={showStickers}
            charms={charms}
            peekWater={peekWater}
          />
        </div>

        {/* Right Floating Vertical Customiser Pill (LEGODT Tumccu signature) */}
        <div className="absolute right-3 top-[52%] z-30 -translate-y-1/2 sm:right-8">
          <div className="relative flex items-center">
            {/* Expandable Colour & Finish Popover */}
            <AnimatePresence>
              {paletteOpen && (
                <motion.div
                  initial={{ opacity: 0, x: 10, scale: 0.96 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  exit={{ opacity: 0, x: 8, scale: 0.96 }}
                  transition={{ duration: 0.18 }}
                  className="glass-pill mr-2.5 w-[210px] rounded-2xl p-3.5"
                >
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-fg-3">
                    Colour
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {SWATCHES.map((s) => {
                      const active = s.color.toLowerCase() === color.toLowerCase();
                      return (
                        <button
                          key={s.color}
                          type="button"
                          onClick={() => setColor(s.color)}
                          title={s.name}
                          aria-label={s.name}
                          style={{ backgroundColor: s.color }}
                          className={`h-6 w-6 rounded-full border-2 border-white transition-transform hover:scale-110 ${
                            active ? "ring-2 ring-fg" : "ring-1 ring-black/10"
                          }`}
                        />
                      );
                    })}
                  </div>
                  <p className="mt-3 text-[11px] font-semibold uppercase tracking-wider text-fg-3">
                    Finish
                  </p>
                  <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                    {FINISHES.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setFinish(f.id)}
                        className={`rounded-lg px-2 py-1 text-[11.5px] font-medium transition-colors ${
                          finish === f.id
                            ? "bg-ink-btn text-white"
                            : "bg-black/[0.04] text-fg-2 hover:bg-black/[0.08]"
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Vertical pill dock */}
            <div
              className="glass-pill flex flex-col items-center gap-2 rounded-full px-2 py-2.5"
              aria-label="Customise 3D hero bottle"
            >
              {/* Colour & finish button */}
              <button
                type="button"
                onClick={() => setPaletteOpen((v) => !v)}
                title="Colours & finishes"
                aria-label="Choose bottle colour and finish"
                className="relative flex h-8 w-8 items-center justify-center rounded-full border-2 border-white shadow-sm ring-1 ring-black/15 transition-transform hover:scale-105"
                style={{ backgroundColor: color }}
              >
                <Palette className="h-3.5 w-3.5 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]" />
              </button>

              {/* Stickers toggle */}
              <button
                type="button"
                onClick={() => setShowStickers((v) => !v)}
                title={showStickers ? "Hide stickers" : "Add stickers"}
                aria-pressed={showStickers}
                className={`flex h-8 w-8 items-center justify-center rounded-full transition-all ${
                  showStickers
                    ? "bg-ink-btn text-white shadow-sm"
                    : "bg-white/80 text-fg-2 hover:bg-white"
                }`}
              >
                <Sticker className="h-4 w-4" />
              </button>

              {/* Water peek toggle */}
              <button
                type="button"
                onClick={() => setPeekWater((v) => !v)}
                title={peekWater ? "Opaque shell" : "Peek water inside"}
                aria-pressed={peekWater}
                className={`flex h-8 w-8 items-center justify-center rounded-full transition-all ${
                  peekWater
                    ? "bg-aqua text-white shadow-sm"
                    : "bg-white/80 text-fg-2 hover:bg-white"
                }`}
              >
                {peekWater ? <Droplets className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>

              <div className="my-0.5 h-px w-5 bg-black/10" />

              {/* Charm toggles using real Minums charm icons */}
              {DOCK_CHARMS.map((c) => {
                const equipped = charms.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => toggleCharm(c.id)}
                    title={`${equipped ? "Remove" : "Attach"} ${c.name} charm`}
                    aria-pressed={equipped}
                    className={`flex h-8 w-8 items-center justify-center rounded-full transition-all hover:scale-105 ${
                      equipped
                        ? "bg-white ring-2 ring-aqua shadow-sm"
                        : "bg-white/55 opacity-65 hover:opacity-100"
                    }`}
                  >
                    <img
                      src={c.image}
                      alt={c.name}
                      width={22}
                      height={22}
                      className="h-[22px] w-[22px] object-contain"
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Floating Bar: Bottle Switcher (left), Drag hint (center), Download CTA (right) */}
      <div className="relative z-20 mx-auto w-full max-w-6xl px-4 sm:px-8">
        <div className="flex flex-col items-center justify-between gap-3 sm:flex-row sm:items-end">
          {/* Bottom-left: Bottle selector dock */}
          <div
            role="tablist"
            aria-label="Choose bottle model"
            className="glass-pill inline-flex items-center gap-1 rounded-2xl p-1.5"
          >
            {BOTTLES.map((b) => {
              const active = b.id === bottleId;
              return (
                <button
                  key={b.id}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => setBottleId(b.id)}
                  className={`flex items-center gap-2 rounded-xl px-3 py-1.5 text-left transition-all ${
                    active
                      ? "bg-white text-fg shadow-sm ring-1 ring-black/[0.06]"
                      : "text-fg-2 hover:bg-white/50 hover:text-fg"
                  }`}
                >
                  <span
                    className={`inline-block rounded-[4px] transition-colors ${
                      b.id === "carafe" ? "h-4 w-2.5" : b.id === "trail" ? "h-4.5 w-2" : "h-5 w-2.5"
                    } ${active ? "bg-aqua" : "bg-fg-3/45"}`}
                  />
                  <span>
                    <span className="block text-[12px] leading-tight font-semibold">{b.name}</span>
                    <span className="tabular block text-[10px] leading-tight text-fg-3">
                      {b.capacity}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          {/* Center subtle interactive cue */}
          <div className="hidden items-center gap-1.5 text-[12px] font-medium text-fg-2/80 lg:flex">
            <Sparkles className="h-3.5 w-3.5 text-aqua" />
            <span>Drag bottle to spin · Customise colours &amp; charms on the right</span>
          </div>

          {/* Bottom-right: Black Pill Download CTA */}
          <div className="flex items-center gap-2">
            <a href={primaryHref} className="btn-ink h-11 px-5 text-[13.5px]">
              {os === "windows" ? (
                <WindowsIcon className="h-4 w-4" />
              ) : (
                <AppleIcon className="h-4 w-4" />
              )}
              <span>{primaryLabel}</span>
            </a>
            <a
              href="#island"
              aria-label="Explore Minums features"
              className="glass-pill inline-flex h-11 w-11 items-center justify-center rounded-full text-fg-2 transition-colors hover:text-fg"
            >
              <ArrowDown className="h-4 w-4" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
