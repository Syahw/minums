// PBR materials for the sample bottles. Transparent materials deliberately avoid
// `transmission` (it costs an extra full-scene render pass every frame); a low
// opacity with a clearcoat reflecting the environment reads as plastic or glass.

import {
  CanvasTexture,
  Color,
  DoubleSide,
  type Material,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
} from "three";
import { type MaterialKey } from "./samples";

export { DEFAULT_COLOR } from "./samples";

/**
 * Clear materials: opacity rises toward grazing angles (Fresnel), so walls
 * stay see-through face-on but pick up bright, defined edges like real glass
 * or plastic. Plain low opacity alone reads as a grey haze, because it also
 * dims the reflections.
 */
export function fresnelEdges<M extends MeshPhysicalMaterial>(m: M, edgeAlpha: number, power = 2.6, glow = 0.1): M {
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", fresnelGlsl(edgeAlpha, power, glow));
  };
  m.customProgramCacheKey = () => `fresnel-${edgeAlpha}-${power}-${glow}`;
  return m;
}

/** GLSL replacing `#include <opaque_fragment>`: Fresnel-weighted alpha and a faint edge glow. */
export function fresnelGlsl(edgeAlpha: number, power: number, glow: number) {
  return /* glsl */ `
      float mFr = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), ${power.toFixed(2)});
      gl_FragColor = vec4(outgoingLight + mFr * ${glow.toFixed(3)}, mix(diffuseColor.a, ${edgeAlpha.toFixed(3)}, mFr));`;
}

/** Materials that are see-through as made. */
export const CLEAR_MATERIALS: ReadonlySet<MaterialKey> = new Set(["clearPlastic", "glass"]);

export function makeMaterial(key: MaterialKey, color?: string): Material {
  switch (key) {
    case "clearPlastic":
      return fresnelEdges(
        new MeshPhysicalMaterial({
          color: new Color(color ?? "#bfe6ff"),
          roughness: 0.1,
          metalness: 0,
          clearcoat: 1,
          clearcoatRoughness: 0.05,
          transparent: true,
          opacity: 0.07,
          side: DoubleSide,
          depthWrite: false,
          envMapIntensity: 1.5,
        }),
        0.62,
      );
    case "glass":
      return fresnelEdges(
        new MeshPhysicalMaterial({
          color: new Color(color ?? "#f1fbff"),
          roughness: 0.02,
          metalness: 0,
          ior: 1.5,
          clearcoat: 1,
          clearcoatRoughness: 0.02,
          transparent: true,
          opacity: 0.05,
          side: DoubleSide,
          depthWrite: false,
          envMapIntensity: 1.8,
        }),
        0.7,
        2.2,
        0.14,
      );
    case "steel":
      return new MeshStandardMaterial({ color: new Color(color ?? "#d6dbe0"), metalness: 1, roughness: 0.26, envMapIntensity: 1.1 });
    case "powderCoat":
      return new MeshPhysicalMaterial({
        color: new Color(color ?? "#5f8f86"),
        metalness: 0.05,
        roughness: 0.62,
        clearcoat: 0.25,
        clearcoatRoughness: 0.6,
        sheen: 0.4,
        sheenRoughness: 0.8,
        sheenColor: new Color("#ffffff"),
      });
    case "capPlastic":
      return new MeshPhysicalMaterial({
        color: new Color(color ?? "#1c2229"),
        metalness: 0,
        roughness: 0.42,
        clearcoat: 0.4,
        clearcoatRoughness: 0.35,
      });
    case "silicone":
      return new MeshStandardMaterial({ color: new Color(color ?? "#5ad8ff"), roughness: 0.55, metalness: 0 });
    case "wood": {
      const map = woodTexture(color ?? "#b9895a");
      return new MeshStandardMaterial({ map, color: new Color("#ffffff"), roughness: 0.78, metalness: 0 });
    }
  }
}

/** A small procedural end-grain/side-grain texture so the stopper isn't flat. */
function woodTexture(base: string): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = base;
  g.fillRect(0, 0, c.width, c.height);
  // Deterministic pseudo-random grain lines.
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 46; i++) {
    const y = rnd() * c.height;
    g.strokeStyle = rnd() > 0.5 ? "rgba(70,40,15,0.22)" : "rgba(255,230,190,0.14)";
    g.lineWidth = 0.6 + rnd() * 1.6;
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= c.width; x += 16) g.lineTo(x, y + Math.sin(x * 0.03 + i) * 1.6);
    g.stroke();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** Remembers each material's original look so see-through mode is reversible. */
interface Look {
  transparent: boolean;
  opacity: number;
  depthWrite: boolean;
}
const looks = new WeakMap<Material, Look>();

export function setSeeThrough(materials: Material[], on: boolean, opacity = 0.42) {
  for (const m of materials) {
    if (!looks.has(m)) looks.set(m, { transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite });
    const orig = looks.get(m)!;
    if (on && !orig.transparent) {
      m.transparent = true;
      m.opacity = opacity;
      m.depthWrite = false;
    } else {
      m.transparent = orig.transparent;
      m.opacity = orig.opacity;
      m.depthWrite = orig.depthWrite;
    }
    m.needsUpdate = true;
  }
}

/** Dispose a material and any textures it owns. */
export function disposeMaterial(m: Material) {
  for (const v of Object.values(m)) {
    if (v && typeof v === "object" && "isTexture" in v) (v as { dispose(): void }).dispose();
  }
  m.dispose();
}
