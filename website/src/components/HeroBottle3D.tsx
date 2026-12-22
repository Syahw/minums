// The hero's 3D bottle. It runs the app's own Bottle Studio engine
// (`../../../src/bottle3d`), so what visitors see is the real thing: the same
// bottles, finishes, water simulation, stickers and charms.
//
// Import it lazily: three.js and the engine are a separate chunk.

import { useEffect, useRef, useState } from "react";
import { buildSample } from "../../../src/bottle3d/buildSample";
import { sampleById } from "../../../src/bottle3d/samples";
import { BottleScene, webglAvailable } from "../../../src/bottle3d/scene";
import { autoPlace, newPlacement, type Placement } from "../../../src/charms/design";
import type { Look, PartLook } from "../../../src/look/look";
import type { HeroBottleId, HeroBottleProps, HeroFinishId } from "./heroBottle";

/** The direction the bottle first faces (the engine's opening camera angle). */
const FRONT = 0.55;

/** Colours of the parts around the body, picked to flatter any body colour. */
const PARTS: Record<HeroBottleId, PartLook[]> = {
  summit: [
    { part: "lid", color: "#17212e", finish: "soft-touch" },
    { part: "handle", color: "#17212e", finish: "soft-touch" },
  ],
  trail: [{ part: "cap", color: "#17212e" }],
  carafe: [],
};

/** Where the two stickers sit, as a fraction of each bottle's height. */
const STICKER_Y: Record<HeroBottleId, [number, number]> = {
  summit: [0.47, 0.27],
  trail: [0.56, 0.24],
  carafe: [0.4, 0.2],
};

function bodyLook(bottle: HeroBottleId, color: string, finish: HeroFinishId, peek: boolean): PartLook {
  // Trail and Carafe are clear by nature: seeing inside them is their own
  // tinted plastic or glass, not a painted wall gone translucent.
  if (peek && bottle !== "summit" && (finish === "glossy" || finish === "soft-touch")) return { part: "body", color };
  return { part: "body", color, finish };
}

function lookOf(p: HeroBottleProps): Look {
  const [top, low] = STICKER_Y[p.bottleId];
  return {
    parts: [bodyLook(p.bottleId, p.color, p.finish, p.peekWater), ...PARTS[p.bottleId]],
    stickers: p.showStickers
      ? [
          { key: "drop", stickerId: "happy-drop", angle: FRONT - 0.08, y: top, rotation: -0.1, size: 1.05 },
          { key: "wavy", stickerId: "stay-wavy", angle: FRONT + 0.3, y: low, rotation: 0.08, size: 0.95 },
          { key: "daisy", stickerId: "daisy", angle: FRONT + Math.PI, y: top, rotation: 0.15, size: 1 },
          { key: "sip", stickerId: "sip-happens", angle: FRONT + Math.PI - 0.35, y: low, rotation: -0.08, size: 1 },
        ]
      : [],
  };
}

export default function HeroBottle3D(props: HeroBottleProps) {
  const { bottleId, color, finish, showStickers, charms, peekWater, waterFill } = props;
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<BottleScene | null>(null);
  const [failed, setFailed] = useState(false);
  const latest = useRef(props);
  latest.current = props;

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    if (!webglAvailable()) return setFailed(true);
    try {
      scene.current = new BottleScene(el, {
        embedded: true,
        shadow: 0.6,
        autoRotate: true,
        reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      });
    } catch {
      return setFailed(true);
    }
    return () => {
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  useEffect(() => {
    const sample = sampleById(`sample-${bottleId}`);
    if (!scene.current || !sample) return;
    scene.current.setLook(lookOf(latest.current));
    scene.current.setModel(buildSample(sample), latest.current.waterFill);
  }, [bottleId]);

  useEffect(() => {
    scene.current?.setLook(lookOf(latest.current));
    scene.current?.setSeeThrough(peekWater);
  }, [bottleId, color, finish, showStickers, peekWater]);

  // Charms hang where the visitor is looking, the way the Studio places them.
  const worn = useRef<string[]>([]);
  useEffect(() => {
    const s = scene.current;
    if (!s) return;
    const placed: Placement[] = [];
    for (const id of charms) {
      const spot = autoPlace(s.charms.anchors, placed, s.facing());
      if (spot) placed.push(newPlacement(id, spot.anchorId, spot.position));
    }
    s.setCharms(placed);
    for (const id of charms) if (worn.current.length && !worn.current.includes(id)) s.charms.pop(id);
    worn.current = [...charms];
  }, [bottleId, charms]);

  useEffect(() => scene.current?.setFill(waterFill), [waterFill]);

  if (failed) {
    return (
      <div className="flex h-full w-full items-center justify-center">
        <img
          src="/images/screenshots/studio-style.webp"
          alt="Minums 3D Bottle Studio preview"
          className="max-h-full w-auto max-w-full rounded-2xl shadow-xl"
        />
      </div>
    );
  }

  return (
    <div
      ref={host}
      role="img"
      aria-label="Interactive 3D Minums bottle. Drag to rotate, tap to swirl the water."
      className="h-full w-full cursor-grab select-none active:cursor-grabbing"
    />
  );
}
