// React wrapper around BottleScene. Import it lazily (React.lazy) so three.js
// lands in its own chunk and is only downloaded when a viewer is on screen.

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { GlbError, type GlbInfo } from "../../bottle3d/glb";
import { loadSource } from "../../bottle3d/loadModel";
import type { BottleModel, ModelSource, ModelStats } from "../../bottle3d/model";
import type { Quat } from "../../bottle3d/orient";
import { BottleScene, webglAvailable } from "../../bottle3d/scene";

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
  capture(): string | null;
}

interface Props {
  source: ModelSource;
  /** 0…1 by volume. */
  fill: number;
  seeThrough?: boolean;
  autoRotate?: boolean;
  interactive?: boolean;
  pan?: boolean;
  maxPixelRatio?: number;
  /** Shrink model textures larger than this (pixels per side). Small viewers need far less. */
  maxTextureSize?: number;
  onState?: (s: ViewerState) => void;
  className?: string;
  label?: string;
}

const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

const BottleViewer = forwardRef<ViewerHandle, Props>(function BottleViewer(
  { source, fill, seeThrough = true, autoRotate = false, interactive = true, pan = false, maxPixelRatio, maxTextureSize, onState, className, label },
  ref,
) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<BottleScene | null>(null);
  const fillRef = useRef(fill);
  fillRef.current = fill;
  const onStateRef = useRef(onState);
  onStateRef.current = onState;

  useImperativeHandle(ref, () => ({
    swirl: () => scene.current?.swirl(),
    resetView: () => scene.current?.resetView(),
    capture: () => scene.current?.capture() ?? null,
  }));

  // One renderer per mounted viewer; disposed (and its GL context released) on unmount.
  useEffect(() => {
    if (!host.current) return;
    if (!webglAvailable()) {
      onStateRef.current?.({ status: "error", message: "3D isn't available on this device.", webgl: false });
      return;
    }
    let s: BottleScene;
    try {
      s = new BottleScene(host.current, { interactive, pan, autoRotate, reducedMotion: reduced(), maxPixelRatio });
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
    onStateRef.current?.({ status: "loading" });
    loadSource(source, 4, maxTextureSize)
      .then(({ model, glb, orientation }) => {
        if (stale || scene.current !== s) return model.dispose();
        s.setModel(model, fillRef.current);
        onStateRef.current?.({
          status: "ready",
          stats: model.stats,
          glb,
          outline: model.outline,
          cavity: model.cavity,
          opaque: model.opaque,
          orientation,
        });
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

  useEffect(() => scene.current?.setFill(fill), [fill]);
  useEffect(() => scene.current?.setSeeThrough(seeThrough), [seeThrough]);
  useEffect(() => scene.current?.setAutoRotate(autoRotate), [autoRotate]);

  return <div ref={host} className={className} role="img" aria-label={label ?? "3D bottle"} />;
});

export default BottleViewer;
