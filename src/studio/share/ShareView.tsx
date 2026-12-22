// The share card: the bottle with its charms, stickers and streak, as a
// picture or a short turning clip. The 3D canvas lies invisibly over the card
// (so dragging turns the bottle) and every frame it draws is copied into it.

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { asDesign } from "../../charms/design";
import type { ViewerHandle, ViewerState } from "../../components/bottle/BottleViewer";
import { Segmented, Toggle } from "../../components/ui/Controls";
import { CopyIcon, FilmIcon, UploadIcon } from "../../components/ui/Icons";
import { useMood } from "../../hooks/useMood";
import { usePet } from "../../hooks/usePet";
import { getBackend } from "../../lib/backend";
import { notify, selected, useStudio } from "../state";
import { BACKDROPS, drawCard, FORMATS, FRAMING, type BackdropId, type CardContent, type Format } from "./card";
import { CLIP_SECONDS, clipType, recordClip } from "./clip";

const BottleViewer = lazy(() => import("../../components/bottle/BottleViewer"));

/** The 3D canvas is drawn at half the card's size and twice the pixels. */
const DENSITY = 2;

const message = (e: unknown) => (e instanceof Error ? e.message : typeof e === "string" ? e : "Something went wrong.");
const png = (c: HTMLCanvasElement) =>
  new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("The picture couldn't be made."))), "image/png"));

export function ShareView() {
  const bottle = useStudio((s) => selected(s));
  const seeThrough = useStudio((s) => s.seeThrough);
  const snap = useStudio((s) => s.snap);
  const pet = usePet(snap);
  const mood = useMood(snap);
  const design = useMemo(() => asDesign(bottle.charms), [bottle.charms]);
  const charms = useMemo(() => ({ placements: design.placements, points: design.points }), [design]);

  const [format, setFormat] = useState<Format>("post");
  const [backdrop, setBackdrop] = useState<BackdropId>("deep");
  const [showStreak, setShowStreak] = useState(true);
  const [showName, setShowName] = useState(true);
  const [viewer, setViewer] = useState<ViewerState>({ status: "loading" });
  const [busy, setBusy] = useState<"picture" | "clip" | null>(null);
  const streak = snap?.streak.current ?? 0;
  const ready = viewer.status === "ready";

  const content: CardContent = { format, backdrop, streak: showStreak ? streak : 0, name: showName ? bottle.name : null };
  const contentRef = useRef(content);
  contentRef.current = content;
  const card = useRef<HTMLCanvasElement>(null);
  const source = useRef<HTMLCanvasElement | null>(null);
  const handle = useRef<ViewerHandle>(null);

  const draw = useCallback(() => {
    const g = card.current?.getContext("2d");
    if (g) drawCard(g, source.current, contentRef.current);
  }, []);
  const exporting = useMemo(
    () => ({
      pixelRatio: DENSITY,
      framing: FRAMING,
      onFrame: (canvas: HTMLCanvasElement) => {
        source.current = canvas;
        draw();
      },
    }),
    [draw],
  );
  // The words changed but the bottle didn't: the 3D canvas no longer holds its
  // last frame, so ask for a new one.
  const { streak: days, name } = content;
  useEffect(() => {
    draw();
    handle.current?.redraw();
  }, [draw, format, backdrop, days, name]);

  // Fit the card in the space there is.
  const room = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.4);
  const { w, h } = FORMATS[format];
  useEffect(() => {
    const el = room.current;
    if (!el) return;
    const measure = () => setScale(Math.max(0.1, Math.min(el.clientWidth / w, el.clientHeight / h)));
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, [w, h]);

  const recording = useRef<AbortController | null>(null);
  useEffect(() => () => recording.current?.abort(), []);
  // Another bottle or shape would jump into the middle of the clip.
  useEffect(() => () => recording.current?.abort(), [bottle.id, format]);

  const save = async (blob: Blob, ext: string) => {
    const b = await getBackend();
    const file = await b.saveShare(ext, await blob.arrayBuffer());
    notify(b.isNative ? `Saved “${file}” in Pictures › Minums.` : `Downloaded ${file}.`);
  };
  const run = async (kind: "picture" | "clip", job: () => Promise<void>) => {
    setBusy(kind);
    try {
      await job();
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) notify(message(e), "error");
    } finally {
      setBusy(null);
    }
  };

  const savePicture = () => run("picture", async () => save(await png(card.current!), "png"));
  const copyPicture = () =>
    run("picture", async () => {
      // Safari insists on being handed the promise, not the finished picture.
      await navigator.clipboard.write([new ClipboardItem({ "image/png": png(card.current!) })]);
      notify("Copied. Paste it anywhere.");
    });
  const clip = useMemo(clipType, []);
  const saveClip = () =>
    run("clip", async () => {
      const stop = new AbortController();
      recording.current = stop;
      try {
        handle.current?.turnFor(CLIP_SECONDS);
        handle.current?.swirl();
        const blob = await recordClip(card.current!, clip!.mime, stop.signal);
        await save(blob, clip!.ext);
      } finally {
        recording.current = null;
        handle.current?.turnFor(null);
      }
    });

  return (
    <>
      <main className="studio-stage relative min-w-0 flex-1 overflow-hidden" aria-label="Share card">
        <div ref={room} className="absolute inset-6 grid place-items-center">
          <div
            className="relative overflow-hidden"
            style={{ width: w * scale, height: h * scale, borderRadius: 20, boxShadow: "0 24px 60px -24px rgba(0,0,0,.6), 0 0 0 1px var(--line)" }}
          >
            <canvas ref={card} width={w} height={h} className="block h-full w-full" role="img" aria-label={`Share card for ${bottle.name}`} />
            <div
              className="absolute top-0 left-0 opacity-0"
              style={{ width: w / DENSITY, height: h / DENSITY, transform: `scale(${scale * DENSITY})`, transformOrigin: "0 0", pointerEvents: busy ? "none" : undefined }}
              aria-hidden
            >
              <Suspense fallback={null}>
                <BottleViewer
                  ref={handle}
                  source={bottle.source}
                  fill={bottle.capacityMl ? bottle.currentMl / bottle.capacityMl : 0}
                  drink={bottle.drinkType}
                  ice={bottle.ice}
                  pet={pet}
                  mood={mood}
                  seeThrough={seeThrough}
                  charms={charms}
                  look={design.look}
                  silent
                  exporting={exporting}
                  onState={setViewer}
                  className="absolute inset-0"
                />
              </Suspense>
            </div>
            {viewer.status === "loading" && (
              <div className="pointer-events-none absolute inset-0 grid place-items-center">
                <div className="spinner" aria-hidden />
              </div>
            )}
            {busy === "clip" && (
              <div className="absolute inset-x-0 bottom-0 h-1 bg-black/30" aria-hidden>
                <div className="share-progress h-full" style={{ animationDuration: `${CLIP_SECONDS}s` }} />
              </div>
            )}
          </div>
        </div>
      </main>
      <aside className="scroll flex w-[296px] shrink-0 flex-col gap-3 border-l border-[var(--line)] p-3" aria-label="Share options">
        <section className="panel flex flex-col gap-3 p-3.5">
          <h2 className="text-fg-2 text-[12px] font-semibold">Share {bottle.name}</h2>
          <Segmented
            label="Shape"
            value={format}
            options={(Object.keys(FORMATS) as Format[]).map((f) => ({ value: f, label: FORMATS[f].label }))}
            onChange={setFormat}
          />
          <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Background">
            {(Object.keys(BACKDROPS) as BackdropId[]).map((id) => {
              const b = BACKDROPS[id];
              const on = id === backdrop;
              return (
                <button key={id} role="radio" aria-checked={on} aria-label={b.label} title={b.label} onClick={() => setBackdrop(id)} className="flex flex-col items-center gap-1">
                  <span
                    className="h-11 w-full rounded-[10px]"
                    style={{ background: `linear-gradient(${b.top}, ${b.bottom})`, boxShadow: on ? "0 0 0 2px var(--surface), 0 0 0 4px var(--aqua)" : "inset 0 0 0 1px var(--line)" }}
                  />
                  <span className="text-[10.5px]" style={{ color: on ? "var(--aqua)" : "var(--text-3)" }}>
                    {b.label}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-between text-[12.5px]">
            <span>{streak > 0 ? `${streak}-day streak` : "Streak (none yet)"}</span>
            <Toggle label="Show the streak" checked={showStreak && streak > 0} onChange={(v) => streak > 0 && setShowStreak(v)} />
          </div>
          <div className="flex items-center justify-between text-[12.5px]">
            <span>Bottle name</span>
            <Toggle label="Show the bottle's name" checked={showName} onChange={setShowName} />
          </div>
        </section>
        <section className="panel flex flex-col gap-2 p-3.5">
          <button className="chip w-full" data-accent="true" disabled={!ready || !!busy} onClick={() => void savePicture()}>
            <UploadIcon size={14} className="rotate-180" /> Save picture
          </button>
          <button className="chip w-full" disabled={!ready || !!busy} onClick={() => void copyPicture()}>
            <CopyIcon size={14} /> Copy picture
          </button>
          {clip &&
            (busy === "clip" ? (
              <button className="chip w-full" onClick={() => recording.current?.abort()}>
                Recording… Cancel
              </button>
            ) : (
              <button className="chip w-full" disabled={!ready || !!busy} onClick={() => void saveClip()}>
                <FilmIcon size={14} /> Save a {CLIP_SECONDS}-second clip
              </button>
            ))}
          <p className="text-fg-3 text-[11px] leading-[15px]">
            Drag the bottle to turn it. How much you drink is never on the card, and nothing is uploaded: you choose where it goes.
          </p>
        </section>
      </aside>
    </>
  );
}
