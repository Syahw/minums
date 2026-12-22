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

/** How a charm is earned. Mirrors `charms.rs::CHARMS`; a test keeps them in step. */
export type CharmUnlock = (
  | { kind: "achievement"; id: string }
  | { kind: "challenge"; id: string }
  | { kind: "dailies"; count: number }
  | { kind: "collection"; id: string }
  /** A surprise from the weekly mystery. */
  | { kind: "mystery" }
) & { requirement: string };

export interface CharmDef {
  id: string;
  name: string;
  description: string;
  category: CharmCategory;
  rarity: Rarity;
  model: CharmModelSource;
  /** How it's earned; null for free accessories everyone has. */
  unlock: CharmUnlock | null;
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

const MYSTERY: CharmUnlock = { kind: "mystery", requirement: "A surprise from the weekly mystery: sip in 4 different hours on 5 days." };

export const CHARMS: CharmDef[] = [
  {
    id: "droplet",
    name: "Droplet",
    description: "The Minums signature: a cheerful little drop of water.",
    category: "originals",
    rarity: "common",
    model: { kind: "procedural", id: "droplet" },
    unlock: { kind: "achievement", id: "hydration_hero", requirement: "Reach your daily goal for the first time." },
    accent: "#55DDF2",
  },
  {
    id: "berry",
    name: "Berry",
    description: "A sweet strawberry with a leafy cap.",
    category: "food",
    rarity: "common",
    model: { kind: "procedural", id: "berry" },
    unlock: { kind: "achievement", id: "consistency", requirement: "Reach your goal 3 days in a row." },
    accent: "#FF6F8E",
  },
  {
    id: "cloudy",
    name: "Cloudy",
    description: "A calm, fluffy cloud drifting along with you.",
    category: "nature",
    rarity: "rare",
    model: { kind: "procedural", id: "cloudy" },
    unlock: { kind: "achievement", id: "water_warrior", requirement: "Keep a 7-day streak." },
    accent: "#A9D4F5",
  },
  {
    id: "moonlight",
    name: "Moonlight",
    description: "A sleepy crescent moon with its own little star.",
    category: "fantasy",
    rarity: "epic",
    model: { kind: "procedural", id: "moonlight" },
    unlock: { kind: "achievement", id: "fortnight", requirement: "Keep a 14-day streak." },
    accent: "#FFE08A",
  },
  {
    id: "teddy",
    name: "Teddy",
    description: "A soft little bear for a whole month of sips.",
    category: "animals",
    rarity: "legendary",
    model: { kind: "procedural", id: "teddy" },
    unlock: { kind: "achievement", id: "monthly", requirement: "Keep a 30-day streak." },
    accent: "#D4A373",
  },
  // ── earned through challenges and collections ──
  {
    id: "little_sun",
    name: "Little Sun",
    description: "A beaming little sun for ten days of challenges.",
    category: "nature",
    rarity: "rare",
    model: { kind: "procedural", id: "little_sun" },
    unlock: { kind: "dailies", count: 10, requirement: "Finish 10 daily challenges." },
    accent: "#FFC94D",
  },
  {
    id: "frog",
    name: "Frog",
    description: "A happy green frog who loves a good splash.",
    category: "animals",
    rarity: "rare",
    model: { kind: "procedural", id: "frog" },
    unlock: { kind: "challenge", id: "w_goal5", requirement: "Finish the weekly challenge “Five-goal week”." },
    accent: "#7BD36B",
  },
  {
    id: "starry",
    name: "Starry",
    description: "A twinkling star for a month of goals.",
    category: "fantasy",
    rarity: "epic",
    model: { kind: "procedural", id: "starry" },
    unlock: { kind: "challenge", id: "m_goal20", requirement: "Finish the monthly challenge “Twenty goals”." },
    accent: "#FFD84D",
  },
  {
    id: "penguin",
    name: "Penguin",
    description: "A cosy penguin in a winter scarf.",
    category: "seasonal",
    rarity: "epic",
    model: { kind: "procedural", id: "penguin" },
    unlock: { kind: "challenge", id: "s_winter_goal", requirement: "Winter Sips: reach your goal on 15 days." },
    accent: "#5B8DEF",
  },
  {
    id: "cocoa",
    name: "Cocoa",
    description: "A warm mug of cocoa with a marshmallow on top.",
    category: "seasonal",
    rarity: "rare",
    model: { kind: "procedural", id: "cocoa" },
    unlock: { kind: "challenge", id: "s_winter_days", requirement: "Winter Sips: log drinks on 30 days." },
    accent: "#B07A55",
  },
  {
    id: "rainbow",
    name: "Rainbow",
    description: "The reward for gathering every Sky Friend.",
    category: "fantasy",
    rarity: "legendary",
    model: { kind: "procedural", id: "rainbow" },
    unlock: { kind: "collection", id: "sky", requirement: "Complete the Sky Friends collection." },
    accent: "#FF8FA3",
  },
  // ── surprises from the weekly mystery (which one is decided when it's earned) ──
  {
    id: "whale",
    name: "Whale",
    description: "A round little whale, caught mid-spout.",
    category: "animals",
    rarity: "rare",
    model: { kind: "procedural", id: "whale" },
    unlock: MYSTERY,
    accent: "#5B9BE8",
  },
  {
    id: "mushroom",
    name: "Mushroom",
    description: "A sleepy toadstool under a spotted cap.",
    category: "nature",
    rarity: "rare",
    model: { kind: "procedural", id: "mushroom" },
    unlock: MYSTERY,
    accent: "#EE5253",
  },
  {
    id: "donut",
    name: "Donut",
    description: "Pink icing, plenty of sprinkles, no regrets.",
    category: "food",
    rarity: "rare",
    model: { kind: "procedural", id: "donut" },
    unlock: MYSTERY,
    accent: "#FF9EC4",
  },
  {
    id: "cactus",
    name: "Cactus",
    description: "A pocket cactus in bloom. It knows about pacing its water.",
    category: "nature",
    rarity: "epic",
    model: { kind: "procedural", id: "cactus" },
    unlock: MYSTERY,
    accent: "#58B368",
  },
  {
    id: "ghost",
    name: "Ghost",
    description: "A shy little ghost with a soft glow.",
    category: "fantasy",
    rarity: "epic",
    model: { kind: "procedural", id: "ghost" },
    unlock: MYSTERY,
    accent: "#B9A6FF",
  },
  {
    id: "duck",
    name: "Duck",
    description: "The bath-time classic, gone travelling.",
    category: "animals",
    rarity: "legendary",
    model: { kind: "procedural", id: "duck" },
    unlock: MYSTERY,
    accent: "#FFD23F",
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

/** Charms the weekly mystery can turn out to be. They're kept secret until found. */
export const isMystery = (c: CharmDef) => c.unlock?.kind === "mystery";
