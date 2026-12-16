// The Stickers section: the selected sticker's settings (size, turn, where it
// sits), the stickers already on the bottle, and the catalog by category.
// Click a card to stick it on the side facing you; drag it on the bottle to
// move it.

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { MAX_STICKERS, STICKER_SIZE_UI, type StickerPlacement } from "../../look/look";
import { stickerUrl } from "../../look/stickerArt";
import { STICKER_CATEGORIES, stickerById, STICKERS } from "../../look/stickers";
import { TrashIcon } from "../../components/ui/Icons";
import { Slider } from "../controls";
import * as store from "../charms/store";
import { useCharms } from "../charms/store";

const DEG = Math.PI / 180;

export function StickerPanel() {
  const [swapping, setSwapping] = useState(false);
  const key = useCharms((s) => s.stickerKey);
  useEffect(() => setSwapping(false), [key]);
  return (
    <>
      <Inspector swapping={swapping} setSwapping={setSwapping} />
      <OnBottle />
      <Catalog swapping={swapping} setSwapping={setSwapping} />
    </>
  );
}

function Inspector({ swapping, setSwapping }: { swapping: boolean; setSwapping: (v: boolean) => void }) {
  const st = useCharms((s) => s.draft.look.stickers.find((x) => x.key === s.stickerKey) ?? null);
  return (
    <AnimatePresence initial={false} mode="popLayout">
      {st ? (
        <motion.section
          key={st.key}
          className="panel flex flex-col gap-3 p-3.5"
          aria-label={`${stickerById(st.stickerId)?.name ?? "Sticker"} settings`}
          initial={{ opacity: 0, y: -6, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, scale: 0.98, pointerEvents: "none", transition: { duration: 0.12 } }}
          transition={{ type: "spring", stiffness: 520, damping: 36 }}
        >
          <Editing st={st} swapping={swapping} setSwapping={setSwapping} />
        </motion.section>
      ) : (
        <motion.section key="none" className="panel p-3.5" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.1 } }}>
          <p className="text-fg-2 text-[12px] leading-[17px]">Click a sticker below to put it on the side facing you. Click one on the bottle to adjust it, or drag it to move it.</p>
        </motion.section>
      )}
    </AnimatePresence>
  );
}

function Editing({ st, swapping, setSwapping }: { st: StickerPlacement; swapping: boolean; setSwapping: (v: boolean) => void }) {
  const def = stickerById(st.stickerId);
  const url = useStickerUrl(st.stickerId);
  // Shown as −180…180 so "straight on" is in the middle.
  const around = Math.round(((((st.angle / DEG + 180) % 360) + 360) % 360) - 180);
  const turn = Math.round(((((st.rotation / DEG + 180) % 360) + 360) % 360) - 180);
  return (
    <>
      <div className="flex items-center gap-2.5">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px]" style={{ background: "var(--surface-3)" }}>
          {url && <img src={url} alt="" className="h-8 w-8 object-contain" draggable={false} />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[13.5px] font-semibold">{def?.name ?? "Sticker"}</div>
          <div className="text-fg-3 text-[11px]">Drag it on the bottle to move it</div>
        </div>
      </div>
      <Slider
        label="Size"
        min={STICKER_SIZE_UI[0] * 100}
        max={STICKER_SIZE_UI[1] * 100}
        step={5}
        value={Math.round(st.size * 100)}
        format={(v) => `${v}%`}
        reset={100}
        onChange={(v) => store.updateSticker(st.key, { size: v / 100 }, `size:${st.key}`)}
      />
      <Slider label="Turn" min={-180} max={180} value={turn} format={(v) => `${v}°`} onChange={(v) => store.updateSticker(st.key, { rotation: v * DEG }, `turn:${st.key}`)} />
      <Slider
        label="Around the bottle"
        min={-180}
        max={180}
        value={around}
        format={(v) => `${v}°`}
        reset={around}
        onChange={(v) => store.updateSticker(st.key, { angle: (((v * DEG) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) }, `around:${st.key}`)}
      />
      <Slider
        label="Height"
        min={2}
        max={98}
        value={Math.round(st.y * 100)}
        format={(v) => `${v}%`}
        reset={Math.round(st.y * 100)}
        onChange={(v) => store.updateSticker(st.key, { y: v / 100 }, `height:${st.key}`)}
      />
      <div className="flex gap-1.5 border-t border-[var(--line)] pt-3">
        <button
          className="chip flex-1 text-[12px]!"
          aria-pressed={swapping}
          onClick={() => setSwapping(!swapping)}
          style={swapping ? { background: "color-mix(in srgb, var(--aqua) 22%, var(--surface-3))", color: "var(--aqua)" } : undefined}
        >
          {swapping ? "Pick a sticker below…" : "Swap"}
        </button>
        <button className="chip text-[12px]!" onClick={() => store.removeSticker(st.key)} title="Remove from bottle (Delete)">
          <TrashIcon size={14} /> Remove
        </button>
      </div>
    </>
  );
}

/** The stickers on the bottle, as a row you can pick from (handy for ones round the back). */
function OnBottle() {
  const stickers = useCharms((s) => s.draft.look.stickers);
  const selectedKey = useCharms((s) => s.stickerKey);
  if (!stickers.length) return null;
  return (
    <section className="panel flex flex-col gap-2 p-3.5" aria-label="On the bottle">
      <div className="flex items-baseline justify-between">
        <h2 className="text-fg-2 text-[12px] font-semibold">On the bottle</h2>
        <span className="text-fg-3 num text-[11px]">
          {stickers.length}/{MAX_STICKERS}
        </span>
      </div>
      <div className="flex flex-wrap gap-1.5" role="listbox" aria-label="Stickers on the bottle">
        {stickers.map((st) => (
          <OnBottleChip key={st.key} st={st} on={st.key === selectedKey} />
        ))}
      </div>
    </section>
  );
}

function OnBottleChip({ st, on }: { st: StickerPlacement; on: boolean }) {
  const url = useStickerUrl(st.stickerId);
  const name = stickerById(st.stickerId)?.name ?? "Sticker";
  return (
    <button
      role="option"
      aria-selected={on}
      aria-label={name}
      title={name}
      onClick={() => store.selectSticker(on ? null : st.key)}
      className="grid h-10 w-10 place-items-center rounded-[10px] transition-colors"
      style={{ background: "var(--surface-3)", boxShadow: on ? "inset 0 0 0 1.5px var(--aqua)" : "inset 0 0 0 1px var(--line)" }}
    >
      {url && <img src={url} alt="" className="h-7 w-7 object-contain" draggable={false} />}
    </button>
  );
}

function Catalog({ swapping, setSwapping }: { swapping: boolean; setSwapping: (v: boolean) => void }) {
  const category = useCharms((s) => s.stickerCategory);
  const selectedKey = useCharms((s) => s.stickerKey);
  const full = useCharms((s) => s.draft.look.stickers.length >= MAX_STICKERS);
  const shown = STICKERS.filter((s) => category === "all" || s.category === category);
  const pick = (id: string) => {
    if (swapping && selectedKey) {
      store.swapSticker(selectedKey, id);
      setSwapping(false);
    } else store.addSticker(id);
  };
  return (
    <section className="panel flex flex-col gap-3 p-3.5" aria-label="Sticker catalog">
      <div className="flex items-baseline justify-between">
        <h2 className="text-fg-2 text-[12px] font-semibold">Stickers</h2>
        <span className="text-fg-3 text-[11px]">{swapping ? "Pick one to swap in" : full ? "Bottle's full" : "Click to stick on"}</span>
      </div>
      <div className="flex flex-wrap gap-1" role="tablist" aria-label="Sticker categories">
        {STICKER_CATEGORIES.map((c) => {
          const on = c.id === category;
          return (
            <button
              key={c.id}
              role="tab"
              aria-selected={on}
              onClick={() => store.setCharms({ stickerCategory: c.id })}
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
      <div className="grid grid-cols-4 gap-1.5">
        {shown.map((s) => (
          <StickerCard key={s.id} id={s.id} name={s.name} onPick={() => pick(s.id)} />
        ))}
      </div>
    </section>
  );
}

function StickerCard({ id, name, onPick }: { id: string; name: string; onPick: () => void }) {
  const url = useStickerUrl(id);
  return (
    <button
      onClick={onPick}
      title={name}
      aria-label={`${name}: stick on`}
      className="group grid aspect-square place-items-center rounded-[12px] transition-[filter] hover:brightness-[1.04]"
      style={{ background: "var(--surface-3)", boxShadow: "inset 0 0 0 1px var(--line)" }}
    >
      {url ? <img src={url} alt="" draggable={false} className="h-[78%] w-[78%] object-contain transition-transform duration-150 group-hover:scale-[1.08]" /> : <div className="spinner" aria-hidden />}
    </button>
  );
}

function useStickerUrl(id: string): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    stickerUrl(id)
      .then((u) => live && setUrl(u))
      .catch((e) => console.warn("[minums] sticker art failed", id, e));
    return () => {
      live = false;
    };
  }, [id]);
  return url;
}
