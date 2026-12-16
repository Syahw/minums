// The charm catalog: what charms exist and how they're earned. Pure data (no
// three.js) so the collection panel and unlock messages can use it without
// loading the 3D engine. Per-user state (unlocks, placements) lives in the
// database; this file ships with the app.

export type CharmCategory = "animals" | "food" | "nature" | "fantasy" | "seasonal" | "originals" | "accessories";
export type Rarity = "common" | "rare" | "epic" | "legendary";

/** How a charm's 3D model is made. */
export type CharmModelSource =
  /** Built in code (`src/charms/art`). */
  | { kind: "procedural"; id: string }
  /** A GLB bundled with the app: hook at the origin, hanging along −Y, facing +Z, in centimetres. */
  | { kind: "glb"; path: string };

export interface CharmDef {
  id: string;
  name: string;
  description: string;
  category: CharmCategory;
  rarity: Rarity;
  model: CharmModelSource;
  /** The achievement that unlocks it (see `hydration.rs`); null for free accessories everyone has. */
  unlock: { achievement: string; requirement: string } | null;
  /** Accent for cards and the unlock moment. */
  accent: string;
}

export const CATEGORIES: { id: CharmCategory | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "animals", label: "Animals" },
  { id: "food", label: "Food" },
  { id: "nature", label: "Nature" },
  { id: "fantasy", label: "Fantasy" },
  { id: "seasonal", label: "Seasonal" },
  { id: "originals", label: "Minums Originals" },
  { id: "accessories", label: "Accessories" },
];

export const RARITY_LABEL: Record<Rarity, string> = {
  common: "Common",
  rare: "Rare",
  epic: "Epic",
  legendary: "Legendary",
};

export const CHARMS: CharmDef[] = [
  {
    id: "droplet",
    name: "Droplet",
    description: "The Minums signature: a cheerful little drop of water.",
    category: "originals",
    rarity: "common",
    model: { kind: "procedural", id: "droplet" },
    unlock: { achievement: "hydration_hero", requirement: "Reach your daily goal for the first time." },
    accent: "#55DDF2",
  },
  {
    id: "berry",
    name: "Berry",
    description: "A sweet strawberry with a leafy cap.",
    category: "food",
    rarity: "common",
    model: { kind: "procedural", id: "berry" },
    unlock: { achievement: "consistency", requirement: "Reach your goal 3 days in a row." },
    accent: "#FF6F8E",
  },
  {
    id: "cloudy",
    name: "Cloudy",
    description: "A calm, fluffy cloud drifting along with you.",
    category: "nature",
    rarity: "rare",
    model: { kind: "procedural", id: "cloudy" },
    unlock: { achievement: "water_warrior", requirement: "Keep a 7-day streak." },
    accent: "#A9D4F5",
  },
  {
    id: "moonlight",
    name: "Moonlight",
    description: "A sleepy crescent moon with its own little star.",
    category: "fantasy",
    rarity: "epic",
    model: { kind: "procedural", id: "moonlight" },
    unlock: { achievement: "fortnight", requirement: "Keep a 14-day streak." },
    accent: "#FFE08A",
  },
  {
    id: "teddy",
    name: "Teddy",
    description: "A soft little bear for a whole month of sips.",
    category: "animals",
    rarity: "legendary",
    model: { kind: "procedural", id: "teddy" },
    unlock: { achievement: "monthly", requirement: "Keep a 30-day streak." },
    accent: "#D4A373",
  },
  // ── accessories: free for everyone ──
  {
    id: "bow",
    name: "Satin Bow",
    description: "A pink satin bow, tied right onto the hook.",
    category: "accessories",
    rarity: "common",
    model: { kind: "procedural", id: "bow" },
    unlock: null,
    accent: "#FF7AA2",
  },
  {
    id: "tassel",
    name: "Tassel",
    description: "A soft aqua tassel with a navy cap.",
    category: "accessories",
    rarity: "common",
    model: { kind: "procedural", id: "tassel" },
    unlock: null,
    accent: "#55DDF2",
  },
  {
    id: "carabiner",
    name: "Carabiner",
    description: "An orange clip for the trail-ready look.",
    category: "accessories",
    rarity: "common",
    model: { kind: "procedural", id: "carabiner" },
    unlock: null,
    accent: "#FF8A3D",
  },
  {
    id: "beads",
    name: "Bead Strand",
    description: "A string of glossy beads ending in a big aqua one.",
    category: "accessories",
    rarity: "common",
    model: { kind: "procedural", id: "beads" },
    unlock: null,
    accent: "#B59CF0",
  },
];

export const charmById = (id: string) => CHARMS.find((c) => c.id === id);

/** Charms everyone has (accessories). Mirrors `FREE_CHARMS` in `charms.rs`. */
export const FREE_CHARM_IDS = CHARMS.filter((c) => !c.unlock).map((c) => c.id);
/** Charms earned with achievements. */
export const EARNABLE = CHARMS.filter((c): c is CharmDef & { unlock: NonNullable<CharmDef["unlock"]> } => !!c.unlock);
