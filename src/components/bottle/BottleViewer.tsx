// React wrapper around BottleScene. Import it lazily (React.lazy) so three.js
// lands in its own chunk and is only downloaded when a viewer is on screen.

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { GlbError, type GlbInfo } from "../../bottle3d/glb";
import { loadSource } from "../../bottle3d/loadModel";
import type { BottleModel, ModelSource, ModelStats } from "../../bottle3d/model";
import type { Quat } from "../../bottle3d/orient";
import { BottleScene, type SceneOptions, webglAvailable } from "../../bottle3d/scene";
import type { Anchor } from "../../charms/anchors";
import type { CustomPoint, Placement } from "../../charms/design";
import type { DropTarget, EditorEvents } from "../../charms/editor";
import type { StickerEvents } from "../../bottle3d/stickerEditor";
import { NO_MOOD, type BottleMood } from "../../lib/mood";
import type { PetState } from "../../lib/pet";
import { playWater } from "../../lib/waterSound";
import { EMPTY_LOOK, type Look } from "../../look/look";

export type ViewerState =
  | { status: "loading" }
  | {
      status: "ready";
      stats: ModelStats;
      glb?: GlbInfo;
      outline: BottleModel["outline"];
      cavity: BottleModel["cavity"];
      opaque: boolean;
      /** Rotation applied to stand the model up, when one was requested. */
      orientation?: Quat;
    }
  | { status: "error"; message: string; webgl: boolean };

export interface ViewerHandle {
  swirl(): void;
  resetView(): void;
  /** Draw another frame. */
  redraw(): void;
  capture(): string | null;
  /** Turn steadily, one turn per `seconds`, or stop (null). For making a clip. */
  turnFor(seconds: number | null): void;
  /** A charm card is dragged over the viewer: where would it snap? */
  charmDragOver(clientX: number, clientY: number): DropTarget | null;
  charmDragEnd(): void;
  /** The angle round the bottle the camera looks from (for placing charms in view). */
  facing(): number;
}

/** Charms on the bottle, and editing them (Studio's Charms mode). */
export interface CharmProps {
  placements: Placement[];
  points?: CustomPoint[];
  /** When set, charms can be selected, dragged and dropped. */
  edit?: EditorEvents | null;
  selectedKey?: string | null;
  addingPoint?: boolean;
  /** Play the equip animation for this charm (`n` makes repeats distinct). */
  pop?: { key: string; n: number } | null;
  onAnchors?: (anchors: Anchor[]) => void;
}

/** Editing stickers on the bottle (Studio's Stickers section). */
export interface StickerEditProps {
  events: StickerEvents;
  selectedKey: string | null;
}

interface Props {
  source: ModelSource;
  /** 0…1 by volume. */
  fill: number;
  /** What the liquid is, and whether there's ice in it. */
  drink?: string;
  ice?: boolean;
  /** Who lives in the bottle. Pass a stable object. */
  pet?: PetState | null;
  /** The day's mood: dusk, snow, glow. Pass a stable object. */
  mood?: BottleMood;
  /** The companion celebrates each new one; three times over means the goal was reached. */
  cheer?: { n: number; times: number } | null;
  /** Confetti at the goal (the canvas has to be big enough for it). */
  confetti?: boolean;
  /** Never make a sound. */
  silent?: boolean;
  /** Drawing for an export: fixed for the lifetime of the viewer. */
  exporting?: Pick<SceneOptions, "pixelRatio" | "framing" | "onFrame">;
  /** Tip the bottle while it's being poured from. */
  pouring?: boolean;
  seeThrough?: boolean;
  autoRotate?: boolean;
  interactive?: boolean;
  pan?: boolean;
  maxPixelRatio?: number;
  /** Shrink model textures larger than this (pixels per side). Small viewers need far less. */
  maxTextureSize?: number;
  onState?: (s: ViewerState) => void;
  charms?: CharmProps;
  /** Colours, finishes and stickers. */
  look?: Look;
  /** When set, stickers can be selected and dragged (charm editing should be off). */
  stickerEdit?: StickerEditProps | null;
  className?: string;
  label?: string;
}

const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

const BottleViewer = forwardRef<ViewerHandle, Props>(function BottleViewer(
  {
    source,
    fill,
    drink = "water",
    ice = false,
    pet = null,
    mood = NO_MOOD,
    cheer = null,
    confetti = true,
    silent = false,
    exporting,
    pouring = false,
    seeThrough = true,
    autoRotate = false,
    interactive = true,
    pan = false,
    maxPixelRatio,
    maxTextureSize,
    onState,
    charms,
    look = EMPTY_LOOK,
    stickerEdit,
    className,
    label,
  },
  ref,
) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<BottleScene | null>(null);
  const fillRef = useRef(fill);
  fillRef.current = fill;
  const onStateRef = useRef(onState);
  onStateRef.current = onState;
  const lookRef = useRef(look);
  lookRef.current = look;
  /** The last "ready" state, re-sent when the look changes whether the bottle is opaque. */
  const ready = useRef<Extract<ViewerState, { status: "ready" }> | null>(null);

  useImperativeHandle(ref, () => ({
    swirl: () => scene.current?.swirl(),
    resetView: () => scene.current?.resetView(),
    redraw: () => scene.current?.redraw(),
    turnFor: (seconds) => scene.current?.turnFor(seconds),
    capture: () => scene.current?.capture() ?? null,
    charmDragOver: (x, y) => scene.current?.editCharms(editRef.current ?? NO_EDIT).dragOver(x, y) ?? null,
    charmDragEnd: () => scene.current?.editCharms(editRef.current ?? NO_EDIT).dragEnd(),
    facing: () => scene.current?.facing() ?? 0,
  }));
  const editRef = useRef(charms?.edit);
  editRef.current = charms?.edit;
  const anchorsRef = useRef(charms?.onAnchors);
  anchorsRef.current = charms?.onAnchors;

  // One renderer per mounted viewer; disposed (and its GL context released) on unmount.
  useEffect(() => {
    if (!host.current) return;
    if (!webglAvailable()) {
      onStateRef.current?.({ status: "error", message: "3D isn't available on this device.", webgl: false });
      return;
    }
    let s: BottleScene;
    try {
      s = new BottleScene(host.current, { interactive, pan, autoRotate, reducedMotion: reduced(), maxPixelRatio, onSound: silent ? undefined : playWater, ...exporting });
    } catch (e) {
      console.error("[minums] WebGL init failed", e);
      onStateRef.current?.({ status: "error", message: "3D couldn't start on this device.", webgl: false });
      return;
    }
    scene.current = s;
    const dev = window as unknown as { __bottleScene?: BottleScene };
    if (import.meta.env.DEV) dev.__bottleScene = s;
    return () => {
      s.dispose();
      scene.current = null;
      // Don't let the dev hook keep a disposed scene alive.
      if (dev.__bottleScene === s) delete dev.__bottleScene;
    };
    // Options are fixed for the lifetime of a viewer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // (Re)load the model when the source changes; stale loads are discarded.
  useEffect(() => {
    const s = scene.current;
    if (!s) return;
    let stale = false;
    ready.current = null;
    onStateRef.current?.({ status: "loading" });
    loadSource(source, 4, maxTextureSize)
      .then(({ model, glb, orientation }) => {
        if (stale || scene.current !== s) return model.dispose();
        s.setLook(lookRef.current);
        s.setModel(model, fillRef.current);
        anchorsRef.current?.([...s.charms.anchors]);
        ready.current = {
          status: "ready",
          stats: model.stats,
          glb,
          outline: model.outline,
          cavity: model.cavity,
          opaque: s.opaque,
          orientation,
        };
        onStateRef.current?.(ready.current);
      })
      .catch((e) => {
        if (stale) return;
        console.warn("[minums] model load failed", e);
        // Never leave the previous bottle on screen under an error.
        s.clear();
        onStateRef.current?.({
          status: "error",
          message: e instanceof GlbError ? e.message : "The model couldn't be displayed.",
          webgl: true,
        });
      });
    return () => {
      stale = true;
    };
  }, [source]);

  // Charms: what hangs on the bottle, the user's points, and editing.
  const placements = charms?.placements;
  const points = charms?.points;
  useEffect(() => {
    const s = scene.current;
    if (!s) return;
    s.charms.setCustomPoints(points ?? []);
    anchorsRef.current?.([...s.charms.anchors]);
  }, [points]);
  useEffect(() => scene.current?.setCharms(placements ?? []), [placements]);
  const editing = !!charms?.edit;
  useEffect(() => {
    const s = scene.current;
    if (!s) return;
    if (editing) s.editCharms(editRef.current!);
    else s.stopEditingCharms();
  }, [editing]);
  // Keep the editor's handlers current without recreating it.
  useEffect(() => {
    if (charms?.edit) scene.current?.editCharms(charms.edit);
  }, [charms?.edit]);
  const selectedKey = charms?.selectedKey ?? null;
  useEffect(() => scene.current?.charms.select(selectedKey), [selectedKey, placements]);
  const addingPoint = !!charms?.addingPoint;
  useEffect(() => {
    if (editing) scene.current?.editCharms(editRef.current!).setAddingPoint(addingPoint);
  }, [addingPoint, editing]);
  const pop = charms?.pop;
  useEffect(() => {
    if (pop) scene.current?.charms.pop(pop.key);
  }, [pop]);

  // The look: part colours and finishes, and stickers.
  useEffect(() => {
    const s = scene.current;
    if (!s) return;
    s.setLook(look);
    const r = ready.current;
    if (r && r.opaque !== s.opaque) {
      ready.current = { ...r, opaque: s.opaque };
      onStateRef.current?.(ready.current);
    }
  }, [look]);
  const stickerEvents = stickerEdit?.events;
  useEffect(() => {
    const s = scene.current;
    if (!s) return;
    if (stickerEvents) s.editStickers(stickerEvents);
    else s.stopEditingStickers();
  }, [stickerEvents]);
  const stickerKey = stickerEdit?.selectedKey ?? null;
  useEffect(() => scene.current?.stickers.select(stickerKey), [stickerKey, look]);

  useEffect(() => scene.current?.setContents({ type: drink, ice }), [drink, ice]);
  useEffect(() => scene.current?.setPet(pet), [pet]);
  // Not the one from before this viewer opened.
  const cheered = useRef(cheer?.n ?? 0);
  useEffect(() => {
    if (!cheer || cheer.n === cheered.current) return;
    cheered.current = cheer.n;
    if (cheer.times >= 3) scene.current?.celebrate(confetti);
    else scene.current?.cheer(cheer.times);
  }, [cheer, confetti]);
  useEffect(() => scene.current?.setMood(mood), [mood]);
  // Before the fill, which drains differently while pouring.
  useEffect(() => scene.current?.setPouring(pouring), [pouring]);
  useEffect(() => scene.current?.setFill(fill), [fill]);
  useEffect(() => scene.current?.setSeeThrough(seeThrough), [seeThrough]);
  useEffect(() => scene.current?.setAutoRotate(autoRotate), [autoRotate]);

  return <div ref={host} className={className} role="img" aria-label={label ?? "3D bottle"} />;
});

const NO_EDIT: EditorEvents = { onSelect: () => {}, onMove: () => {} };

export default BottleViewer;
