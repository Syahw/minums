// The finishes a bottle part can take, and the colour swatches offered. Pure
// data; `bottle3d/finishes.ts` turns a finish into a three.js material.

export type FinishId = "matte" | "glossy" | "transparent" | "frosted" | "steel" | "brushed" | "ceramic" | "soft-touch";

export interface FinishDef {
  id: FinishId;
  label: string;
  hint: string;
  /** You can see the water through it. */
  seeThrough: boolean;
}

export const FINISHES: FinishDef[] = [
  { id: "matte", label: "Matte", hint: "Flat, no shine", seeThrough: false },
  { id: "glossy", label: "Glossy", hint: "Shiny lacquer", seeThrough: false },
  { id: "transparent", label: "Clear", hint: "See-through plastic", seeThrough: true },
  { id: "frosted", label: "Frosted", hint: "Milky frosted glass", seeThrough: true },
  { id: "steel", label: "Steel", hint: "Polished stainless", seeThrough: false },
  { id: "brushed", label: "Brushed", hint: "Brushed metal", seeThrough: false },
  { id: "ceramic", label: "Ceramic", hint: "Glazed, smooth", seeThrough: false },
  { id: "soft-touch", label: "Soft-touch", hint: "Velvety rubber", seeThrough: false },
];

export const finishById = (id: string | null | undefined) => FINISHES.find((f) => f.id === id);

/** Colour presets: Minums' own first, then a friendly spread. */
export const SWATCHES: { color: string; name: string }[] = [
  { color: "#55ddf2", name: "Minums Aqua" },
  { color: "#328fae", name: "Lagoon" },
  { color: "#101c29", name: "Midnight" },
  { color: "#f5f3ee", name: "Cloud" },
  { color: "#1c2229", name: "Charcoal" },
  { color: "#ff8fa3", name: "Bubblegum" },
  { color: "#ff6b4a", name: "Coral" },
  { color: "#ffc94d", name: "Sunny" },
  { color: "#9be37a", name: "Lime" },
  { color: "#5f8f86", name: "Sage" },
  { color: "#b59cf0", name: "Lilac" },
  { color: "#c7a27a", name: "Sand" },
];
