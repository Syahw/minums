import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { NumberField } from "../components/ui/Controls";
import { ProgressBar } from "../components/ui/ProgressBar";
import { DropIcon, TrashIcon } from "../components/ui/Icons";
import { DrinkPicker } from "../components/drink/DrinkPicker";
import { PetChoice } from "../components/drink/PetChoice";
import { PourButton } from "../components/drink/PourButton";
import { usePour } from "../hooks/usePour";
import { petGrowth, petMood, type PetMood } from "../lib/pet";
import { MAX_POUR } from "../lib/pour";
import { ConfirmButton } from "./ConfirmButton";
import { fmtBytes, fmtMl } from "../lib/format";
import { quatMul, TURNS, type Quat } from "../bottle3d/orient";
import { availableProvider, saveOrientation, startRecon, useRecon } from "./recon";
import {
  deleteSaved,
  drink,
  keepImport,
  keepSample,
  notify,
  refill,
  renameBottle,
  selected,
  setActive,
  setCapacity,
  setContents,
  setDrink,
  setPet,
  setStudio,
  sip,
  useStudio,
} from "./state";

export function SidePanel() {
  const origin = useStudio((s) => selected(s).origin);
  return (
    <aside className="scroll flex w-[296px] shrink-0 flex-col gap-3 border-l border-[var(--line)] p-3" aria-label="Bottle details">
      <Ownership />
      <Contents />
      <Companion />
      {origin === "scan" && <Orientation />}
      <Details />
    </aside>
  );
}

/** Stand a reconstructed model upright: automatic, or in 90° steps. */
function Orientation() {
  const b = useStudio((s) => selected(s));
  const v = useStudio((s) => s.viewer);
  const applied = v.status === "ready" ? v.orientation : undefined;
  const auto = !b.model?.orientation;
  const turn = (q: Quat) => {
    if (!b.scanId || !applied) return;
    void saveOrientation(b.scanId, quatMul(q, applied)).catch(() => notify("The orientation couldn't be saved.", "error"));
  };
  return (
    <section className="panel flex flex-col gap-2.5 p-3.5" aria-label="Orientation">
      <div className="flex items-center justify-between">
        <h2 className="text-fg-2 text-[12px] font-semibold">Standing upright?</h2>
        <span className="text-fg-3 text-[11px]">{auto ? "Automatic" : "Adjusted"}</span>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <button className="chip h-8! text-[12px]!" disabled={!applied} onClick={() => turn(TURNS.tipX)}>
          Tip forward
        </button>
        <button className="chip h-8! text-[12px]!" disabled={!applied} onClick={() => turn(TURNS.tipZ)}>
          Tip sideways
        </button>
        <button className="chip h-8! text-[12px]!" disabled={!applied} onClick={() => turn(TURNS.flip)}>
          Upside down
        </button>
        <button
          className="chip h-8! text-[12px]!"
          disabled={auto}
          onClick={() => b.scanId && void saveOrientation(b.scanId, null).catch(() => notify("The orientation couldn't be saved.", "error"))}
        >
          Automatic
        </button>
      </div>
      <p className="text-fg-3 text-[11px] leading-[15px]">Photos don't record which way is up, so Minums guesses from the shape. Fix it here if it's wrong.</p>
    </section>
  );
}

const MOOD_TEXT: Record<PetMood, string> = {
  sleepy: "Dozing. A drink would perk it up.",
  calm: "Drifting along.",
  lively: "Lively: you're on pace.",
  happy: "Over the moon: you reached your goal.",
};

/** Who lives in the bottle. It's the same one in every bottle, and on the dashboard. */
function Companion() {
  const snap = useStudio((s) => s.snap);
  if (!snap) return null;
  const { pet } = snap.settings;
  return (
    <section className="panel flex flex-col gap-2.5 p-3.5" aria-label="Bottle pet">
      <h2 className="text-fg-2 text-[12px] font-semibold">Bottle pet</h2>
      <PetChoice pet={pet} onChange={(p) => void setPet(p)} />
      <p className="text-fg-3 text-[11px] leading-[15px]">
        {pet === "none"
          ? "Someone to keep your water company. It perks up when you keep pace and grows with your streak."
          : `${MOOD_TEXT[petMood(snap, Date.now())]} ${petGrowth(snap.streak.longest)}`}
      </p>
    </section>
  );
}

function Contents() {
  const b = useStudio((s) => selected(s));
  // Pouring from a demo only empties it; from the bottle in use it logs a drink.
  const canPour = b.dbId == null || !!b.active;
  const max = Math.min(MAX_POUR, b.currentMl);
  const pour = usePour({ max, onPour: (ml) => (b.dbId == null ? sip(ml) : void drink(ml)), from: b.id, actual: b.currentMl });
  const { ml: poured, holding } = pour;
  useEffect(() => setStudio({ pour: { ml: poured, holding } }), [poured, holding]);
  useEffect(() => () => setStudio({ pour: { ml: 0, holding: false } }), []);
  const left = b.currentMl - poured;
  const ratio = b.capacityMl ? left / b.capacityMl : 0;
  const empty = left <= 0;
  const full = left >= b.capacityMl;
  return (
    <section className="panel flex flex-col gap-3 p-3.5" aria-label="Contents">
      <div className="flex items-center justify-between">
        <h2 className="text-fg-2 text-[12px] font-semibold">In the bottle</h2>
        <span
          className="num rounded-full px-2 py-0.5 text-[11px] font-semibold"
          style={{
            background: full ? "color-mix(in srgb, var(--mint) 18%, transparent)" : "color-mix(in srgb, var(--aqua) 14%, transparent)",
            color: full ? "var(--mint)" : empty ? "var(--text-3)" : "var(--aqua)",
          }}
        >
          {empty ? "Empty" : full ? "Full" : `${Math.round(ratio * 100)}%`}
        </span>
      </div>
      <div className="num flex items-baseline gap-1">
        <motion.span
          key={b.id + (holding ? "pour" : b.currentMl)}
          initial={holding ? false : { y: 8, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ type: "spring", stiffness: 420, damping: 28 }}
          className="text-[32px] leading-none font-semibold tracking-[-0.03em]"
        >
          {fmtMl(left)}
        </motion.span>
        <span className="text-fg-3 text-[13px] font-medium">of {fmtMl(b.capacityMl)} ml</span>
      </div>
      <ProgressBar value={ratio} done={full} />
      <input
        type="range"
        className="range"
        min={0}
        max={b.capacityMl}
        step={10}
        value={left}
        onChange={(e) => setContents(Number(e.target.value))}
        aria-label="Amount in the bottle"
        style={{ ["--pct" as string]: `${ratio * 100}%` }}
      />
      <DrinkPicker label="What's in the bottle" value={b.drinkType} onChange={(drinkType) => setDrink({ drinkType })} ice={b.ice} onIce={(ice) => setDrink({ ice })} />
      {canPour && (
        <PourButton
          pour={pour}
          max={max}
          disabled={max <= 0 ? "The bottle is empty. Refill it first." : undefined}
          title={b.dbId == null ? "Hold to pour. This is a demo, so nothing is logged." : undefined}
          className="w-full"
        />
      )}
      <div className="flex gap-1.5">
        {b.dbId == null ? (
          <>
            <button className="chip num flex-1" onClick={() => sip(100)} disabled={empty}>
              Sip 100
            </button>
            <button className="chip num flex-1" onClick={() => sip(250)} disabled={empty}>
              Sip 250
            </button>
          </>
        ) : b.active ? (
          <>
            <button className="chip num flex-1 px-2! whitespace-nowrap" onClick={() => void drink(100)} title="Logs 100 ml for today, taken from this bottle">
              Drink 100
            </button>
            <button className="chip num flex-1 px-2! whitespace-nowrap" onClick={() => void drink(250)} title="Logs 250 ml for today, taken from this bottle">
              Drink 250
            </button>
          </>
        ) : null}
        <button className="chip flex-1" data-accent="true" onClick={refill} disabled={full}>
          <DropIcon size={13} /> Refill
        </button>
      </div>
      <div className="flex items-center justify-between border-t border-[var(--line)] pt-3">
        <span className="text-fg-2 text-[12.5px]">Capacity</span>
        <NumberField value={b.capacityMl} onCommit={setCapacity} min={50} max={5000} step={10} suffix="ml" label="Bottle capacity" />
      </div>
      <p className="text-fg-3 text-[11px] leading-[15px]">
        {b.dbId == null
          ? "A demo: these contents aren't saved and don't affect your intake. Keep the bottle to track it for real."
          : b.active
            ? "Drinks you log are taken from this bottle; refilling it doesn't change your intake. Undoing a drink puts the water back."
            : "Saved. It isn't the bottle in use, so drinks you log don't change it."}
      </p>
    </section>
  );
}

/** Keep a demo or preview, or manage a saved bottle: name, in use, delete. */
function Ownership() {
  const b = useStudio((s) => selected(s));
  const [name, setName] = useState(b.name);
  useEffect(() => setName(b.name), [b.id, b.name]);

  if (b.dbId == null) {
    const canKeep = b.origin === "sample" || (b.origin === "import" && !!b.importBytes);
    if (!canKeep) return null;
    return (
      <section className="panel flex flex-col gap-2 p-3.5" aria-label="Keep this bottle">
        <button className="chip" data-accent="true" onClick={() => void (b.origin === "sample" ? keepSample(b) : keepImport(b))}>
          Keep as my bottle
        </button>
        <p className="text-fg-3 text-[11px] leading-[15px]">
          {b.origin === "sample"
            ? "Saves it with its capacity and contents. Your first bottle is used for the drinks you log."
            : "Copies the model into Minums' data folder and saves it as one of your bottles."}
        </p>
      </section>
    );
  }

  const commit = () => {
    const n = name.trim();
    if (n && n !== b.name) void renameBottle(b, n);
    else setName(b.name);
  };
  return (
    <section className="panel flex flex-col gap-2.5 p-3.5" aria-label="Your bottle">
      <input
        className="field text-[13px] font-semibold"
        value={name}
        maxLength={60}
        aria-label="Bottle name"
        onChange={(e) => setName(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") {
            setName(b.name);
            (e.target as HTMLInputElement).blur();
          }
        }}
      />
      <label className="flex cursor-pointer items-center justify-between gap-3 text-[12.5px]">
        <span>
          <span className="block font-medium">Use for my drinks</span>
          <span className="text-fg-3 block text-[11px]">Logged drinks are taken from it</span>
        </span>
        <input type="checkbox" className="accent-[var(--aqua)]" checked={!!b.active} onChange={(e) => void setActive(b, e.target.checked)} />
      </label>
      <ConfirmButton
        className="ghost self-start"
        confirm={b.origin === "scan" || b.origin === "preview" ? "Delete it and its photos?" : "Delete this bottle?"}
        onConfirm={() => void deleteSaved(b)}
      >
        <TrashIcon size={13} /> Delete bottle
      </ConfirmButton>
    </section>
  );
}

function Details() {
  const b = useStudio((s) => selected(s));
  const v = useStudio((s) => s.viewer);
  const source =
    b.origin === "sample" ? (
      <Badge>Sample design, not a scan</Badge>
    ) : b.origin === "scan" ? (
      <Badge tone="mint">Scanned from your photos</Badge>
    ) : b.origin === "preview" ? (
      <Badge tone="warm">Simulation: sample shape</Badge>
    ) : (
      <Badge>Imported file</Badge>
    );
  const rows: [string, React.ReactNode][] = [["Source", source]];
  if (b.model && b.origin === "scan") {
    rows.push(["Engine", b.model.providerName]);
    rows.push(["Photos used", String(b.model.photosUsed)]);
    rows.push(["Built in", fmtDuration(b.model.seconds)]);
    if (b.model.textureSize) rows.push(["Texture", `${b.model.textureSize} px`]);
  } else {
    rows.push(["Material", b.materialLabel]);
  }
  if (b.heightCm) rows.push(["Height", `${b.heightCm.toFixed(1)} cm`]);
  if (b.fileBytes) rows.push(["File size", fmtBytes(b.fileBytes)]);
  if (v.status === "ready") {
    rows.push(["Triangles", fmtMl(v.stats.triangles)]);
    rows.push(["Meshes", String(v.stats.meshes)]);
    rows.push(["Textures", v.stats.textures ? `${v.stats.textures} · ${fmtBytes(v.stats.textureBytes)}` : "None"]);
    if (v.glb?.generator) rows.push(["Made with", v.glb.generator]);
  }
  return (
    <section className="panel p-3.5" aria-label="Details">
      <h2 className="text-fg-2 mb-2 text-[12px] font-semibold">Details</h2>
      <dl className="flex flex-col gap-1.5 text-[12px]">
        {rows.map(([k, val]) => (
          <div key={k} className="flex items-center justify-between gap-3">
            <dt className="text-fg-3 shrink-0">{k}</dt>
            <dd className="num min-w-0 truncate text-right">{val}</dd>
          </div>
        ))}
      </dl>
      {(b.origin === "import" || b.origin === "scan") && v.status === "ready" && (
        <p className="text-fg-3 mt-3 text-[11px] leading-[15px]">
          The water shape is estimated from the outside of the model, because a model doesn't show its inside.
          {b.origin === "scan" && " Photos don't capture real size, so set the capacity yourself."}
        </p>
      )}
      {b.origin === "preview" && (
        <p className="mt-3 text-[11px] leading-[15px]" style={{ color: "var(--warm)" }}>
          The browser preview simulates reconstruction and shows a sample shape. It is not a model of your bottle. Real models are made in the
          Minums app on a supported Mac.
        </p>
      )}
      {b.origin === "scan" && b.scanId && <Rebuild scanId={b.scanId} />}
    </section>
  );
}

function Rebuild({ scanId }: { scanId: string }) {
  const status = useRecon((s) => s.status);
  const engine = useRecon(availableProvider);
  const running = status?.state === "running";
  const mine = status?.scanId === scanId ? status : null;
  if (!engine) return null;
  return (
    <div className="mt-3 flex flex-col gap-1.5 border-t border-[var(--line)] pt-3">
      {running && mine ? (
        <span className="text-fg-2 text-[11.5px]">
          Rebuilding… <span className="num">{Math.round(mine.fraction * 100)}%</span>
        </span>
      ) : (
        <button
          className="ghost self-start"
          disabled={running}
          onClick={() => void startRecon(scanId).catch((e) => notify(e instanceof Error ? e.message : String(e), "error"))}
          title="Make the model again from the same photos"
        >
          Rebuild the model
        </button>
      )}
      {mine?.state === "failed" && (
        <span className="text-[11px] leading-[15px]" style={{ color: "var(--danger)" }}>
          {mine.message} The previous model is kept.
        </span>
      )}
    </div>
  );
}

function fmtDuration(secs: number) {
  if (secs < 60) return `${Math.max(1, Math.round(secs))} s`;
  const m = Math.floor(secs / 60);
  const r = Math.round(secs % 60);
  return r ? `${m} min ${r} s` : `${m} min`;
}

function Badge({ children, tone }: { children: React.ReactNode; tone?: "mint" | "warm" }) {
  return (
    <span
      className="rounded-full px-2 py-0.5 text-[11px] font-medium"
      style={{
        background: tone ? `color-mix(in srgb, var(--${tone}) 16%, transparent)` : "var(--surface-3)",
        color: tone ? `var(--${tone})` : "var(--text-2)",
      }}
    >
      {children}
    </span>
  );
}
