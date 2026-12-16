// The Style section: pick a part of the bottle, then its colour (presets or
// your own) and its finish. Only parts the model really has are offered; a
// scanned or imported model keeps its own colours (its texture is the photo).

import { partColor, sampleById, type PartDef } from "../../bottle3d/samples";
import { FINISHES, finishById, SWATCHES, type FinishDef } from "../../look/finishes";
import { partLook } from "../../look/look";
import { CheckIcon } from "../../components/ui/Icons";
import { Field } from "../controls";
import * as store from "../charms/store";
import { useCharms } from "../charms/store";
import { selected, useStudio } from "../state";

export function StylePanel() {
  const sample = useStudio((s) => {
    const src = selected(s).source;
    return src.kind === "sample" ? sampleById(src.id) : undefined;
  });
  const parts = sample?.parts ?? [];
  const chosen = useCharms((s) => s.part);
  const part = parts.find((p) => p.id === chosen) ?? parts[0];

  if (!sample || !part) {
    return (
      <section className="panel flex flex-col gap-1.5 p-3.5" aria-label="Style">
        <h2 className="text-fg-2 text-[12px] font-semibold">Colours & finishes</h2>
        <p className="text-fg-3 text-[11.5px] leading-[16px]">
          This model's colours come from its own texture, so they can't be changed part by part. You can still add stickers and charms.
        </p>
      </section>
    );
  }
  return (
    <section className="panel flex flex-col gap-3.5 p-3.5" aria-label="Style">
      <div className="flex items-baseline justify-between">
        <h2 className="text-fg-2 text-[12px] font-semibold">Colours & finishes</h2>
        <PartReset part={part.id} />
      </div>
      <PartPicker parts={parts} current={part.id} />
      <PartEditor part={part} own={partColor(sample, part.id)} ownFinish={sample.materialLabel} />
    </section>
  );
}

function PartPicker({ parts, current }: { parts: PartDef[]; current: string }) {
  // A string, so the selector's result is stable between renders.
  const styled = useCharms((s) => s.draft.look.parts.map((p) => p.part).join(",")).split(",");
  return (
    <div className="flex flex-wrap gap-1" role="tablist" aria-label="Part">
      {parts.map((p) => {
        const on = p.id === current;
        return (
          <button
            key={p.id}
            role="tab"
            aria-selected={on}
            onClick={() => store.setCharms({ part: p.id })}
            className="flex h-7 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium transition-colors"
            style={
              on
                ? { background: "color-mix(in srgb, var(--aqua) 18%, transparent)", color: "var(--aqua)", boxShadow: "inset 0 0 0 1px color-mix(in srgb, var(--aqua) 40%, transparent)" }
                : { color: "var(--text-2)", boxShadow: "inset 0 0 0 1px var(--line)" }
            }
          >
            {p.label}
            {styled.includes(p.id) && <span className="h-1.5 w-1.5 rounded-full" style={{ background: "currentColor" }} title="Restyled" />}
          </button>
        );
      })}
    </div>
  );
}

function PartReset({ part }: { part: string }) {
  const styled = useCharms((s) => !!partLook(s.draft.look, part));
  return (
    <button className="text-fg-2 hover:text-fg text-[11.5px] font-medium disabled:opacity-40" onClick={() => store.resetPart(part)} disabled={!styled} title="Back to this part's own colour and material">
      Reset part
    </button>
  );
}

function PartEditor({ part, own, ownFinish }: { part: PartDef; own: string; ownFinish: string }) {
  const look = useCharms((s) => partLook(s.draft.look, part.id));
  const color = look?.color ?? null;
  const finish = finishById(look?.finish)?.id ?? null;
  const shown = color ?? own;
  return (
    <>
      <Field label={`Colour · ${color ? (SWATCHES.find((s) => s.color === color)?.name ?? color.toUpperCase()) : "Original"}`}>
        <div className="grid grid-cols-7 gap-1.5" role="radiogroup" aria-label={`${part.label} colour`}>
          <Swatch color={own} label="Original" on={!color} onClick={() => store.stylePart(part.id, { color: null })} ring />
          {SWATCHES.map((s) => (
            <Swatch key={s.color} color={s.color} label={s.name} on={color === s.color} onClick={() => store.stylePart(part.id, { color: s.color })} />
          ))}
          <label
            className="relative grid aspect-square cursor-pointer place-items-center rounded-full"
            title="Pick any colour"
            style={{
              background: "conic-gradient(from 0deg, #ff6b6b, #ffc94d, #9be37a, #55ddf2, #6b8cff, #c77dff, #ff6b6b)",
              boxShadow: color && !SWATCHES.some((s) => s.color === color) ? "0 0 0 2px var(--surface-2), 0 0 0 3.5px var(--aqua)" : "inset 0 0 0 1px rgba(0,0,0,.15)",
            }}
          >
            <input
              type="color"
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              value={shown}
              aria-label={`${part.label}: any colour`}
              // Dragging round the picker is one Undo step.
              onChange={(e) => store.stylePart(part.id, { color: e.target.value }, `color:${part.id}`)}
            />
          </label>
        </div>
      </Field>
      <Field label={`Finish · ${finish ? finishById(finish)!.label : `Original (${ownFinish})`}`}>
        <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label={`${part.label} finish`}>
          <FinishTile label="Original" hint="As made" color={shown} on={!finish} onClick={() => store.stylePart(part.id, { finish: null })} />
          {FINISHES.map((f) => (
            <FinishTile key={f.id} def={f} label={f.label} hint={f.hint} color={shown} on={finish === f.id} onClick={() => store.stylePart(part.id, { finish: f.id })} />
          ))}
        </div>
      </Field>
      {part.wall && finish && finishById(finish)?.seeThrough === false && (
        <p className="text-fg-3 text-[11px] leading-[15px]">An opaque body hides the water; the eye button above the bottle lets you peek inside.</p>
      )}
    </>
  );
}

function Swatch({ color, label, on, onClick, ring }: { color: string; label: string; on: boolean; onClick: () => void; ring?: boolean }) {
  return (
    <button
      role="radio"
      aria-checked={on}
      aria-label={label}
      title={label}
      onClick={onClick}
      className="relative grid aspect-square place-items-center rounded-full transition-transform hover:scale-[1.08]"
      style={{
        background: color,
        boxShadow: on ? "0 0 0 2px var(--surface-2), 0 0 0 3.5px var(--aqua)" : "inset 0 0 0 1px rgba(0,0,0,.18), inset 0 0 0 1.5px rgba(255,255,255,.08)",
      }}
    >
      {ring && <span className="absolute inset-[30%] rounded-full" style={{ boxShadow: "inset 0 0 0 1.5px rgba(255,255,255,.85)", mixBlendMode: "difference" }} />}
      {on && !ring && <CheckIcon size={12} strokeWidth={3} style={{ color: lightness(color) > 0.6 ? "#101C29" : "#fff" }} />}
    </button>
  );
}

/** A tile with a little ball suggesting the finish (CSS only; the bottle shows the real thing). */
function FinishTile({ def, label, hint, color, on, onClick }: { def?: FinishDef; label: string; hint: string; color: string; on: boolean; onClick: () => void }) {
  return (
    <button
      role="radio"
      aria-checked={on}
      onClick={onClick}
      title={hint}
      className="flex items-center gap-2 rounded-[10px] px-2 py-1.5 text-left transition-colors"
      style={on ? { background: "color-mix(in srgb, var(--aqua) 14%, transparent)", boxShadow: "inset 0 0 0 1.5px var(--aqua)" } : { boxShadow: "inset 0 0 0 1px var(--line)" }}
    >
      <span className="h-5 w-5 shrink-0 rounded-full" style={ball(def?.id, color)} aria-hidden />
      <span className="min-w-0 text-[11.5px] leading-[14px] font-medium">{label}</span>
    </button>
  );
}

function ball(id: FinishDef["id"] | undefined, c: string): React.CSSProperties {
  switch (id) {
    case "matte":
      return { background: c, boxShadow: "inset -3px -3px 6px rgba(0,0,0,.25)" };
    case "glossy":
      return { background: `radial-gradient(circle at 32% 28%, #fff 0 12%, transparent 30%), ${c}`, boxShadow: "inset -3px -3px 6px rgba(0,0,0,.3)" };
    case "transparent":
      return { background: `radial-gradient(circle at 32% 28%, #fff 0 10%, transparent 28%), color-mix(in srgb, ${c} 30%, transparent)`, boxShadow: `inset 0 0 0 1.5px color-mix(in srgb, ${c} 80%, white)` };
    case "frosted":
      return { background: `color-mix(in srgb, ${c} 45%, #f4f8fb)`, boxShadow: "inset -2px -2px 5px rgba(0,0,0,.12), inset 2px 2px 4px rgba(255,255,255,.7)", opacity: 0.85 };
    case "steel":
      return { background: `linear-gradient(135deg, #fff, color-mix(in srgb, ${c} 40%, #9aa3ad) 45%, #fff 60%, #6c757f)` };
    case "brushed":
      return { background: `repeating-linear-gradient(0deg, rgba(255,255,255,.35) 0 1px, transparent 1px 2px), linear-gradient(135deg, #e6e9ec, color-mix(in srgb, ${c} 35%, #a4abb3))` };
    case "ceramic":
      return { background: `radial-gradient(circle at 34% 30%, rgba(255,255,255,.9) 0 8%, transparent 22%), ${c}`, boxShadow: "inset -2px -3px 5px rgba(0,0,0,.18)" };
    case "soft-touch":
      return { background: `radial-gradient(circle at 40% 35%, color-mix(in srgb, ${c} 80%, white), ${c} 70%)`, boxShadow: "inset -3px -3px 6px rgba(0,0,0,.2)" };
    default:
      return { background: c, boxShadow: "inset 0 0 0 1px rgba(0,0,0,.18)" };
  }
}

function lightness(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}
