// The three built-in sample bottles. Pure data (no three.js), so the 2D
// fallback and gallery cards can draw them without loading the 3D engine.
//
// Units are centimetres. Each bottle is a list of lathe *segments* stacked
// bottom to top, each with its own material; the outline is their union.

import { insetProfile, type Profile, type Pt } from "./profile";

export type MaterialKey = "clearPlastic" | "glass" | "steel" | "powderCoat" | "capPlastic" | "silicone" | "wood";

export interface Segment {
  material: MaterialKey;
  /** Which customisable part this is (`PartDef.id`). */
  part: string;
  points: Profile;
  /** Vertical grip ribs between two heights, `depth` cm deep. */
  ribs?: { count: number; depth: number; y0: number; y1: number };
}

/** A part of the bottle the user can recolour and refinish. */
export interface PartDef {
  id: string;
  label: string;
  /** It wraps the water (so an opaque finish hides it and see-through applies). */
  wall?: boolean;
}

export interface SampleBottle {
  id: string;
  name: string;
  tagline: string;
  materialLabel: string;
  capacityMl: number;
  heightCm: number;
  segments: Segment[];
  /** Inner cavity: horizontal wall thickness, base thickness, and where it ends. */
  cavity: { wall: number; base: number; top: number };
  /** True when the real bottle hides its contents (steel); the viewer goes see-through. */
  opaque: boolean;
  /** Colours for materials that vary per bottle. */
  colors: Partial<Record<MaterialKey, string>>;
  /** Customisable parts, in the order the Studio lists them. */
  parts: PartDef[];
  extras?: "loop-handle"[];
  /** A swatch for 2D cards. */
  swatch: string;
}

/** Sample y ∈ [y0, y1] with `n` steps, r = f(t) for t ∈ [0, 1]. */
function curve(y0: number, y1: number, n: number, f: (t: number) => number): Pt[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    return [f(t), y0 + (y1 - y0) * t] as Pt;
  });
}
const ease = (t: number) => (1 - Math.cos(Math.PI * t)) / 2;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const SAMPLES: SampleBottle[] = [
  {
    id: "sample-trail",
    name: "Trail",
    tagline: "Clear sport bottle",
    materialLabel: "Tinted Tritan plastic",
    capacityMl: 750,
    heightCm: 25.8,
    segments: [
      {
        material: "clearPlastic",
        part: "body",
        points: [
          [0, 0],
          [3.0, 0],
          [3.42, 0.22],
          [3.6, 0.8],
          [3.6, 8.4],
          // Grip waist.
          ...curve(8.6, 13.6, 24, (t) => 3.6 - 0.34 * Math.sin(Math.PI * t) ** 2),
          [3.6, 17.4],
          // Shoulder into the neck.
          ...curve(17.6, 20.6, 20, (t) => lerp(3.6, 2.25, ease(t))),
          [2.25, 21.2],
        ],
      },
      {
        material: "capPlastic",
        part: "cap",
        points: [
          [2.25, 21.2],
          [2.58, 21.2],
          [2.62, 21.5],
          [2.62, 24.1],
          [2.42, 24.6],
          [1.15, 24.85],
        ],
        ribs: { count: 54, depth: 0.07, y0: 21.75, y1: 23.8 },
      },
      {
        material: "silicone",
        part: "spout",
        points: [
          [1.15, 24.85],
          [1.02, 25.5],
          [0.82, 25.8],
          [0, 25.82],
        ],
      },
    ],
    cavity: { wall: 0.16, base: 0.38, top: 20.9 },
    opaque: false,
    colors: { clearPlastic: "#9fd8ff", capPlastic: "#1c2229", silicone: "#5ad8ff" },
    parts: [
      { id: "body", label: "Body", wall: true },
      { id: "cap", label: "Cap" },
      { id: "spout", label: "Spout" },
    ],
    swatch: "#7cc8f5",
  },
  {
    id: "sample-summit",
    name: "Summit",
    tagline: "Insulated steel bottle",
    materialLabel: "Powder-coated stainless steel",
    capacityMl: 1000,
    heightCm: 29,
    segments: [
      {
        material: "steel",
        part: "trim",
        points: [
          [0, 0],
          [3.85, 0],
          [4.1, 0.18],
          [4.2, 0.62],
          [4.2, 0.95],
        ],
      },
      {
        material: "powderCoat",
        part: "body",
        points: [
          [4.2, 0.95],
          [4.2, 21.7],
        ],
      },
      {
        material: "steel",
        part: "trim",
        points: [
          [4.2, 21.7],
          ...curve(21.9, 24.5, 20, (t) => lerp(4.2, 3.05, ease(t))),
          [3.05, 25.0],
        ],
      },
      {
        material: "capPlastic",
        part: "lid",
        points: [
          [3.05, 25.0],
          [3.26, 25.0],
          [3.32, 25.3],
          [3.32, 28.3],
          [3.12, 28.85],
          [0, 29.0],
        ],
        ribs: { count: 60, depth: 0.07, y0: 25.6, y1: 27.9 },
      },
    ],
    cavity: { wall: 0.5, base: 1.0, top: 24.1 },
    opaque: true,
    colors: { powderCoat: "#5f8f86", capPlastic: "#20262c" },
    extras: ["loop-handle"],
    parts: [
      { id: "body", label: "Body", wall: true },
      { id: "trim", label: "Trim", wall: true },
      { id: "lid", label: "Lid" },
      { id: "handle", label: "Handle" },
    ],
    swatch: "#5f8f86",
  },
  {
    id: "sample-carafe",
    name: "Carafe",
    tagline: "Glass carafe",
    materialLabel: "Borosilicate glass, oak stopper",
    capacityMl: 500,
    heightCm: 19.1,
    segments: [
      {
        material: "glass",
        part: "body",
        points: [
          [0, 0],
          [2.7, 0],
          [3.08, 0.14],
          [3.3, 0.6],
          // Belly.
          ...curve(0.9, 9.6, 24, (t) => 3.3 + 0.32 * Math.sin(Math.PI * t) ** 2),
          // Taper into a long neck.
          ...curve(9.8, 14.2, 24, (t) => lerp(3.3, 1.55, ease(t))),
          [1.55, 15.9],
          [1.76, 16.2],
          [1.76, 16.5],
        ],
      },
      {
        material: "wood",
        part: "stopper",
        points: [
          [1.76, 16.5],
          [1.46, 16.5],
          [1.6, 17.1],
          [1.7, 18.5],
          [1.52, 18.95],
          [0, 19.1],
        ],
      },
    ],
    cavity: { wall: 0.2, base: 0.48, top: 15.7 },
    opaque: false,
    colors: { glass: "#e8fbf6", wood: "#b9895a" },
    parts: [
      { id: "body", label: "Body", wall: true },
      { id: "stopper", label: "Stopper" },
    ],
    swatch: "#a7d9cc",
  },
];

/** Each material's colour when a bottle doesn't choose one. */
export const DEFAULT_COLOR: Record<MaterialKey, string> = {
  clearPlastic: "#bfe6ff",
  glass: "#f1fbff",
  steel: "#d6dbe0",
  powderCoat: "#5f8f86",
  capPlastic: "#1c2229",
  silicone: "#5ad8ff",
  wood: "#b9895a",
};

/** A part's own colour on a sample bottle. */
export function partColor(b: SampleBottle, part: string): string {
  const key: MaterialKey | undefined = part === "handle" ? "capPlastic" : b.segments.find((s) => s.part === part)?.material;
  return key ? (b.colors[key] ?? DEFAULT_COLOR[key]) : "#cccccc";
}

export function sampleById(id: string): SampleBottle | undefined {
  return SAMPLES.find((s) => s.id === id);
}

/** The full exterior silhouette (all segments, consecutive duplicates removed). */
export function outlineOf(b: SampleBottle): Profile {
  const out: Pt[] = [];
  for (const s of b.segments) {
    for (const p of s.points) {
      const last = out[out.length - 1];
      if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
    }
  }
  return out;
}

export function cavityOf(b: SampleBottle): Profile {
  return insetProfile(outlineOf(b), b.cavity.wall, b.cavity.base, b.cavity.top);
}
