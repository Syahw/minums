import { CameraIcon, ImagesIcon } from "../../components/ui/Icons";
import { cameraSupported } from "../../scanner/camera";
import { MIN_USABLE, ringById, RINGS, SHOTS_PER_RING } from "../../scanner/plan";
import { isUsable } from "../../scanner/quality";
import { issuesOf, setRing, setStep, startCapture, useScan } from "../../scanner/session";
import { CameraCapture } from "./CameraCapture";
import { ImportPanel } from "./ImportPanel";
import { PhotoStrip } from "./PhotoStrip";
import { RingDiagram } from "./RingDiagram";

export function CaptureStep() {
  const input = useScan((s) => s.input);
  const ring = useScan((s) => s.ring);
  const photos = useScan((s) => s.photos);
  const pending = useScan((s) => s.pending);
  const counts = { level: 0, high: 0, flipped: 0 };
  for (const p of photos) counts[p.ring]++;
  const issues = issuesOf(photos);
  const usable = photos.filter((p) => isUsable(issues.get(p.key) ?? [])).length;
  const r = ringById(ring);
  const camera = input === "camera" && cameraSupported();

  return (
    <div className="flex min-w-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="relative min-h-0 flex-1">{camera ? <CameraCapture /> : <ImportPanel />}</div>
        <PhotoStrip />
      </div>

      <aside className="scroll flex w-[280px] shrink-0 flex-col gap-3 border-l border-[var(--line)] p-3">
        <div className="panel flex p-1" role="tablist" aria-label="Photo source">
          {(
            [
              { id: "camera", label: "Camera", icon: <CameraIcon size={14} />, disabled: !cameraSupported() },
              { id: "import", label: "Import", icon: <ImagesIcon size={14} />, disabled: false },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={input === t.id}
              disabled={t.disabled}
              className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-[11px] text-[12.5px] font-semibold transition-colors"
              style={{
                background: input === t.id ? "var(--surface-3)" : "transparent",
                color: input === t.id ? "var(--text)" : "var(--text-2)",
                opacity: t.disabled ? 0.4 : 1,
              }}
              onClick={() => startCapture(t.id)}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>

        <section className="panel flex flex-col gap-3 p-3.5" aria-label="Capture plan">
          <div className="flex items-center justify-between">
            <h2 className="text-[13px] font-semibold">{r.label}</h2>
            <span className="num text-fg-3 text-[12px]">
              {Math.min(counts[ring], SHOTS_PER_RING)}/{SHOTS_PER_RING}
            </span>
          </div>
          <p className="text-fg-2 -mt-1.5 text-[12px] leading-[17px]">
            {r.howTo}
            {!camera && " Imported photos are added to this ring."}
          </p>
          <div className="flex justify-center">
            <RingDiagram counts={counts} active={ring} size={190} onPick={setRing} />
          </div>
          <div className="flex gap-1" role="radiogroup" aria-label="Ring">
            {RINGS.map((x) => (
              <button
                key={x.id}
                role="radio"
                aria-checked={x.id === ring}
                className="flex h-[46px] flex-1 flex-col items-center justify-center rounded-[10px] text-[11.5px] font-semibold transition-colors"
                style={{
                  background: x.id === ring ? "color-mix(in srgb, var(--aqua) 16%, var(--surface-3))" : "var(--surface-3)",
                  color: x.id === ring ? "var(--text)" : "var(--text-2)",
                }}
                onClick={() => setRing(x.id)}
              >
                {x.short}
                <span className="num text-fg-3 text-[10.5px] font-medium">
                  {counts[x.id] >= SHOTS_PER_RING ? "Done" : `${counts[x.id]} of ${SHOTS_PER_RING}`}
                </span>
              </button>
            ))}
          </div>
        </section>

        <div className="mt-auto flex flex-col gap-2">
          <div className="text-fg-2 text-center text-[12px]">
            <span className="num font-semibold" style={{ color: usable >= MIN_USABLE ? "var(--mint)" : "var(--text)" }}>
              {usable}
            </span>{" "}
            usable of {photos.length} · at least {MIN_USABLE} needed
            {pending > 0 && <span className="text-fg-3"> · saving {pending}…</span>}
          </div>
          <button className="chip" data-accent={usable >= MIN_USABLE ? "true" : undefined} disabled={photos.length === 0} onClick={() => setStep("review")}>
            Review photos
          </button>
        </div>
      </aside>
    </div>
  );
}
