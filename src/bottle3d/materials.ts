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
 * Clear materials: the wall itself is nearly invisible face-on and gains body
 * toward grazing angles (Fresnel), while reflections are added at full
 * strength whatever the opacity. Plain opacity would dim the highlights along
 * with the wall, which is what makes cheap glass look like grey haze.
 */
export function fresnelEdges<M extends MeshPhysicalMaterial>(m: M, edgeAlpha: number, power = 2.6, glow = 0.1): M {
  m.premultipliedAlpha = true;
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <opaque_fragment>",
        /* glsl */ `
        float mFr = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), ${power.toFixed(2)});
        float mA = mix(diffuseColor.a, ${edgeAlpha.toFixed(3)}, mFr);
        vec3 mSpec = max(outgoingLight - totalDiffuse, vec3(0.0));
        mSpec *= 1.0 - 0.55 * mFr; // grazing light mostly passes along the wall
        gl_FragColor = vec4(mSpec + (totalDiffuse + diffuseColor.rgb * mFr * ${glow.toFixed(3)}) * mA, 1.0);`,
      )
      // Already premultiplied. The canvas blends display values, where several
      // faint reflections would add up to a haze: fade the faint ones out.
      // Highlights also cover what is behind them.
      .replace(
        "#include <premultiplied_alpha_fragment>",
        "gl_FragColor.rgb *= clamp(1.5 * max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b)), 0.0, 1.0);\ngl_FragColor.a = clamp(max(mA, max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b))), 0.0, 1.0);",
      );
  };
  m.customProgramCacheKey = () => `fresnel-${edgeAlpha}-${power}-${glow}`;
  return m;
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
          transparent: true,
          opacity: 0.022,
          side: DoubleSide,
          depthWrite: false,
          envMapIntensity: 0.9,
        }),
        0.42,
        3.6,
      );
    case "glass":
      return fresnelEdges(
        new MeshPhysicalMaterial({
          color: new Color(color ?? "#f1fbff"),
          roughness: 0.02,
          metalness: 0,
          ior: 1.5,
          transparent: true,
          opacity: 0.022,
          side: DoubleSide,
          depthWrite: false,
          envMapIntensity: 1,
        }),
        0.36,
        4,
        0.06,
      );
    case "steel":
      return new MeshStandardMaterial({ color: new Color(color ?? "#d6dbe0"), metalness: 1, roughness: 0.26, envMapIntensity: 1.1 });
    case "powderCoat":
      return new MeshPhysicalMaterial({
        color: new Color(color ?? "#5f8f86"),
        metalness: 0.05,
        roughness: 0.55,
        bumpMap: grainTexture(),
        bumpScale: 0.3,
        clearcoat: 0.25,
        clearcoatRoughness: 0.5,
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

/** Repeatable noise in 0…1. */
function noise(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

/** Oak with the grain running up the stopper. It wraps round without a seam. */
function woodTexture(base: string): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = base;
  g.fillRect(0, 0, c.width, c.height);
  const rnd = noise(7);
  const line = (x: number, sway: number, phase: number) => {
    // Drawn again one turn over, so a line crossing the edge continues.
    for (const dx of [-c.width, 0, c.width]) {
      g.beginPath();
      for (let y = 0; y <= c.height; y += 16) g.lineTo(x + dx + Math.sin(y * 0.014 + phase) * sway, y);
      g.stroke();
    }
  };
  // Broad growth bands, then fine fibres, then short dark pores.
  for (let i = 0; i < 38; i++) {
    g.strokeStyle = rnd() > 0.45 ? "rgba(96,56,22,0.10)" : "rgba(255,228,184,0.12)";
    g.lineWidth = 6 + rnd() * 22;
    line(rnd() * c.width, 5, rnd() * 6);
  }
  for (let i = 0; i < 300; i++) {
    g.strokeStyle = rnd() > 0.5 ? "rgba(74,40,14,0.17)" : "rgba(255,236,204,0.11)";
    g.lineWidth = 0.6 + rnd() * 1.4;
    line(rnd() * c.width, 4, rnd() * 6);
  }
  g.fillStyle = "rgba(58,30,10,0.34)";
  for (let i = 0; i < 520; i++) g.fillRect(rnd() * c.width, rnd() * c.height, 1.2, 5 + rnd() * 16);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Fine grain for powder coat, as a bump map. */
function grainTexture(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const img = g.createImageData(128, 128);
  const rnd = noise(23);
  for (let i = 0; i < img.data.length; i += 4) {
    img.data[i] = img.data[i + 1] = img.data[i + 2] = 96 + rnd() * 128;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(12, 10);
  t.anisotropy = 4;
  return t;
}

/** Remembers each material's original look so see-through mode is reversible. */
type Look = Pick<Material, "transparent" | "opacity" | "depthWrite" | "onBeforeCompile" | "customProgramCacheKey">;
const looks = new WeakMap<Material, Look>();

/**
 * Make opaque walls translucent: a window in the middle that closes toward the
 * edges, so the bottle keeps its colour, sheen and shape around the water.
 */
export function setSeeThrough(materials: Material[], on: boolean, opacity = 0.3, edge = 0.96) {
  for (const m of materials) {
    if (!looks.has(m)) {
      const { transparent, opacity: o, depthWrite, onBeforeCompile, customProgramCacheKey } = m;
      looks.set(m, { transparent, opacity: o, depthWrite, onBeforeCompile, customProgramCacheKey });
    }
    const orig = looks.get(m)!;
    Object.assign(m, orig);
    if (on && !orig.transparent) {
      m.transparent = true;
      m.depthWrite = false;
      m.opacity = opacity;
      // Unlit materials (some imported models) have no normal to work from.
      if (m instanceof MeshStandardMaterial) {
        m.onBeforeCompile = (shader) => {
          shader.fragmentShader = shader.fragmentShader.replace(
            "#include <opaque_fragment>",
            /* glsl */ `#include <opaque_fragment>
            float mFacing = abs(dot(normalize(normal), normalize(vViewPosition)));
            gl_FragColor.a = mix(${edge.toFixed(3)}, diffuseColor.a, smoothstep(0.35, 0.95, mFacing));`,
          );
        };
        m.customProgramCacheKey = () => `see-through-${edge}`;
      } else m.opacity = 0.42;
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
