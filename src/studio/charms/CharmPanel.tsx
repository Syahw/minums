// Customise mode's side panel: your saved designs, then three sections —
// Style (part colours and finishes), Stickers, and Charms (the inspector for
// the selected or previewed charm, the collection by category with 3D
// thumbnails, rarity and locked states, and your own hook points) — and
// Undo / Reset / Save as new / Save.

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { azimuthOf, hookOn, type Anchor } from "../../charms/anchors";
import { lockedNote } from "../../charms/status";
import { CATEGORIES, charmById, CHARMS, EARNABLE, isMystery, RARITY_LABEL, type CharmDef, type Rarity } from "../../charms/catalog";
import { MAX_EQUIPPED, MAX_POINTS, SCALE_RANGE, type Design, type Placement } from "../../charms/design";
import type { CharmDesign } from "../../lib/types";
import { isPlainLook, tidyLook } from "../../look/look";
import { Segmented } from "../../components/ui/Controls";
import { CheckIcon, CopyIcon, LockIcon, PencilIcon, PlusIcon, SparkleIcon, TrashIcon, UndoIcon, XIcon } from "../../components/ui/Icons";
import { StickerPanel } from "../look/StickerPanel";
import { StylePanel } from "../look/StylePanel";
import { Burst } from "../../components/ui/Burst";
import { Field, Slider } from "../controls";
import { startCardDrag } from "./drag";
import * as store from "./store";
import { useCharms, type Section } from "./store";

const SECTIONS: { value: Section; label: string }[] = [
  { value: "style", label: "Style" },
  { value: "stickers", label: "Stickers" },
  { value: "charms", label: "Charms" },
];

export function CharmPanel() {
  useShortcuts();
  const section = useCharms((s) => s.section);
  return (
    <aside className="flex w-[328px] shrink-0 flex-col border-l border-[var(--line)]" aria-label="Customise">
      <div className="scroll flex min-h-0 flex-1 flex-col gap-3 p-3">
        <UnlockReveal />
        <Designs />
        <Segmented label="Customise" value={section} options={SECTIONS} onChange={store.setSection} />
        {section === "style" && <StylePanel />}
        {section === "stickers" && <StickerPanel />}
        {section === "charms" && (
          <>
            <Inspector />
            <Collection />
            <HookPoints />
          </>
        )}
      </div>
      <Footer />
      <DragGhost />
    </aside>
  );
}

// ── collection ──────────────────────────────────────────────────────────

function Collection() {
  const category = useCharms((s) => s.category);
  const unlocked = useCharms((s) => s.unlocked);
  const count = useCharms((s) => s.draft.placements.length);
  const fresh = useCharms((s) => s.fresh.length);
  const inCategory = CHARMS.filter((c) => category === "all" || c.category === category);
  // Mystery charms stay secret until they're found.
  const secret = inCategory.filter((c) => isMystery(c) && !unlocked.includes(c.id));
  const shown = inCategory.filter((c) => !secret.includes(c));
  return (
    <section className="panel flex flex-col gap-3 p-3.5" aria-label="Your collection">
      <div className="flex items-baseline justify-between">
        <h2 className="text-fg-2 text-[12px] font-semibold">Collection</h2>
        <span className="text-fg-3 num text-[11px]">
          {unlocked.length} of {EARNABLE.length} earned · {count}/{MAX_EQUIPPED} on bottle
        </span>
      </div>
      {fresh > 0 && (
        <p className="flex items-center gap-1.5 text-[11.5px] font-medium" style={{ color: "var(--aqua)" }}>
          <SparkleIcon size={13} />
          {fresh === 1 ? "You earned a new charm. It's marked New." : `You earned ${fresh} new charms. They're marked New.`}
        </p>
      )}
      <div className="flex flex-wrap gap-1" role="tablist" aria-label="Categories">
        {CATEGORIES.map((c) => {
          const on = c.id === category;
          return (
            <button
              key={c.id}
              role="tab"
              aria-selected={on}
              onClick={() => store.setCharms({ category: c.id })}
              className="h-6 rounded-full px-2.5 text-[11.5px] font-medium transition-colors"
              style={
                on
                  ? { background: "color-mix(in srgb, var(--aqua) 18%, transparent)", color: "var(--aqua)", boxShadow: "inset 0 0 0 1px color-mix(in srgb, var(--aqua) 40%, transparent)" }
                  : { color: "var(--text-2)", boxShadow: "inset 0 0 0 1px var(--line)" }
              }
            >
              {c.label}
            </button>
          );
        })}
      </div>
      {inCategory.length ? (
        <div className="grid grid-cols-2 gap-2">
          {shown.map((c) => (
            <CharmCard key={c.id} def={c} />
          ))}
          {secret.length > 0 && <SecretCard def={secret[0]} left={secret.length} />}
        </div>
      ) : (
        <p className="text-fg-3 py-4 text-center text-[11.5px] leading-[16px]">No charms here yet. New ones arrive with Minums updates.</p>
      )}
    </section>
  );
}

/** All the mystery charms not found yet, as one card that gives nothing away. */
function SecretCard({ def, left }: { def: CharmDef; left: number }) {
  const status = useCharms((s) => s.status[def.id]);
  const note = lockedNote(def, status);
  return (
    <div className="flex flex-col gap-1.5 rounded-[14px] p-1.5 pb-2" style={{ boxShadow: "inset 0 0 0 1px var(--line)" }} title={note.full}>
      <div
        className="grid aspect-square place-items-center rounded-[10px] text-[44px] font-bold"
        style={{ background: "radial-gradient(70% 70% at 50% 45%, color-mix(in srgb, #A78BFA 30%, transparent), transparent 75%), var(--surface-3)", color: "var(--mystery)" }}
        aria-hidden
      >
        ?
      </div>
      <div className="px-0.5">
        <div className="text-[12.5px] leading-[16px] font-semibold">Mystery charm</div>
        <div className="text-fg-3 mt-0.5 text-[10.5px] leading-[13px]">
          {left} still secret. Sip in 4 different hours on 5 days of a week to reveal one.
        </div>
        {note.progress && <div className="num text-fg-3 mt-1 text-[9.5px]">{note.progress.label} days this week</div>}
      </div>
    </div>
  );
}

function CharmCard({ def }: { def: CharmDef }) {
  const unlocked = useCharms((s) => store.isUnlocked(def.id, s));
  const equipped = useCharms((s) => s.draft.placements.some((p) => p.charmId === def.id));
  const previewing = useCharms((s) => s.preview?.charmId === def.id);
  const selected = useCharms((s) => s.selectedKey === def.id);
  const replacing = useCharms((s) => s.replacing);
  const fresh = useCharms((s) => s.fresh.includes(def.id));
  const charmStatus = useCharms((s) => s.status[def.id]);
  const note = lockedNote(def, charmStatus);
  const thumb = useThumb(def);
  const status = !unlocked ? "Locked" : equipped ? "On bottle" : previewing ? "Previewing" : replacing ? "Swap in" : "Try it on";
  return (
    <button
      className="group relative flex flex-col gap-1.5 rounded-[14px] p-1.5 pb-2 text-left transition-[background,box-shadow] duration-150"
      style={{
        background: selected || previewing ? "var(--surface-3)" : "transparent",
        boxShadow: selected
          ? "inset 0 0 0 1.5px var(--aqua)"
          : previewing
            ? "inset 0 0 0 1.5px color-mix(in srgb, var(--aqua) 60%, transparent)"
            : fresh
              ? "inset 0 0 0 1px color-mix(in srgb, var(--aqua) 55%, transparent), 0 0 14px -4px color-mix(in srgb, var(--aqua) 70%, transparent)"
              : "inset 0 0 0 1px var(--line)",
        cursor: unlocked ? "grab" : "not-allowed",
      }}
      aria-disabled={!unlocked}
      aria-label={`${def.name}, ${def.unlock ? RARITY_LABEL[def.rarity] : "Free"}${fresh ? ", new" : ""}. ${unlocked ? status : `Locked: ${note.full}`}`}
      title={unlocked ? `${def.description} Click to try it on, or drag it onto the bottle.` : note.full}
      onPointerDown={(e) => startCardDrag(e, def.id, unlocked)}
      onKeyDown={(e) => {
        if (!unlocked || (e.key !== "Enter" && e.key !== " ")) return;
        e.preventDefault();
        if (store.getCharms().replacing) store.replaceWith(def.id);
        else if (previewing || equipped) store.equip(def.id);
        else store.preview(def.id);
      }}
    >
      <div
        className="relative grid aspect-square place-items-center overflow-hidden rounded-[10px]"
        style={{ background: `radial-gradient(70% 70% at 50% 45%, color-mix(in srgb, ${def.accent} 26%, transparent), transparent 75%), var(--surface-3)` }}
      >
        {thumb ? (
          <img
            src={thumb}
            alt=""
            draggable={false}
            className="h-full w-full object-contain transition-transform duration-200 group-hover:scale-[1.05]"
            style={unlocked ? undefined : { filter: "grayscale(1) brightness(0.55)", opacity: 0.55 }}
          />
        ) : (
          <div className="spinner" aria-hidden />
        )}
        {!unlocked && (
          <span className="absolute grid h-7 w-7 place-items-center rounded-full" style={{ background: "color-mix(in srgb, var(--surface) 75%, transparent)", color: "var(--text-2)" }}>
            <LockIcon size={13} />
          </span>
        )}
        {equipped && (
          <span className="absolute top-1.5 right-1.5 grid h-5 w-5 place-items-center rounded-full" style={{ background: "var(--aqua)", color: "var(--on-accent)" }}>
            <CheckIcon size={12} strokeWidth={2.6} />
          </span>
        )}
        <RarityPill rarity={def.rarity} free={!def.unlock} />
        {fresh && !equipped && (
          <span
            className="absolute top-1.5 right-1.5 rounded-full px-1.5 py-px text-[9.5px] font-bold tracking-[0.06em] uppercase"
            style={{ background: "var(--aqua)", color: "var(--on-accent)" }}
          >
            New
          </span>
        )}
      </div>
      <div className="px-0.5">
        <div className="text-[12.5px] leading-[16px] font-semibold">{def.name}</div>
        <div className="text-fg-3 mt-0.5 line-clamp-2 text-[10.5px] leading-[13px]" style={equipped ? { color: "var(--aqua)" } : undefined}>
          {unlocked ? status : note.line}
        </div>
        {!unlocked && note.progress && (
          <div className="mt-1 flex items-center gap-1.5" aria-hidden>
            <div className="h-[3px] flex-1 overflow-hidden rounded-full" style={{ background: "var(--surface-3)" }}>
              <div className="h-full rounded-full" style={{ width: `${Math.round(note.progress.value * 100)}%`, background: "var(--aqua)" }} />
            </div>
            <span className="num text-fg-3 text-[9.5px]">{note.progress.label}</span>
          </div>
        )}
      </div>
    </button>
  );
}

const RARITY_COLOR: Record<Rarity, string> = {
  common: "#9fb3c8",
  rare: "#55DDF2",
  epic: "#b99bff",
  legendary: "#f5c451",
};

function RarityPill({ rarity, free }: { rarity: Rarity; free?: boolean }) {
  const c = free ? "#9be37a" : RARITY_COLOR[rarity];
  return (
    <span
      className="absolute top-1.5 left-1.5 rounded-full px-1.5 py-px text-[9.5px] font-semibold tracking-[0.04em] uppercase"
      style={{ color: c, background: `color-mix(in srgb, ${c} 14%, var(--surface))`, boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${c} 35%, transparent)` }}
    >
      {free ? "Free" : RARITY_LABEL[rarity]}
    </span>
  );
}

/** The charm's 3D thumbnail (three.js is loaded only for this). */
function useThumb(def: CharmDef): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    import("../../charms/thumbnails")
      .then((m) => m.charmThumbnail(def))
      .then((u) => live && setUrl(u))
      .catch((e) => console.warn("[minums] charm thumbnail failed", def.id, e));
    return () => {
      live = false;
    };
  }, [def]);
  return url;
}

// ── unlock reveal ───────────────────────────────────────────────────────

/** A charm earned while the Studio is open swings in, with a little burst. */
function UnlockReveal() {
  const celebrate = useCharms((s) => s.celebrate);
  const id = celebrate?.ids[0];
  const def = id ? charmById(id) : undefined;
  const thumb = useThumb(def ?? CHARMS[0]);
  return (
    <AnimatePresence initial={false}>
      {celebrate && def && (
        <motion.section
          key={celebrate.n}
          className="panel relative flex shrink-0 items-center gap-3 overflow-hidden p-3.5"
          aria-label={`New charm unlocked: ${def.name}`}
          role="status"
          initial={{ opacity: 0, y: -8, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, scale: 0.97, pointerEvents: "none", transition: { duration: 0.15 } }}
          transition={{ type: "spring", stiffness: 420, damping: 30 }}
          style={{ boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${def.accent} 45%, transparent), 0 10px 30px -14px ${def.accent}` }}
        >
          <div
            className="relative grid h-[76px] w-[76px] shrink-0 place-items-center rounded-[16px]"
            style={{ background: `radial-gradient(70% 70% at 50% 45%, color-mix(in srgb, ${def.accent} 40%, transparent), transparent 75%), var(--surface-3)` }}
          >
            <Burst count={14} radius={52} />
            {/* Hung from the top edge, it swings in and settles like the real thing. */}
            <motion.div
              className="h-full w-full"
              style={{ transformOrigin: "50% 4%" }}
              initial={{ rotate: -38, scale: 0.4, opacity: 0 }}
              animate={{ rotate: 0, scale: 1, opacity: 1 }}
              transition={{ rotate: { type: "spring", stiffness: 90, damping: 6 }, scale: { type: "spring", stiffness: 300, damping: 14 }, opacity: { duration: 0.2 } }}
            >
              {thumb && <img src={thumb} alt="" draggable={false} className="h-full w-full object-contain" />}
            </motion.div>
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[10.5px] font-semibold tracking-[0.06em] uppercase" style={{ color: "var(--aqua)" }}>
              New charm unlocked
            </div>
            <div className="truncate text-[15px] font-semibold">{def.name}</div>
            <div className="text-fg-3 text-[11px] leading-[14px]">{(def.unlock?.requirement ?? "").replace(/\.$/, "")} — done!</div>
            <button
              className="chip mt-2 h-[26px] text-[11.5px]"
              data-accent="true"
              onClick={() => {
                store.endCelebration();
                store.setSection("charms");
                store.preview(def.id);
              }}
            >
              Try it on
            </button>
          </div>
          <button className="text-fg-3 hover:text-fg absolute top-2 right-2 grid h-6 w-6 place-items-center rounded-md" onClick={store.endCelebration} aria-label="Dismiss">
            <XIcon size={13} />
          </button>
        </motion.section>
      )}
    </AnimatePresence>
  );
}

// ── inspector ───────────────────────────────────────────────────────────

function Inspector() {
  const selectedKey = useCharms((s) => s.selectedKey);
  const placement = useCharms((s) => s.draft.placements.find((p) => p.key === s.selectedKey) ?? null);
  const preview = useCharms((s) => s.preview);
  const p = placement ?? preview;
  return (
    <AnimatePresence initial={false} mode="popLayout">
      {p ? (
        <motion.section
          key={p.key + (placement ? "-on" : "-preview")}
          className="panel flex flex-col gap-3 p-3.5"
          aria-label={`${charmById(p.charmId)?.name} settings`}
          initial={{ opacity: 0, y: -6, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, scale: 0.98, pointerEvents: "none", transition: { duration: 0.12 } }}
          transition={{ type: "spring", stiffness: 520, damping: 36 }}
        >
          {placement ? <Editing p={placement} /> : <Previewing p={p} />}
        </motion.section>
      ) : (
        <motion.section
          key={selectedKey ?? "none"}
          className="panel flex items-start gap-2.5 p-3.5"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.1 } }}
        >
          <span className="mt-0.5" style={{ color: "var(--aqua)" }}>
            <SparkleIcon size={15} />
          </span>
          <p className="text-fg-2 text-[12px] leading-[17px]">
            Click a charm to try it on, or drag it onto a ring or point on the bottle. Click a charm on the bottle to adjust it.
          </p>
        </motion.section>
      )}
    </AnimatePresence>
  );
}

function Title({ p, onClose, tag }: { p: Placement; onClose: () => void; tag?: string }) {
  const def = charmById(p.charmId);
  const thumb = useThumb(def ?? CHARMS[0]);
  if (!def) return null;
  return (
    <div className="flex items-center gap-2.5">
      <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-[10px]" style={{ background: `color-mix(in srgb, ${def.accent} 18%, var(--surface-3))` }}>
        {thumb && <img src={thumb} alt="" className="h-full w-full object-contain" draggable={false} />}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 text-[13.5px] font-semibold">
          {def.name}
          {tag && (
            <span className="rounded-full px-1.5 py-px text-[10px] font-semibold" style={{ color: "var(--aqua)", background: "color-mix(in srgb, var(--aqua) 14%, transparent)" }}>
              {tag}
            </span>
          )}
        </div>
        <div className="text-fg-3 truncate text-[11px]">{def.description}</div>
      </div>
      <button className="icon-btn shrink-0" onClick={onClose} aria-label="Close" title="Close">
        <XIcon size={14} />
      </button>
    </div>
  );
}

function Previewing({ p }: { p: Placement }) {
  return (
    <>
      <Title p={p} tag="Preview" onClose={store.cancelPreview} />
      <p className="text-fg-3 text-[11px] leading-[15px]">Not on your bottle yet. Drag it on the bottle to try another spot.</p>
      <div className="flex gap-1.5">
        <button className="chip flex-1" onClick={store.cancelPreview}>
          Cancel
        </button>
        <button className="chip flex-1" data-accent="true" onClick={() => store.equip(p.charmId)}>
          <PlusIcon size={14} /> Equip
        </button>
      </div>
    </>
  );
}

const DEG = Math.PI / 180;
const SWING_OPTIONS = [
  { value: 0, label: "Still" },
  { value: 0.5, label: "Calm" },
  { value: 1, label: "Normal" },
  { value: 1.5, label: "Lively" },
];

function Editing({ p }: { p: Placement }) {
  const anchors = useCharms((s) => s.anchors);
  const replacing = useCharms((s) => s.replacing);
  const anchor = anchors.find((a) => a.id === p.anchorId);
  const swing = SWING_OPTIONS.reduce((best, o) => (Math.abs(o.value - (p.swing ?? 1)) < Math.abs(best.value - (p.swing ?? 1)) ? o : best)).value;
  const moveTo = (a: Anchor) => {
    const angle = anchor?.kind === "ring" ? azimuthOf(p.position) : 0;
    store.move(p.key, a.id, a.kind === "ring" ? hookOn(a, angle) : a.at);
  };
  return (
    <>
      <Title p={p} onClose={() => store.select(null)} />
      <Field label="Hangs from">
        <div className="flex flex-wrap gap-1">
          {anchors.map((a) => {
            const on = a.id === p.anchorId;
            return (
              <button
                key={a.id}
                onClick={() => moveTo(a)}
                aria-pressed={on}
                className="h-6 rounded-full px-2.5 text-[11.5px] font-medium"
                style={on ? { background: "var(--aqua)", color: "var(--on-accent)" } : { background: "var(--surface-3)", color: "var(--text-2)", boxShadow: "inset 0 0 0 1px var(--line)" }}
              >
                {a.label}
              </button>
            );
          })}
        </div>
      </Field>
      {anchor?.kind === "ring" && (
        <Slider
          label="Around the bottle"
          min={-180}
          max={180}
          value={Math.round(azimuthOf(p.position) / DEG)}
          format={(v) => `${v}°`}
          reset={Math.round(azimuthOf(p.position) / DEG)}
          onChange={(v) => store.update(p.key, { position: hookOn(anchor, v * DEG) }, `angle:${p.key}`)}
        />
      )}
      <Slider label="Twist" min={-90} max={90} value={Math.round(p.rotation[1] / DEG)} format={(v) => `${v}°`} onChange={(v) => store.update(p.key, { rotation: [p.rotation[0], v * DEG, p.rotation[2]] }, `twist:${p.key}`)} />
      <Slider label="Tilt" min={-30} max={30} value={Math.round(p.rotation[2] / DEG)} format={(v) => `${v}°`} onChange={(v) => store.update(p.key, { rotation: [p.rotation[0], p.rotation[1], v * DEG] }, `tilt:${p.key}`)} />
      <Slider
        label="Size"
        min={SCALE_RANGE[0] * 100}
        max={SCALE_RANGE[1] * 100}
        step={5}
        value={Math.round(p.scale * 100)}
        format={(v) => `${v}%`}
        reset={100}
        onChange={(v) => store.update(p.key, { scale: v / 100 }, `scale:${p.key}`)}
      />
      <Field label="Swing">
        <Segmented size="sm" label="Swing" value={swing} options={SWING_OPTIONS} onChange={(v) => store.update(p.key, { swing: v })} />
      </Field>
      <div className="flex gap-1.5 border-t border-[var(--line)] pt-3">
        <button
          className="chip flex-1 text-[12px]!"
          aria-pressed={replacing}
          onClick={() => store.setCharms({ replacing: !replacing })}
          style={replacing ? { background: "color-mix(in srgb, var(--aqua) 22%, var(--surface-3))", color: "var(--aqua)" } : undefined}
        >
          {replacing ? "Pick a charm below…" : "Replace"}
        </button>
        <button className="chip text-[12px]!" onClick={() => store.remove(p.key)} aria-label="Remove from bottle" title="Remove from bottle (Delete)">
          <TrashIcon size={14} /> Remove
        </button>
      </div>
    </>
  );
}

// ── your own hook points ────────────────────────────────────────────────

function HookPoints() {
  const points = useCharms((s) => s.draft.points);
  const adding = useCharms((s) => s.addingPoint);
  return (
    <section className="panel flex flex-col gap-2 p-3.5" aria-label="Your hook points">
      <div className="flex items-center justify-between">
        <h2 className="text-fg-2 text-[12px] font-semibold">Your hook points</h2>
        <button
          className="ghost h-6! px-2! text-[11.5px]!"
          onClick={() => store.setCharms({ addingPoint: !adding, selectedKey: null })}
          disabled={!adding && points.length >= MAX_POINTS}
          style={adding ? { color: "var(--aqua)", background: "color-mix(in srgb, var(--aqua) 14%, transparent)" } : undefined}
        >
          {adding ? (
            "Cancel"
          ) : (
            <>
              <PlusIcon size={12} /> Add point
            </>
          )}
        </button>
      </div>
      {points.length ? (
        <ul className="flex flex-col gap-1">
          {points.map((pt) => (
            <li key={pt.id} className="flex items-center justify-between rounded-[9px] px-2 py-1 text-[12px]" style={{ background: "var(--surface-3)" }}>
              {pt.label}
              <button className="icon-btn h-6! w-6!" onClick={() => store.removePoint(pt.id)} aria-label={`Remove ${pt.label}`} title={`Remove ${pt.label}`}>
                <TrashIcon size={12} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-fg-3 text-[11px] leading-[15px]">
          {adding ? "Click the bottle where the hook should go." : "Add a spot of your own, like a scanned bottle's handle or strap. Charms snap to it like the built-in ones."}
        </p>
      )}
    </section>
  );
}

// ── save / reset ────────────────────────────────────────────────────────

function Footer() {
  const dirty = useCharms((s) => store.isDirty(s));
  const busy = useCharms((s) => s.busy || s.loading);
  const isNew = useCharms((s) => s.designId == null);
  const empty = useCharms((s) => isEmpty(s.draft));
  const canUndo = useCharms((s) => s.history.length > 0 && !s.busy);
  const lasting = useCharms((s) => s.lasting);
  // A brand-new design is worth saving once it has something on it.
  const canSave = !busy && (dirty || (isNew && !empty));
  const status = busy ? "Saving…" : canSave ? "Unsaved changes" : isNew ? "Nothing saved yet" : "Saved";
  return (
    <div className="flex flex-col gap-2 border-t border-[var(--line)] p-3">
      <div className="flex items-center gap-2">
        <span className="text-fg-3 flex-1 text-[11px]" aria-live="polite">
          {status}
        </span>
        <button className="icon-btn" onClick={store.undo} disabled={!canUndo} style={canUndo ? undefined : { opacity: 0.4 }} aria-label="Undo" title="Undo (⌘Z)">
          <UndoIcon size={15} />
        </button>
        <button className="ghost" onClick={store.reset} disabled={!dirty || busy} style={dirty && !busy ? undefined : { opacity: 0.4 }} title="Go back to the last saved design">
          Reset
        </button>
        {!isNew && (
          <button
            className="ghost"
            onClick={() => void store.saveAsNew()}
            disabled={busy || empty}
            style={busy || empty ? { opacity: 0.4 } : undefined}
            title="Keep this look as another design; the current one stays as it was saved"
          >
            Save as new
          </button>
        )}
        <button className="chip h-[30px]" data-accent="true" onClick={() => void store.save()} disabled={!canSave} style={canSave ? undefined : { opacity: 0.4 }} title="⌘S">
          Save
        </button>
      </div>
      {!lasting && <p className="text-fg-3 text-[10.5px] leading-[14px]">Designs on a sample or unsaved bottle last until you quit. Keep the bottle to save them for good.</p>}
    </div>
  );
}

// ── saved designs ───────────────────────────────────────────────────────

function Designs() {
  const designs = useCharms((s) => s.designs);
  const designId = useCharms((s) => s.designId);
  const loading = useCharms((s) => s.loading);
  const busy = useCharms((s) => s.busy);
  const drafts = useCharms((s) => s.drafts);
  const bottleId = useCharms((s) => s.bottleId);
  const dirty = useCharms((s) => store.isDirty(s));
  const [renaming, setRenaming] = useState<number | null>(null);
  if (loading) {
    return (
      <section className="panel text-fg-3 p-3.5 text-[11.5px]" aria-label="Designs" aria-busy>
        Loading designs…
      </section>
    );
  }
  const unsaved = (id: number | null) => (id === designId ? dirty : !!drafts[`${bottleId}:${id ?? "new"}`]);
  return (
    <section className="panel flex flex-col gap-2 p-3.5" aria-label="Designs">
      <div className="flex items-center justify-between">
        <h2 className="text-fg-2 text-[12px] font-semibold">Designs</h2>
        <button
          className="text-fg-2 hover:text-fg flex items-center gap-1 text-[11.5px] font-medium disabled:opacity-40"
          onClick={() => void store.switchTo(null)}
          disabled={busy || designId == null}
          title="Start a fresh design (your others are kept)"
        >
          <PlusIcon size={12} />
          New
        </button>
      </div>
      {designs.length === 0 && designId == null ? (
        <p className="text-fg-3 text-[11.5px] leading-[16px]">Style the bottle, add stickers or charms, then Save to keep the look. You can keep several and switch between them.</p>
      ) : (
        <ul className="flex flex-col gap-1" role="radiogroup" aria-label="Design the bottle wears">
          {designs.map((d) => (
            <DesignRow
              key={d.id}
              id={d.id}
              name={d.name}
              summary={d.id === designId ? null : summarise(d)}
              on={d.id === designId}
              unsaved={unsaved(d.id)}
              busy={busy}
              renaming={renaming === d.id}
              setRenaming={(v) => setRenaming(v ? d.id : null)}
            />
          ))}
          {designId == null && (
            <li className="flex h-8 items-center gap-2 rounded-[10px] px-2 text-[12px]" style={{ background: "color-mix(in srgb, var(--aqua) 12%, transparent)" }}>
              <Dot on />
              <span className="text-fg flex-1 italic">New design</span>
              <span className="text-fg-3 text-[10.5px]">not saved yet</span>
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

function Dot({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden
      className="grid h-3.5 w-3.5 shrink-0 place-items-center rounded-full"
      style={{ boxShadow: `inset 0 0 0 1.5px ${on ? "var(--aqua)" : "var(--text-3)"}` }}
    >
      {on && <span className="h-1.5 w-1.5 rounded-full" style={{ background: "var(--aqua)" }} />}
    </span>
  );
}

function DesignRow(props: {
  id: number;
  name: string;
  /** What's on it (not shown for the one being edited: it's on the bottle). */
  summary: string | null;
  on: boolean;
  unsaved: boolean;
  busy: boolean;
  renaming: boolean;
  setRenaming: (v: boolean) => void;
}) {
  const { id, name, summary, on, unsaved, busy, renaming, setRenaming } = props;
  const [text, setText] = useState(name);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => setText(name), [name, renaming]);
  useEffect(() => {
    if (!confirm) return;
    const t = window.setTimeout(() => setConfirm(false), 3000);
    return () => window.clearTimeout(t);
  }, [confirm]);
  const commit = () => {
    setRenaming(false);
    if (text.trim() && text.trim() !== name) void store.renameDesign(id, text);
  };
  return (
    <li
      className="group flex h-8 items-center gap-2 rounded-[10px] px-2 text-[12px] transition-colors"
      style={on ? { background: "color-mix(in srgb, var(--aqua) 12%, transparent)" } : undefined}
    >
      {renaming ? (
        <input
          autoFocus
          value={text}
          maxLength={40}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") commit();
            if (e.key === "Escape") setRenaming(false);
          }}
          className="text-fg h-6 min-w-0 flex-1 rounded-md bg-[var(--surface-2)] px-1.5 text-[12px] outline-none"
          style={{ boxShadow: "inset 0 0 0 1px var(--aqua)" }}
          aria-label="Design name"
        />
      ) : (
        <button
          role="radio"
          aria-checked={on}
          className="flex min-w-0 flex-1 items-center gap-2 text-left disabled:cursor-default"
          onClick={() => void store.switchTo(id)}
          onDoubleClick={() => setRenaming(true)}
          disabled={busy || on}
          title={on ? "The bottle wears this design" : "Wear this design"}
        >
          <Dot on={on} />
          <span className={`truncate ${on ? "text-fg font-medium" : "text-fg-2"}`}>{name}</span>
          {unsaved && <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: "var(--aqua)" }} title="Unsaved changes" />}
          {summary != null && <span className="text-fg-3 num ml-auto shrink-0 truncate pr-1 text-[10.5px]">{summary}</span>}
        </button>
      )}
      {!renaming && (
        <span className={`flex shrink-0 items-center gap-0.5 ${confirm ? "" : "opacity-0 group-focus-within:opacity-100 group-hover:opacity-100"}`}>
          {confirm ? (
            <button className="h-6 rounded-md px-1.5 text-[11px] font-medium" style={{ color: "var(--danger)" }} onClick={() => void store.deleteDesign(id)} disabled={busy}>
              Delete?
            </button>
          ) : (
            <>
              <IconButton label={`Rename ${name}`} onClick={() => setRenaming(true)} disabled={busy}>
                <PencilIcon size={12} />
              </IconButton>
              <IconButton label={`Duplicate ${name}`} onClick={() => void store.duplicateDesign(id)} disabled={busy}>
                <CopyIcon size={12} />
              </IconButton>
              <IconButton label={`Delete ${name}`} onClick={() => setConfirm(true)} disabled={busy}>
                <TrashIcon size={12} />
              </IconButton>
            </>
          )}
        </span>
      )}
    </li>
  );
}

function IconButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      className="text-fg-3 hover:text-fg grid h-6 w-6 place-items-center rounded-md hover:bg-[var(--surface-2)] disabled:opacity-40"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
    >
      {children}
    </button>
  );
}

/** Nothing on it at all. */
const isEmpty = (d: Design) => !d.placements.length && !d.points.length && isPlainLook(d.look);

/** "2 charms · 3 stickers · styled", or "bare". */
function summarise(d: CharmDesign): string {
  const look = tidyLook(d.look);
  const bits = [
    d.placements.length ? `${d.placements.length} charm${d.placements.length === 1 ? "" : "s"}` : "",
    look.stickers.length ? `${look.stickers.length} sticker${look.stickers.length === 1 ? "" : "s"}` : "",
    look.parts.length ? "styled" : "",
  ].filter(Boolean);
  return bits.length ? bits.join(" · ") : "bare";
}

// ── drag ghost and keys ─────────────────────────────────────────────────

function DragGhost() {
  const drag = useCharms((s) => s.drag);
  const def = drag ? charmById(drag.charmId) : undefined;
  const thumb = useThumb(def ?? CHARMS[0]);
  if (!drag || !def) return null;
  return (
    <div
      className="pointer-events-none fixed z-40 grid h-[72px] w-[72px] place-items-center rounded-[18px]"
      style={{
        left: drag.x - 36,
        top: drag.y - 36,
        background: drag.over ? "transparent" : "color-mix(in srgb, var(--surface-2) 80%, transparent)",
        boxShadow: drag.over ? "none" : "var(--shadow), inset 0 0 0 1px var(--line)",
        opacity: drag.over ? 0.35 : 1,
        transform: `scale(${drag.over ? 0.8 : 1})`,
        transition: "opacity .12s, transform .12s",
      }}
      aria-hidden
    >
      {thumb && <img src={thumb} alt="" className="h-full w-full object-contain" draggable={false} />}
    </div>
  );
}

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      const s = store.getCharms();
      if (e.key === "Escape") {
        if (s.addingPoint) store.setCharms({ addingPoint: false });
        else if (s.replacing) store.setCharms({ replacing: false });
        else if (s.preview) store.cancelPreview();
        else if (s.selectedKey) store.select(null);
        else if (s.stickerKey) store.selectSticker(null);
      } else if ((e.key === "Delete" || e.key === "Backspace") && s.selectedKey) {
        e.preventDefault();
        store.remove(s.selectedKey);
      } else if ((e.key === "Delete" || e.key === "Backspace") && s.stickerKey) {
        e.preventDefault();
        store.removeSticker(s.stickerKey);
      } else if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === "z") {
        e.preventDefault();
        store.undo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (store.isDirty(s) || (s.designId == null && !isEmpty(s.draft))) void store.save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
