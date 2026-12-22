// The bottle in use, as the dashboard's hero picture. In 3D (lazy-loaded
// three.js, only while the dashboard is open: closing it unmounts and fully
// disposes the renderer) or as a flat drawing when 3D is off or unavailable.
// The water shows what's *in the bottle*, not today's intake.

import { tidyLook, type Look } from "../../look/look";
import { lazy, Suspense, useMemo, useState } from "react";
import type { ModelSource } from "../../bottle3d/model";
import type { Profile } from "../../bottle3d/profile";
import { cavityOf, outlineOf, sampleById } from "../../bottle3d/samples";
import { getBackend } from "../../lib/backend";
import type { Cheer } from "../../hooks/usePet";
import type { BottleMood } from "../../lib/mood";
import type { PetState } from "../../lib/pet";
import type { Bottle } from "../../lib/types";
import { BottleSilhouette } from "../bottle/BottleSilhouette";
import type { CharmProps, ViewerState } from "../bottle/BottleViewer";
import { WaterGlass } from "../ui/WaterGlass";

const BottleViewer = lazy(() => import("../bottle/BottleViewer"));

const W = 100;
const H = 150;

/** Outline and cavity without loading three.js: a sample's own, or the one the Studio measured. */
function shapeOf(b: Bottle): { outline: Profile; cavity: Profile; tint: string } | null {
  if (b.kind === "sample" && b.sampleId) {
    const s = sampleById(b.sampleId);
    if (s) return { outline: outlineOf(s), cavity: cavityOf(s), tint: s.swatch };
  }
  if (b.profile && b.profile.outline.length > 1) return { outline: b.profile.outline, cavity: b.profile.cavity, tint: "var(--surface-3)" };
  return null;
}

/** The charms the bottle wears, as a stable object while they don't change. */
function useCharms(b: Bottle): CharmProps | undefined {
  const key = JSON.stringify(b.charms ?? null);
  return useMemo(
    () => (b.charms?.placements.length ? ({ placements: b.charms.placements, points: b.charms.points } as CharmProps) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );
}

/** The colours, finishes and stickers the bottle wears, stable while they don't change. */
function useLook(b: Bottle): Look {
  const key = JSON.stringify(b.charms?.look ?? null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => tidyLook(b.charms?.look), [key]);
}

/** A model source that stays the same object while the bottle's model doesn't change. */
function useSource(b: Bottle): ModelSource {
  const orientation = b.profile?.orientation ?? null;
  // The measured profile changes whenever the model or its orientation does (e.g. a rebuild).
  const key = `${b.id}|${b.kind}|${b.sampleId}|${JSON.stringify(b.profile)}`;
  return useMemo<ModelSource>(() => {
    if (b.kind === "sample") return { kind: "sample", id: b.sampleId ?? "sample-trail" };
    let cached: Promise<ArrayBuffer> | null = null;
    return {
      kind: "glb",
      name: `${b.name}.glb`,
      bytes: () => (cached ??= getBackend().then((be) => be.bottleModel(b.id))),
      // A scan is stood up the way the Studio did it (automatic gives the same result).
      orientation: b.kind === "scan" ? (orientation ?? "auto") : undefined,
    };
  }, [key]);
}

interface Props {
  bottle: Bottle;
  use3d: boolean;
  pet: PetState | null;
  mood: BottleMood;
  cheer: Cheer | null;
  /** Being poured from it right now: how much so far, and whether it's still going. */
  pour: { ml: number; holding: boolean };
}

export function ActiveBottle({ bottle, use3d, pet, mood, cheer, pour }: Props) {
  const fill = bottle.capacityMl ? Math.max(0, bottle.currentMl - pour.ml) / bottle.capacityMl : 0;
  const shape = shapeOf(bottle);
  const source = useSource(bottle);
  const charms = useCharms(bottle);
  const look = useLook(bottle);
  const [state, setState] = useState<ViewerState>({ status: "loading" });
  // No WebGL, or the model failed: draw it flat instead.
  const failed = state.status === "error";

  const flat = shape ? (
    <BottleSilhouette outline={shape.outline} cavity={shape.cavity} fill={fill} width={W * 0.62} height={H} tint={shape.tint} drink={bottle.drinkType} />
  ) : (
    // A model that hasn't been measured yet (open it once in the Studio).
    <WaterGlass ratio={fill} pourKey={0} width={W} />
  );

  if (!use3d || failed) {
    return (
      <div className="grid place-items-center" style={{ width: W, height: H }} aria-label={`${bottle.name}: ${bottle.currentMl} of ${bottle.capacityMl} ml`}>
        {flat}
      </div>
    );
  }
  return (
    <div className="relative" style={{ width: W, height: H }}>
      {state.status !== "ready" && <div className="absolute inset-0 grid place-items-center">{flat}</div>}
      <Suspense fallback={null}>
        <BottleViewer
          source={source}
          fill={fill}
          drink={bottle.drinkType}
          ice={bottle.ice}
          pet={pet}
          mood={mood}
          cheer={cheer}
          // It falls over the whole dashboard instead.
          confetti={false}
          pouring={pour.holding}
          seeThrough
          autoRotate={false}
          pan={false}
          // The canvas is small; full device resolution would be wasted work.
          maxPixelRatio={2}
          // ~150 px tall: a 512² texture is already more than it can show.
          maxTextureSize={512}
          onState={setState}
          charms={charms}
          look={look}
          className="absolute inset-0"
          label={`${bottle.name}, ${Math.round(fill * 100)}% full. Drag to turn it.`}
        />
      </Suspense>
    </div>
  );
}
