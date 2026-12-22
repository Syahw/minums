// The drinks a bottle can hold and how each one looks. Pure data (no
// three.js), shared by the 3D water, the flat drawings and the pickers.
// Ids mirror `DRINK_TYPES` in `model.rs`. Every drink counts the same.

import type { DrinkType } from "../lib/types";

type Rgb = readonly [number, number, number];

export interface DrinkStyle {
  id: DrinkType;
  label: string;
  /** CSS colours, top and bottom, for flat drawings and swatches. */
  top: string;
  bottom: string;
  /** Light absorbed per bottle height travelled (linear RGB). */
  absorb: Rgb;
  /** Light the liquid scatters back, near the surface and at the base (linear RGB). */
  shallow: Rgb;
  deep: Rgb;
  /** How quickly it turns cloudy with distance. */
  murk: number;
  /** Colour of light it focuses on the walls and the table. */
  glint: Rgb;
  /** Bubbles per second while it's alive. */
  fizz: number;
}

export const DRINKS: readonly DrinkStyle[] = [
  {
    id: "water",
    label: "Water",
    top: "var(--water-top)",
    bottom: "var(--water-bottom)",
    absorb: [11, 3.2, 0.7],
    shallow: [0.012, 0.3, 0.56],
    deep: [0.002, 0.07, 0.5],
    murk: 7,
    glint: [0.3, 0.78, 1],
    fizz: 0,
  },
  {
    id: "sparkling",
    label: "Sparkling",
    top: "#c9f3f7",
    bottom: "#6cc4dc",
    absorb: [4.2, 1.1, 0.7],
    shallow: [0.1, 0.4, 0.48],
    deep: [0.03, 0.22, 0.36],
    murk: 5,
    glint: [0.6, 0.95, 1],
    fizz: 26,
  },
  {
    id: "tea",
    label: "Tea",
    top: "#e79a3c",
    bottom: "#a8501a",
    absorb: [1.3, 5.5, 17],
    shallow: [0.5, 0.16, 0.012],
    deep: [0.26, 0.05, 0.004],
    murk: 8,
    glint: [1, 0.6, 0.2],
    fizz: 0,
  },
  {
    id: "coffee",
    label: "Coffee",
    top: "#7a4a2b",
    bottom: "#2c1710",
    absorb: [16, 24, 36],
    shallow: [0.1, 0.038, 0.015],
    deep: [0.022, 0.0075, 0.004],
    murk: 30,
    glint: [0.42, 0.22, 0.1],
    fizz: 0,
  },
  {
    id: "juice",
    label: "Juice",
    top: "#ffc04a",
    bottom: "#f58a1f",
    absorb: [1.5, 7, 34],
    shallow: [0.98, 0.42, 0.02],
    deep: [0.85, 0.23, 0.006],
    murk: 26,
    glint: [1, 0.62, 0.16],
    fizz: 0,
  },
];

/** A drink's style; anything unknown (old or newer data) looks like water. */
export const drinkStyle = (id: string | null | undefined): DrinkStyle => DRINKS.find((d) => d.id === id) ?? DRINKS[0];

/** "Tea", "Iced tea", "Water with ice". */
export function contentsLabel(id: string, ice: boolean): string {
  const d = drinkStyle(id);
  if (!ice) return d.label;
  return d.id === "tea" || d.id === "coffee" ? `Iced ${d.label.toLowerCase()}` : `${d.label} with ice`;
}
