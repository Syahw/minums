import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowDown,
  Check,
  Clock,
  Dices,
  Droplets,
  Eye,
  Palette,
  Plus,
  Sparkles,
  Sticker,
} from "lucide-react";
import type { HeroBottleId, HeroCharmId, HeroFinishId } from "./heroBottle";
import { detectVisitorOs, type ReleaseDownloads } from "../hooks/useLatestRelease";
import { AppleIcon, DropletTrayIcon, WindowsIcon } from "./Icons";

const HeroBottle3D = lazy(() => import("./HeroBottle3D"));

interface HeroProps {
  release: ReleaseDownloads;
  externalCharmRequest?: { id: HeroCharmId; seq: number } | null;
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

interface LookPreset {
  id: string;
  label: string;
  bottleId: HeroBottleId;
  color: string;
  finish: HeroFinishId;
  charms: HeroCharmId[];
  peekWater: boolean;
  dot: string;
}

const LOOK_PRESETS: LookPreset[] = [
  {
    id: "aqua",
    label: "Minums Aqua",
    bottleId: "summit",
    color: "#55ddf2",
    finish: "soft-touch",
    charms: ["droplet", "bow"],
    peekWater: false,
    dot: "#55ddf2",
  },
  {
    id: "berry",
    label: "Berry Y2K",
    bottleId: "trail",
    color: "#ff8fa3",
    finish: "glossy",
    charms: ["berry", "beads"],
    peekWater: true,
    dot: "#ff8fa3",
  },
  {
    id: "matcha",
    label: "Matcha Studio",
    bottleId: "carafe",
    color: "#74b4a8",
    finish: "frosted",
    charms: ["teddy", "droplet"],
    peekWater: true,
    dot: "#74b4a8",
  },
];

const DAILY_GOAL_ML = 2000;

export function Hero({ release, externalCharmRequest }: HeroProps) {
  const os = useMemo(() => detectVisitorOs(), []);
  const [bottleId, setBottleId] = useState<HeroBottleId>("summit");
  const [color, setColor] = useState("#55ddf2");
  const [finish, setFinish] = useState<HeroFinishId>("soft-touch");
  const [showStickers, setShowStickers] = useState(true);
  const [charms, setCharms] = useState<HeroCharmId[]>(["droplet", "bow"]);
  const [peekWater, setPeekWater] = useState(true);
  const [paletteOpen, setPaletteOpen] = useState(false);

  // Connected live mini Dynamic Island state
  const [loggedMl, setLoggedMl] = useState(1200);
  const [justLogged, setJustLogged] = useState(false);

  const currentBottle = BOTTLES.find((b) => b.id === bottleId) ?? BOTTLES[1];
  const primaryHref = os === "windows" ? release.winExe : release.macArm;
  const primaryLabel = os === "windows" ? "Download for Windows" : "Download for macOS";
  const progressPct = Math.min(100, Math.round((loggedMl / DAILY_GOAL_ML) * 100));
  const waterFill = Math.max(0.15, Math.min(0.95, loggedMl / DAILY_GOAL_ML));

  // Equip charm when triggered from the Charm Catalog below
  useEffect(() => {
    if (!externalCharmRequest) return;
    setCharms((prev) => {
      if (prev.includes(externalCharmRequest.id)) return prev;
      if (prev.length >= 3) return [...prev.slice(1), externalCharmRequest.id];
      return [...prev, externalCharmRequest.id];
    });
  }, [externalCharmRequest]);

  const toggleCharm = (id: HeroCharmId) => {
    setCharms((prev) => {
      if (prev.includes(id)) return prev.filter((c) => c !== id);
      if (prev.length >= 3) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  const handleQuickLog = () => {
    setPeekWater(true);
    setLoggedMl((prev) => (prev >= DAILY_GOAL_ML ? 400 : Math.min(DAILY_GOAL_ML, prev + 200)));
    setJustLogged(true);
    window.setTimeout(() => setJustLogged(false), 1100);
  };

  const applyPreset = (preset: LookPreset) => {
    setBottleId(preset.bottleId);
    setColor(preset.color);
    setFinish(preset.finish);
    setCharms(preset.charms);
    setPeekWater(preset.peekWater);
    setPaletteOpen(false);
  };

  const handleShuffle = () => {
    const pick = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)];
    const nextBottle = pick(BOTTLES).id;
    const nextColor = pick(SWATCHES).color;
    const nextFinish = pick(FINISHES).id;
    const shuffledCharms = [...DOCK_CHARMS]
      .sort(() => Math.random() - 0.5)
      .slice(0, 2)
      .map((c) => c.id);
    setBottleId(nextBottle);
    setColor(nextColor);
    setFinish(nextFinish);
    setCharms(shuffledCharms);
    setPeekWater(nextBottle !== "summit" || Math.random() > 0.35);
    setPaletteOpen(false);
  };

  return (
    <section
      id="top"
      className="pastel-hero-bg relative flex min-h-[100svh] flex-col justify-between overflow-hidden pt-20 pb-7 sm:pt-24 sm:pb-9"
    >
      {/* Main Hero Grid: Clarity + CTA on Left, Interactive 3D Bottle + Live Island on Right */}
      <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 sm:px-8">
        <div className="grid grid-cols-1 items-center gap-7 sm:gap-8 lg:grid-cols-12 lg:gap-6">
          {/* Left Column: Real H1, Value Prop, Primary CTAs, Trust Strip */}
          <div className="flex flex-col items-center text-center lg:col-span-6 lg:items-start lg:text-left">
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4 }}
              className="glass-pill inline-flex flex-wrap items-center justify-center gap-2 rounded-full px-3.5 py-1 text-[12px] font-medium text-fg-2"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-aqua" />
              <span className="tabular font-semibold text-fg">v{release.version}</span>
              <span className="text-fg-3">·</span>
              <span>Free &amp; open source</span>
              <span className="hidden text-fg-3 sm:inline">·</span>
              <span className="hidden sm:inline">macOS &amp; Windows</span>
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.05 }}
              className="font-display mt-5 max-w-xl text-[36px] leading-[1.08] font-bold tracking-[-0.035em] text-fg sm:text-[48px] lg:text-[54px]"
            >
              A Dynamic Island that{" "}
              <span className="bg-gradient-to-r from-[#0891c7] via-[#0aa5e0] to-[#2563eb] bg-clip-text text-transparent">
                keeps you hydrated.
              </span>
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.1 }}
              className="mt-4 max-w-lg text-[15.5px] leading-relaxed text-fg-2 sm:text-[16.5px]"
            >
              Lives quietly at the top of your screen, nudges you to sip without stealing keyboard
              focus, and opens into a 3D Bottle Studio with collectible charms and on-device
              scanning.
            </motion.p>

            {/* Primary & Secondary CTAs */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.15 }}
              className="mt-6 flex flex-wrap items-center justify-center gap-2 sm:gap-2.5 lg:justify-start"
            >
              <a href={primaryHref} className="btn-ink h-11 px-4 text-[14px] whitespace-nowrap sm:px-5">
                {os === "windows" ? (
                  <WindowsIcon className="h-4 w-4" />
                ) : (
                  <AppleIcon className="h-4 w-4" />
                )}
                <span>{primaryLabel}</span>
              </a>
              <a href="#island" className="btn-secondary h-11 px-4 text-[14px] whitespace-nowrap sm:px-5">
                <span>
                  Try <span className="hidden sm:inline">live island</span>
                  <span className="sm:hidden">it live</span>
                </span>
                <ArrowDown className="h-3.5 w-3.5 text-fg-2" />
              </a>
            </motion.div>

            {/* Quiet Trust Indicators */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.5, delay: 0.2 }}
              className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[12px] font-medium text-fg-2/90 lg:justify-start"
            >
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-mint" strokeWidth={2.5} />
                100% offline SQLite
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-mint" strokeWidth={2.5} />
                Zero subscriptions
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-mint" strokeWidth={2.5} />
                Built with Tauri 2 &amp; Rust
              </span>
            </motion.div>

            {/* Quick Look Presets (Desktop & Tablet) */}
            <div className="mt-7 hidden flex-wrap items-center gap-2 sm:flex">
              <span className="text-[11.5px] font-semibold uppercase tracking-wider text-fg-3">
                Quick looks
              </span>
              {LOOK_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className="glass-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium text-fg-2 transition-all hover:scale-[1.02] hover:text-fg"
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full ring-1 ring-black/10"
                    style={{ backgroundColor: preset.dot }}
                  />
                  <span>{preset.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Right Column: Live Connected Mini Island + Interactive Three.js 3D Bottle Stage */}
          <div className="relative flex flex-col items-center lg:col-span-6">
            {/* Floating Live Mini Dynamic Island connected to the 3D Bottle */}
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.12 }}
              className="relative z-30 mb-1 flex flex-col items-center sm:mb-2"
            >
              <div className="glass-pill relative flex items-center gap-3 overflow-hidden rounded-full py-1.5 pr-2 pl-3.5 shadow-[0_14px_30px_-10px_rgba(15,23,42,0.18)]">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-aqua/15 text-aqua">
                  <DropletTrayIcon className="h-3.5 w-3.5" />
                </span>
                <div className="flex items-baseline gap-1 text-[13px] tabular">
                  <span className="font-bold text-fg">{loggedMl.toLocaleString()}</span>
                  <span className="text-fg-3">/ {DAILY_GOAL_ML.toLocaleString()} ml</span>
                </div>
                <span className="hidden items-center gap-1 text-[11.5px] text-fg-3 sm:inline-flex">
                  <Clock className="h-3 w-3" />
                  <span>{progressPct >= 100 ? "Goal hit!" : "45m"}</span>
                </span>
                <button
                  type="button"
                  onClick={handleQuickLog}
                  title="Click to log +200 ml and watch the 3D bottle fill"
                  aria-label="Log 200 ml into the 3D hero bottle"
                  className="btn-primary h-7 w-7 shrink-0 p-0 text-white"
                >
                  {justLogged ? (
                    <Check className="h-3.5 w-3.5" strokeWidth={2.8} />
                  ) : (
                    <Plus className="h-4 w-4" strokeWidth={2.5} />
                  )}
                </button>
                {/* Live bottom progress hairline matching the real app compact pill */}
                <div className="pointer-events-none absolute inset-x-3.5 bottom-0.5 h-[2.5px] overflow-hidden rounded-full bg-black/[0.06]">
                  <motion.div
                    className="h-full rounded-full bg-gradient-to-r from-[#2563eb] to-[#0aa5e0]"
                    animate={{ width: `${progressPct}%` }}
                    transition={{ type: "spring", stiffness: 260, damping: 28 }}
                  />
                </div>
              </div>
              <p className="mt-1.5 text-center text-[11px] font-medium text-fg-2/85">
                {progressPct >= 100
                  ? "Daily goal reached! Tap + again to reset demo."
                  : "Tap + to log 200 ml and watch the 3D bottle react"}
              </p>
            </motion.div>

            {/* 3D Bottle Stage + Giant Playful Wordmark */}
            <div className="relative flex w-full items-center justify-center">
              {/* Giant white display wordmark behind the 3D bottle */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex items-center justify-center pb-4 select-none"
              >
                <AnimatePresence mode="wait">
                  <motion.span
                    key={currentBottle.wordmark}
                    initial={{ opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 1.03 }}
                    transition={{ duration: 0.28 }}
                    className="font-playful text-[25vw] leading-none font-bold tracking-[-0.04em] text-white/90 sm:text-[150px] lg:text-[136px]"
                    style={{ textShadow: "0 10px 36px rgba(135, 110, 125, 0.08)" }}
                  >
                    {currentBottle.wordmark}
                  </motion.span>
                </AnimatePresence>
              </div>

              {/* Live Interactive Three.js WebGL Bottle */}
              <div className="relative z-10 h-[400px] w-full max-w-[340px] sm:h-[440px] sm:max-w-[430px] lg:h-[490px] lg:max-w-[460px]">
                <Suspense fallback={null}>
                  <HeroBottle3D
                    bottleId={bottleId}
                    color={color}
                    finish={finish}
                    showStickers={showStickers}
                    charms={charms}
                    peekWater={peekWater}
                    waterFill={waterFill}
                  />
                </Suspense>
              </div>

              {/* Desktop/Tablet Right Floating Vertical Customiser Pill */}
              <div className="absolute right-0 top-1/2 z-30 hidden -translate-y-1/2 sm:block">
                <div className="relative flex items-center">
                  {/* Expandable Colour & Finish Popover */}
                  <AnimatePresence>
                    {paletteOpen && (
                      <motion.div
                        initial={{ opacity: 0, x: 10, scale: 0.96 }}
                        animate={{ opacity: 1, x: 0, scale: 1 }}
                        exit={{ opacity: 0, x: 8, scale: 0.96 }}
                        transition={{ duration: 0.18 }}
                        className="glass-pill mr-2.5 w-[212px] rounded-2xl p-3.5"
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

                    <button
                      type="button"
                      onClick={handleShuffle}
                      title="Randomize look"
                      aria-label="Randomize bottle style and charms"
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-white/80 text-fg-2 transition-all hover:scale-105 hover:bg-white hover:text-fg"
                    >
                      <Dices className="h-4 w-4" />
                    </button>

                    <div className="my-0.5 h-px w-5 bg-black/10" />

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
                              ? "bg-white shadow-sm ring-2 ring-aqua"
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

            {/* Mobile-only Horizontal Customiser Bar (never overlaps the 3D bottle!) */}
            <div className="relative z-30 mt-2 w-full sm:hidden">
              <AnimatePresence>
                {paletteOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 8 }}
                    transition={{ duration: 0.16 }}
                    className="glass-pill mb-2.5 rounded-2xl p-3.5"
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-fg-3">
                        Colour &amp; Finish
                      </p>
                      <button
                        type="button"
                        onClick={() => setPaletteOpen(false)}
                        className="text-[11px] font-semibold text-aqua"
                      >
                        Done
                      </button>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-2.5">
                      {SWATCHES.map((s) => {
                        const active = s.color.toLowerCase() === color.toLowerCase();
                        return (
                          <button
                            key={s.color}
                            type="button"
                            onClick={() => setColor(s.color)}
                            aria-label={s.name}
                            style={{ backgroundColor: s.color }}
                            className={`h-7 w-7 rounded-full border-2 border-white ${
                              active ? "ring-2 ring-fg" : "ring-1 ring-black/10"
                            }`}
                          />
                        );
                      })}
                    </div>
                    <div className="mt-3 grid grid-cols-4 gap-1.5">
                      {FINISHES.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setFinish(f.id)}
                          className={`rounded-lg px-2 py-1.5 text-[11px] font-medium ${
                            finish === f.id
                              ? "bg-ink-btn text-white"
                              : "bg-black/[0.05] text-fg-2"
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <div
                className="glass-pill mx-auto flex max-w-[400px] items-center justify-between gap-1 overflow-x-auto rounded-full px-2 py-2 [scrollbar-width:none]"
                aria-label="Customise 3D hero bottle"
              >
                <button
                  type="button"
                  onClick={() => setPaletteOpen((v) => !v)}
                  aria-label="Choose bottle colour and finish"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-white shadow-sm ring-1 ring-black/15"
                  style={{ backgroundColor: color }}
                >
                  <Palette className="h-3.5 w-3.5 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowStickers((v) => !v)}
                  aria-label="Toggle stickers"
                  aria-pressed={showStickers}
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                    showStickers ? "bg-ink-btn text-white" : "bg-white/80 text-fg-2"
                  }`}
                >
                  <Sticker className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setPeekWater((v) => !v)}
                  aria-label="Toggle water peek"
                  aria-pressed={peekWater}
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                    peekWater ? "bg-aqua text-white" : "bg-white/80 text-fg-2"
                  }`}
                >
                  {peekWater ? <Droplets className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={handleShuffle}
                  aria-label="Randomize look"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/80 text-fg-2"
                >
                  <Dices className="h-4 w-4" />
                </button>
                <div className="h-5 w-px shrink-0 bg-black/10" />
                {DOCK_CHARMS.map((c) => {
                  const equipped = charms.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => toggleCharm(c.id)}
                      aria-label={`${equipped ? "Remove" : "Attach"} ${c.name} charm`}
                      aria-pressed={equipped}
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                        equipped ? "bg-white shadow-sm ring-2 ring-aqua" : "bg-white/55 opacity-70"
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
      </div>

      {/* Bottom Floating Bar: Bottle Switcher + Drag Cue */}
      <div className="relative z-20 mx-auto mt-6 w-full max-w-6xl px-4 sm:mt-4 sm:px-8">
        <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
          {/* Bottle selector dock */}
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

          <div className="flex items-center gap-1.5 text-[12px] font-medium text-fg-2/85">
            <Sparkles className="h-3.5 w-3.5 text-aqua" />
            <span className="sm:hidden">Drag to spin · Tap to swirl the water</span>
            <span className="hidden sm:inline">
              Drag the 3D bottle to spin · Customise finishes &amp; charms live
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
