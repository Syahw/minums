// Finishes as PBR materials: the difference is in roughness, metalness,
// clearcoat, sheen and opacity, not just colour. Like the sample materials,
// clear finishes avoid `transmission` (an extra full-scene render pass every
// frame); Fresnel-weighted opacity reads as plastic or glass for far less.

import { CanvasTexture, Color, DoubleSide, type Material, MeshPhysicalMaterial, MeshStandardMaterial, RepeatWrapping } from "three";
import type { FinishId } from "../look/finishes";
import { fresnelEdges } from "./materials";

export function makeFinish(id: FinishId, color: string): Material {
  const c = new Color(color);
  switch (id) {
    case "matte":
      return new MeshStandardMaterial({ color: c, roughness: 0.88, metalness: 0, envMapIntensity: 0.7 });
    case "glossy":
      return new MeshPhysicalMaterial({ color: c, roughness: 0.3, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.2 });
    case "transparent":
      return fresnelEdges(
        new MeshPhysicalMaterial({
          color: c,
          roughness: 0.08,
          metalness: 0,
          clearcoat: 1,
          clearcoatRoughness: 0.05,
          transparent: true,
          opacity: 0.16,
          side: DoubleSide,
          depthWrite: false,
          envMapIntensity: 1.5,
        }),
        0.7,
      );
    case "frosted":
      // Diffuse, milky and mostly opaque at the edges: rough, not glassy.
      return fresnelEdges(
        new MeshPhysicalMaterial({
          color: c,
          roughness: 0.72,
          metalness: 0,
          transparent: true,
          opacity: 0.5,
          side: DoubleSide,
          depthWrite: false,
          sheen: 0.5,
          sheenRoughness: 0.9,
          sheenColor: new Color("#ffffff"),
        }),
        0.92,
        1.8,
        0.06,
      );
    case "steel":
      // Metals take their colour from reflections; keep it bright so it stays metal.
      return new MeshStandardMaterial({ color: c.lerp(new Color("#ffffff"), 0.35), metalness: 1, roughness: 0.16, envMapIntensity: 1.2 });
    case "brushed":
      return new MeshStandardMaterial({
        color: c.lerp(new Color("#ffffff"), 0.25),
        metalness: 1,
        roughness: 1,
        roughnessMap: brushedTexture(),
        envMapIntensity: 1.1,
      });
    case "ceramic":
      // A rough body under a glassy glaze.
      return new MeshPhysicalMaterial({ color: c, roughness: 0.55, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 0.9 });
    case "soft-touch":
      return new MeshPhysicalMaterial({
        color: c,
        roughness: 0.96,
        metalness: 0,
        sheen: 0.7,
        sheenRoughness: 0.85,
        sheenColor: c.clone().lerp(new Color("#ffffff"), 0.55),
        envMapIntensity: 0.5,
      });
  }
}

/**
 * Fine streaks running round the bottle (lathe UVs: u goes round, v goes up),
 * as a roughness map, so highlights smear like brushed metal. Tiny: 8 × 256.
 */
function brushedTexture(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 8;
  c.height = 256;
  const g = c.getContext("2d")!;
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let y = 0; y < c.height; y++) {
    const v = Math.round(255 * (0.28 + rnd() * 0.22));
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(0, y, c.width, 1);
  }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(1, 3);
  return t;
}
