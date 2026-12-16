// The sticker catalog. Pure data: each sticker is a small SVG drawing (a
// 100 × 100 view box) that `stickerArt.ts` turns into a die-cut image with a
// white border, used for both the 3D decal and the Studio card. Every sticker
// here is free to use; there's nothing to unlock.

export type StickerCategory = "cute" | "nature" | "minimal" | "motivational" | "food" | "seasonal" | "hydration";

export interface StickerDef {
  id: string;
  name: string;
  category: StickerCategory;
  /** SVG markup inside `<svg viewBox="0 0 100 100">`. Keep clear of the edge: the border goes there. */
  svg: string;
}

export const STICKER_CATEGORIES: { id: StickerCategory | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "cute", label: "Cute" },
  { id: "nature", label: "Nature" },
  { id: "minimal", label: "Minimal" },
  { id: "motivational", label: "Motivational" },
  { id: "food", label: "Food & fruit" },
  { id: "seasonal", label: "Seasonal" },
  { id: "hydration", label: "Hydration" },
];

const AQUA = "#55DDF2";
const NAVY = "#101C29";
const BLUE = "#328FAE";
const FONT = `font-family="ui-rounded, 'SF Pro Rounded', -apple-system, 'Segoe UI', system-ui, sans-serif" font-weight="800" text-anchor="middle"`;

/** Two dot eyes and a smile, centred on (cx, cy). */
const face = (cx: number, cy: number, s = 1, ink = NAVY) =>
  `<circle cx="${cx - 9 * s}" cy="${cy}" r="${3.4 * s}" fill="${ink}"/><circle cx="${cx + 9 * s}" cy="${cy}" r="${3.4 * s}" fill="${ink}"/>` +
  `<path d="M${cx - 5 * s} ${cy + 6 * s} q${5 * s} ${5 * s} ${10 * s} 0" stroke="${ink}" stroke-width="${2.8 * s}" fill="none" stroke-linecap="round"/>`;
const blush = (cx: number, cy: number, s = 1) =>
  `<ellipse cx="${cx - 15 * s}" cy="${cy + 5 * s}" rx="${4.5 * s}" ry="${2.6 * s}" fill="#FF8FA3" opacity=".75"/><ellipse cx="${cx + 15 * s}" cy="${cy + 5 * s}" rx="${4.5 * s}" ry="${2.6 * s}" fill="#FF8FA3" opacity=".75"/>`;
/** A text badge: a rounded pill with one or two lines. */
const badge = (fill: string, ink: string, lines: string[], size = 17) => {
  const ys = lines.length === 1 ? [57] : [46, 68];
  return (
    `<rect x="8" y="${lines.length === 1 ? 30 : 22}" width="84" height="${lines.length === 1 ? 40 : 56}" rx="${lines.length === 1 ? 20 : 22}" fill="${fill}"/>` +
    lines.map((t, i) => `<text x="50" y="${ys[i]}" font-size="${size}" fill="${ink}" ${FONT}>${t}</text>`).join("")
  );
};
const DROP = "M50 10 C50 10 22 44 22 62 a28 28 0 0 0 56 0 C78 44 50 10 50 10Z";

export const STICKERS: StickerDef[] = [
  // ── cute ──
  {
    id: "happy-drop",
    name: "Happy drop",
    category: "cute",
    svg: `<path d="${DROP}" fill="${AQUA}"/><path d="M36 50 q-6 10 -2 20" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" opacity=".8"/>${face(50, 62)}${blush(50, 62)}`,
  },
  {
    id: "sleepy-cloud",
    name: "Sleepy cloud",
    category: "cute",
    svg:
      `<path d="M26 72 a16 16 0 0 1 2-32 a22 22 0 0 1 42-4 a18 18 0 0 1 4 36Z" fill="#F4F8FF"/>` +
      `<path d="M38 56 q4 4 8 0 M56 56 q4 4 8 0" stroke="${NAVY}" stroke-width="2.8" fill="none" stroke-linecap="round"/>` +
      `<circle cx="51" cy="64" r="2.4" fill="${NAVY}"/>${blush(51, 58, 0.9)}` +
      `<text x="80" y="30" font-size="13" fill="${BLUE}" ${FONT}>z</text><text x="88" y="20" font-size="9" fill="${BLUE}" ${FONT}>z</text>`,
  },
  {
    id: "kitty",
    name: "Kitty",
    category: "cute",
    svg:
      `<path d="M20 40 L24 14 L42 30 Q50 28 58 30 L76 14 L80 40 Q86 52 82 64 Q74 86 50 86 Q26 86 18 64 Q14 52 20 40Z" fill="#FFC94D"/>` +
      `<path d="M27 22 L38 31 L28 34Z M73 22 L62 31 L72 34Z" fill="#FF8FA3"/>` +
      `<circle cx="38" cy="56" r="4" fill="${NAVY}"/><circle cx="62" cy="56" r="4" fill="${NAVY}"/>` +
      `<path d="M46 64 L54 64 L50 68Z" fill="#FF6B8A"/><path d="M50 68 q-4 6 -9 3 M50 68 q4 6 9 3" stroke="${NAVY}" stroke-width="2.4" fill="none" stroke-linecap="round"/>` +
      `<path d="M14 60 h14 M15 68 l13-3 M86 60 h-14 M85 68 l-13-3" stroke="${NAVY}" stroke-width="2" stroke-linecap="round"/>`,
  },
  {
    id: "heart-pal",
    name: "Heart pal",
    category: "cute",
    svg: `<path d="M50 84 C20 64 12 48 12 36 a19 19 0 0 1 38-6 a19 19 0 0 1 38 6 C88 48 80 64 50 84Z" fill="#FF6B8A"/><path d="M26 30 q4-8 12-8" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" opacity=".7"/>${face(50, 48, 1, "#5A1024")}`,
  },
  // ── nature ──
  {
    id: "leaf",
    name: "Leaf",
    category: "nature",
    svg: `<path d="M18 82 C18 40 44 16 84 16 C84 56 60 82 18 82Z" fill="#6CC56A"/><path d="M18 82 L70 30 M40 60 l-2-14 M52 48 l-1-12 M40 60 l14 0 M52 48 l12 0" stroke="#2F7A3A" stroke-width="3" stroke-linecap="round" fill="none"/>`,
  },
  {
    id: "daisy",
    name: "Daisy",
    category: "nature",
    svg:
      Array.from({ length: 10 }, (_, i) => `<ellipse cx="50" cy="26" rx="9" ry="18" fill="#fff" stroke="#E6E9EF" stroke-width="1" transform="rotate(${i * 36} 50 50)"/>`).join("") +
      `<circle cx="50" cy="50" r="14" fill="#FFC94D"/><circle cx="46" cy="46" r="3" fill="#FFE39A"/>`,
  },
  {
    id: "mountains",
    name: "Mountains",
    category: "nature",
    svg:
      `<circle cx="50" cy="50" r="40" fill="#BFEFFF"/><circle cx="66" cy="34" r="9" fill="#FFC94D"/>` +
      `<path d="M10 62 L36 32 L52 50 L62 40 L90 62 A40 40 0 0 1 10 62Z" fill="${BLUE}"/>` +
      `<path d="M36 32 L29 40 L36 38 L42 42Z M62 40 L57 45 L62 44 L67 46Z" fill="#fff"/>`,
  },
  {
    id: "wave",
    name: "Wave",
    category: "nature",
    svg:
      `<path d="M10 70 C10 40 30 18 56 18 C74 18 86 30 86 44 C86 54 78 60 70 60 C62 60 58 54 60 48 C50 50 46 62 54 72 Z" fill="${BLUE}"/>` +
      `<path d="M10 70 h80 v12 H10Z" fill="${AQUA}"/><path d="M28 40 q10-14 26-14" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" opacity=".75"/>`,
  },
  // ── minimal ──
  { id: "ring", name: "Ring", category: "minimal", svg: `<circle cx="50" cy="50" r="30" fill="none" stroke="${NAVY}" stroke-width="12"/>` },
  {
    id: "squiggle",
    name: "Squiggle",
    category: "minimal",
    svg: `<path d="M14 58 q9-22 18 0 t18 0 t18 0 t18 0" stroke="${AQUA}" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  },
  {
    id: "spark",
    name: "Spark",
    category: "minimal",
    svg: `<path d="M50 12 C53 38 62 47 88 50 C62 53 53 62 50 88 C47 62 38 53 12 50 C38 47 47 38 50 12Z" fill="#FFC94D"/>`,
  },
  {
    id: "half-moon",
    name: "Half moon",
    category: "minimal",
    svg: `<path d="M62 14 A36 36 0 1 0 86 62 A28 28 0 1 1 62 14Z" fill="${NAVY}"/>`,
  },
  // ── motivational ──
  { id: "sip-happens", name: "Sip happens", category: "motivational", svg: badge(AQUA, NAVY, ["sip", "happens"], 19) },
  { id: "you-got-this", name: "You got this", category: "motivational", svg: badge("#FF8FA3", "#4A0E1E", ["you got", "this!"], 18) },
  { id: "stay-wavy", name: "Stay wavy", category: "motivational", svg: badge(NAVY, AQUA, ["stay wavy"], 16) },
  { id: "keep-going", name: "Keep going", category: "motivational", svg: badge("#FFC94D", NAVY, ["keep", "going"], 19) },
  // ── food & fruit ──
  {
    id: "lemon",
    name: "Lemon slice",
    category: "food",
    svg:
      `<circle cx="50" cy="50" r="38" fill="#FFD84D"/><circle cx="50" cy="50" r="31" fill="#FFF3B0"/>` +
      Array.from({ length: 8 }, (_, i) => `<path d="M50 50 L50 23 A27 27 0 0 1 69.1 30.9Z" fill="#FFE066" stroke="#FFF3B0" stroke-width="2.5" transform="rotate(${i * 45} 50 50)"/>`).join(""),
  },
  {
    id: "strawberry",
    name: "Strawberry",
    category: "food",
    svg:
      `<path d="M50 88 C28 76 18 56 20 42 C22 30 36 26 50 30 C64 26 78 30 80 42 C82 56 72 76 50 88Z" fill="#FF4D5E"/>` +
      `<path d="M50 32 L36 20 L46 24 L50 12 L54 24 L64 20Z" fill="#4CB050"/>` +
      [
        [38, 46],
        [50, 44],
        [62, 46],
        [44, 58],
        [56, 58],
        [50, 70],
        [36, 62],
        [64, 62],
      ]
        .map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="1.8" ry="2.8" fill="#FFE7A0"/>`)
        .join(""),
  },
  {
    id: "watermelon",
    name: "Watermelon",
    category: "food",
    svg:
      `<path d="M10 34 H90 A40 40 0 0 1 10 34Z" fill="#3FA34D"/><path d="M16 34 H84 A34 34 0 0 1 16 34Z" fill="#fff"/><path d="M20 34 H80 A30 30 0 0 1 20 34Z" fill="#FF5A6E"/>` +
      [
        [36, 44],
        [50, 50],
        [64, 44],
        [43, 56],
        [57, 56],
      ]
        .map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="2" ry="3.4" fill="${NAVY}"/>`)
        .join(""),
  },
  {
    id: "cherries",
    name: "Cherries",
    category: "food",
    svg:
      `<path d="M34 64 Q40 36 60 16 M66 62 Q62 36 60 16" stroke="#4E7D2E" stroke-width="3.5" fill="none" stroke-linecap="round"/><path d="M60 16 q14 -4 20 6 q-12 4 -20 -6Z" fill="#6CC56A"/>` +
      `<circle cx="32" cy="70" r="15" fill="#E8304A"/><circle cx="68" cy="68" r="15" fill="#E8304A"/><circle cx="27" cy="65" r="4" fill="#fff" opacity=".6"/><circle cx="63" cy="63" r="4" fill="#fff" opacity=".6"/>`,
  },
  // ── seasonal ──
  {
    id: "snowflake",
    name: "Snowflake",
    category: "seasonal",
    svg:
      `<g stroke="${BLUE}" stroke-width="6" stroke-linecap="round" fill="none">` +
      Array.from({ length: 6 }, (_, i) => `<path d="M50 50 V14 M50 26 l-9-8 M50 26 l9-8" transform="rotate(${i * 60} 50 50)"/>`).join("") +
      `</g><circle cx="50" cy="50" r="6" fill="${BLUE}"/>`,
  },
  {
    id: "pumpkin",
    name: "Pumpkin",
    category: "seasonal",
    svg:
      `<path d="M50 26 q2-10 10-14" stroke="#4E7D2E" stroke-width="5" fill="none" stroke-linecap="round"/>` +
      `<ellipse cx="30" cy="56" rx="18" ry="28" fill="#F28A2E"/><ellipse cx="70" cy="56" rx="18" ry="28" fill="#F28A2E"/><ellipse cx="50" cy="56" rx="20" ry="30" fill="#FF9F43"/>` +
      `<path d="M40 52 l5-6 l5 6Z M52 52 l5-6 l5 6Z" fill="#5A2A05"/><path d="M38 64 q12 10 24 0 l-4 0 l-2 3 l-3-3 l-6 0 l-3 3 l-2-3Z" fill="#5A2A05"/>`,
  },
  {
    id: "summer-sun",
    name: "Summer sun",
    category: "seasonal",
    svg:
      Array.from({ length: 12 }, (_, i) => `<path d="M50 8 L55 22 L45 22Z" fill="#FFB020" transform="rotate(${i * 30} 50 50)"/>`).join("") +
      `<circle cx="50" cy="50" r="24" fill="#FFC94D"/>${face(50, 50, 0.9, "#6A3B00")}${blush(50, 50, 0.85)}`,
  },
  {
    id: "blossom",
    name: "Blossom",
    category: "seasonal",
    svg:
      Array.from({ length: 5 }, (_, i) => `<path d="M50 50 C36 40 36 18 46 14 L50 20 L54 14 C64 18 64 40 50 50Z" fill="#FFB7C9" transform="rotate(${i * 72} 50 50)"/>`).join("") +
      `<circle cx="50" cy="50" r="7" fill="#FF6B8A"/>` +
      Array.from({ length: 5 }, (_, i) => `<circle cx="50" cy="38" r="1.8" fill="#C2185B" transform="rotate(${i * 72 + 36} 50 50)"/>`).join(""),
  },
  // ── hydration ──
  {
    id: "drop",
    name: "Drop",
    category: "hydration",
    svg: `<path d="${DROP}" fill="${BLUE}"/><path d="M50 18 C50 18 30 46 30 60 a20 20 0 0 0 10 17" stroke="${AQUA}" stroke-width="6" fill="none" stroke-linecap="round"/><ellipse cx="62" cy="64" rx="5" ry="8" fill="#fff" opacity=".55"/>`,
  },
  {
    id: "water-glass",
    name: "Glass of water",
    category: "hydration",
    svg:
      `<path d="M26 16 H74 L68 84 Q67 88 62 88 H38 Q33 88 32 84Z" fill="#E8F8FF" stroke="${BLUE}" stroke-width="4" stroke-linejoin="round"/>` +
      `<path d="M30 42 Q40 38 50 42 T70 42 L66 84 H34Z" fill="${AQUA}"/><circle cx="46" cy="60" r="3" fill="#fff" opacity=".8"/><circle cx="56" cy="70" r="2" fill="#fff" opacity=".8"/>`,
  },
  {
    id: "h2o",
    name: "H₂O",
    category: "hydration",
    svg: `<circle cx="50" cy="50" r="38" fill="${NAVY}"/><text x="33" y="60" font-size="28" fill="${AQUA}" ${FONT}>H</text><text x="50" y="66" font-size="14" fill="${AQUA}" ${FONT}>2</text><text x="67" y="60" font-size="28" fill="${AQUA}" ${FONT}>O</text>`,
  },
  {
    id: "little-bottle",
    name: "Little bottle",
    category: "hydration",
    svg:
      `<rect x="40" y="10" width="20" height="10" rx="3" fill="${NAVY}"/><path d="M42 20 H58 V26 Q70 30 70 42 V82 Q70 88 64 88 H36 Q30 88 30 82 V42 Q30 30 42 26Z" fill="#E8F8FF" stroke="${BLUE}" stroke-width="3.5"/>` +
      `<path d="M32 52 H68 V82 Q68 86 64 86 H36 Q32 86 32 82Z" fill="${AQUA}"/>${face(50, 66, 0.75)}`,
  },
];

export const stickerById = (id: string) => STICKERS.find((s) => s.id === id);
