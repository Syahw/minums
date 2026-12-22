import { motion } from "motion/react";
import { BottleSilhouette } from "../components/bottle/BottleSilhouette";
import { XIcon } from "../components/ui/Icons";
import { fmtMl } from "../lib/format";
import { PhotoSets } from "./PhotoSets";
import { useRecon } from "./recon";
import { removeBottle, setStudio, useStudio, type StudioBottle } from "./state";

export function BottleList() {
  const bottles = useStudio((s) => s.bottles);
  const selectedId = useStudio((s) => s.selectedId);
  const mine = bottles.filter((b) => b.dbId != null);
  const samples = bottles.filter((b) => b.dbId == null && b.origin === "sample");
  const previews = bottles.filter((b) => b.dbId == null && b.origin === "import");
  const canReconstruct = useRecon((s) => s.providers?.some((p) => p.available) ?? false);

  return (
    <nav className="scroll flex w-[248px] shrink-0 flex-col gap-1 border-r border-[var(--line)] p-3" aria-label="Bottles">
      {mine.length > 0 && (
        <>
          <SectionLabel>Your bottles</SectionLabel>
          {mine.map((b) => (
            <Card key={b.id} b={b} active={b.id === selectedId} />
          ))}
        </>
      )}
      <PhotoSets label={(t) => <SectionLabel>{t}</SectionLabel>} />
      {previews.length > 0 && (
        <>
          <SectionLabel>Previews, not kept</SectionLabel>
          {previews.map((b) => (
            <Card key={b.id} b={b} active={b.id === selectedId} />
          ))}
        </>
      )}
      <SectionLabel>Sample designs</SectionLabel>
      {samples.map((b) => (
        <Card key={b.id} b={b} active={b.id === selectedId} />
      ))}
      <p className="text-fg-3 mt-auto px-1.5 pt-4 text-[11px] leading-[15px]">
        Sample designs are built-in models, not scans. Their contents here are a demo until you keep one.
        {canReconstruct ? " Scan your own bottle and Minums builds its 3D model on this computer." : ""}
      </p>
    </nav>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <div className="text-fg-3 px-1.5 pt-2 pb-1 text-[10.5px] font-semibold tracking-[0.06em] uppercase">{children}</div>;
}

function Card({ b, active: selected }: { b: StudioBottle; active: boolean }) {
  const mode = useStudio((s) => s.mode);
  const active = selected && mode !== "scan";
  const fill = b.capacityMl ? b.currentMl / b.capacityMl : 0;
  return (
    <div className="group relative">
      <button
        className="relative flex w-full items-center gap-3 rounded-[14px] px-2 py-2 text-left transition-colors hover:bg-[var(--hover)]"
        // Leaving the scanner keeps its photos; "Resume scan" brings them back.
        // (Customising charms carries on with the newly picked bottle.)
        onClick={() => setStudio((s) => ({ selectedId: b.id, mode: s.mode === "charms" ? "charms" : "view" }))}
        aria-current={active}
      >
        {active && (
          <motion.span
            layoutId="studio-card"
            className="absolute inset-0 rounded-[14px]"
            style={{ background: "var(--surface-2)", boxShadow: "inset 0 0 0 1px color-mix(in srgb, var(--aqua) 45%, var(--line))" }}
            transition={{ type: "spring", stiffness: 500, damping: 40 }}
          />
        )}
        <span className="relative grid h-[64px] w-[40px] shrink-0 place-items-center">
          {b.outline.length > 1 ? (
            <BottleSilhouette outline={b.outline} cavity={b.cavity} fill={fill} width={34} height={62} tint={b.swatch} drink={b.drinkType} />
          ) : (
            <span className="h-[52px] w-[24px] rounded-[8px]" style={{ background: "var(--surface-3)" }} />
          )}
        </span>
        <span className="relative min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-[13px] font-semibold">{b.name}</span>
            {b.active && (
              <span
                className="shrink-0 rounded-full px-1.5 py-px text-[9.5px] font-semibold tracking-[0.03em] uppercase"
                style={{ background: "color-mix(in srgb, var(--aqua) 16%, transparent)", color: "var(--aqua)" }}
                title="Drinks you log are taken from this bottle"
              >
                In use
              </span>
            )}
          </span>
          <span className="text-fg-3 block truncate text-[11.5px]">{b.tagline}</span>
          <span className="num text-fg-2 mt-1 block text-[11.5px]">
            {fmtMl(b.currentMl)} / {fmtMl(b.capacityMl)} ml
          </span>
        </span>
      </button>
      {b.origin === "import" && b.dbId == null && (
        <button
          className="icon-btn absolute top-1.5 right-1.5 h-6! w-6! opacity-0 group-hover:opacity-100 focus:opacity-100"
          onClick={() => removeBottle(b.id)}
          aria-label={`Close the preview of ${b.name}`}
        >
          <XIcon size={12} />
        </button>
      )}
    </div>
  );
}
