import { CameraIcon, ImagesIcon } from "../../components/ui/Icons";
import { cameraSupported } from "../../scanner/camera";
import { MIN_USABLE, RINGS, SHOTS_PER_RING } from "../../scanner/plan";
import { startCapture, useScan } from "../../scanner/session";
import { RingDiagram } from "./RingDiagram";

const TIPS: { title: string; body: string; tone?: "warn" }[] = [
  {
    title: "Start with a matte, textured bottle",
    body: "Plastic with a print or a powder-coated bottle works best. Shiny steel, clear plastic and glass reflect or show through, which confuses reconstruction. Wrapping a sleeve or some masking tape around a shiny bottle helps a lot.",
    tone: "warn",
  },
  {
    title: "Soft, even light",
    body: "Daylight from a window to the side or a lamp bounced off a wall. Avoid hard shadows and bright reflections.",
  },
  {
    title: "A textured surface",
    body: "Put the bottle on a newspaper, a patterned cloth or a wooden table. Plain white backgrounds give the software nothing to track.",
  },
  {
    title: "Turn the bottle, not the camera",
    body: "With a laptop webcam, keep the camera still and turn the bottle about 30° between photos. A lazy Susan or a plate makes this easy. Keep the whole bottle in frame and other objects out of it.",
  },
];

export function PrepareStep() {
  const hasPhotos = useScan((s) => s.photos.length > 0);
  return (
    <div className="scroll flex-1 p-6">
      <div className="mx-auto flex max-w-[860px] gap-8">
        <div className="flex min-w-0 flex-1 flex-col gap-5">
          <div>
            <h1 className="text-[22px] leading-tight font-semibold tracking-[-0.02em]">Scan your bottle</h1>
            <p className="text-fg-2 mt-1.5 text-[13px] leading-[19px]">
              Take about {RINGS.length * SHOTS_PER_RING} photos around your bottle: {RINGS.length} rings of {SHOTS_PER_RING}, from different
              heights. Minums checks each photo for blur, light and repeats as you go. You need at least {MIN_USABLE} good ones.
            </p>
          </div>
          <ul className="flex flex-col gap-2.5">
            {TIPS.map((t) => (
              <li key={t.title} className="panel p-3.5">
                <div className="flex items-center gap-2 text-[13px] font-semibold">
                  {t.tone === "warn" && <span className="h-1.5 w-1.5 rounded-full" style={{ background: "var(--warm)" }} />}
                  {t.title}
                </div>
                <p className="text-fg-2 mt-1 text-[12.5px] leading-[18px]">{t.body}</p>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            <button className="chip" data-accent="true" disabled={!cameraSupported()} onClick={() => startCapture("camera")}>
              <CameraIcon size={15} /> {hasPhotos ? "Continue with the camera" : "Use the camera"}
            </button>
            <button className="chip" onClick={() => startCapture("import")} title="Photos from a phone or camera work best">
              <ImagesIcon size={15} /> Import photos
            </button>
            {!cameraSupported() && <span className="text-fg-3 text-[12px]">No camera access on this system. You can import photos instead.</span>}
          </div>
        </div>
        <aside className="flex w-[260px] shrink-0 flex-col gap-3">
          <div className="panel flex flex-col items-center gap-2 p-4">
            <RingDiagram counts={{ level: 0, high: 0, flipped: 0 }} active="level" size={200} demo />
            <div className="text-fg-3 text-center text-[11.5px] leading-[16px]">One photo every 30° on each ring</div>
          </div>
          <ol className="panel flex flex-col gap-2.5 p-3.5">
            {RINGS.map((r, i) => (
              <li key={r.id} className="flex gap-2.5">
                <span className="num text-fg-3 text-[12px] font-semibold">{i + 1}</span>
                <div>
                  <div className="text-[12.5px] font-semibold">{r.label}</div>
                  <div className="text-fg-2 text-[11.5px] leading-[16px]">{r.howTo}</div>
                </div>
              </li>
            ))}
          </ol>
        </aside>
      </div>
    </div>
  );
}
