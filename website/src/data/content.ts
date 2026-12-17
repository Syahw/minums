export const REPO_OWNER = "Syahw";
export const REPO_NAME = "minums";
export const REPO_URL = `https://github.com/${REPO_OWNER}/${REPO_NAME}`;
export const RELEASES_URL = `${REPO_URL}/releases`;
export const LATEST_RELEASE_URL = `${REPO_URL}/releases/latest`;
export const ISSUES_URL = `${REPO_URL}/issues`;
export const FALLBACK_VERSION = "0.1.5";

export type IslandStateId = "compact" | "reminder" | "logged" | "today";

export interface IslandStageState {
  id: IslandStateId;
  label: string;
  caption: string;
  detail: string;
  image: string;
  width: number;
  height: number;
  /** Rendered display width inside the desktop mockup (px). */
  displayWidth: number;
}

export const ISLAND_STATES: IslandStageState[] = [
  {
    id: "compact",
    label: "Compact pill",
    caption: "Quiet until you need it.",
    detail: "Shows your daily progress and countdown to the next sip. Tap + to log your usual glass without opening a window.",
    image: "/images/screenshots/compact.png",
    width: 587,
    height: 133,
    displayWidth: 294,
  },
  {
    id: "reminder",
    label: "Reminder",
    caption: "Expands without stealing focus.",
    detail: "A gentle, rotating nudge with a suggested amount for the rest of your day, quick presets, Snooze, and Already drank.",
    image: "/images/screenshots/reminder.png",
    width: 887,
    height: 475,
    displayWidth: 420,
  },
  {
    id: "logged",
    label: "Logged",
    caption: "Instant confirmation, one-tap Undo.",
    detail: "The droplet fills, confirms your updated daily total, and tucks itself back into the compact pill a moment later.",
    image: "/images/screenshots/logged.png",
    width: 755,
    height: 259,
    displayWidth: 368,
  },
  {
    id: "today",
    label: "Dashboard",
    caption: "Full view, one click away.",
    detail: "Interactive tilting water glass or 3D bottle, custom ml entry, on-pace timeline, 7-day streak rings, and drink history.",
    image: "/images/screenshots/today.png",
    width: 919,
    height: 1315,
    displayWidth: 344,
  },
];

export interface ShowcaseTab {
  id: "today" | "insights" | "awards";
  label: string;
  eyebrow: string;
  title: string;
  description: string;
  bullets: string[];
  primaryImage: string;
  secondaryImage?: string;
  primaryAlt: string;
  secondaryAlt?: string;
}

export const SHOWCASE_TABS: ShowcaseTab[] = [
  {
    id: "today",
    label: "Today",
    eyebrow: "Daily dashboard",
    title: "Your hydration at a glance.",
    description:
      "Click the compact pill to expand a calm, self-contained dashboard. Log a custom amount, see whether you are ahead of pace, or inspect your 3D bottle's live water level.",
    bullets: [
      "Interactive water glass that tilts toward your cursor—or switch to your live 3D bottle",
      "On-pace timeline comparing today's drinks against your active hours",
      "7-day streak ring strip and per-entry undo or delete",
      "Quick pause controls (30 min, 1 h, 2 h, or until tomorrow)",
    ],
    primaryImage: "/images/screenshots/today.png",
    primaryAlt: "Minums Today dashboard showing 1,200 ml of 2,000 ml goal, pace timeline, and 13-day streak",
  },
  {
    id: "insights",
    label: "Insights",
    eyebrow: "Hydration patterns",
    title: "See when and how you actually hydrate.",
    description:
      "Review Day, Week, Month, and Trends views built purely from your local history. Minums surfaces plain-English observations about your rhythm without lecturing you.",
    bullets: [
      "Daily averages, goal hit rate, active streak, and lifetime litres logged",
      "Automatic pattern notes: peak drinking window, typical first & last drink, average gap",
      "Monthly goal bar chart with best and lightest day breakdowns",
      "100% computed locally from your SQLite database—zero cloud sync required",
    ],
    primaryImage: "/images/screenshots/insights.png",
    secondaryImage: "/images/screenshots/insights-month.png",
    primaryAlt: "Minums Insights Overview showing 1,902 ml daily average and hydration pattern cards",
    secondaryAlt: "Minums Insights Month chart showing daily intake bars reaching the 2,000 ml goal line",
  },
  {
    id: "awards",
    label: "Awards",
    eyebrow: "Challenges, medals & collections",
    title: "Consistency you can hang on your bottle.",
    description:
      "Hit streaks, finish daily and weekly challenges, and join seasonal events like Winter Sips. Earned rewards unlock 3D keychain charms you can try on directly in Bottle Studio.",
    bullets: [
      "10 collectible medals from First Sip to 30-day streak Ocean",
      "Rotating daily, weekly, monthly, and seasonal challenges with live progress",
      "Collections like Sky Friends that reward rare legendary charms",
      "Click any earned charm to open Bottle Studio and try it on immediately",
    ],
    primaryImage: "/images/screenshots/awards.png",
    primaryAlt: "Minums Awards tab showing Winter Sips seasonal event and daily hydration challenges",
  },
];

export interface StudioMode {
  id: "style" | "stickers" | "charms";
  label: string;
  title: string;
  description: string;
  image: string;
  alt: string;
  highlights: string[];
}

export const STUDIO_MODES: StudioMode[] = [
  {
    id: "style",
    label: "Style & Finishes",
    title: "Customise every part, down to the finish.",
    description:
      "Select the body, trim, lid, or handle independently. Pair 12 curated swatches—or any custom colour—with 8 realistic Three.js surface finishes.",
    image: "/images/screenshots/studio-style.webp",
    alt: "Minums Bottle Studio Style mode showing the Summit bottle in Minums Aqua Soft-touch finish",
    highlights: [
      "8 physical finishes: Matte, Glossy, Clear, Frosted, Steel, Brushed, Ceramic, Soft-touch",
      "Save multiple named designs per bottle and swap anytime",
      "Peek inside opaque bottles with the water-level toggle",
    ],
  },
  {
    id: "stickers",
    label: "Stickers",
    title: "Wrap-around decals that hug the bottle.",
    description:
      "Pick from curated sticker sets—cute, nature, minimal, hydration, seasonal—and drag them freely around the bottle cylinder, adjusting scale and tilt.",
    image: "/images/screenshots/studio-stickers.webp",
    alt: "Minums Bottle Studio Stickers mode showing droplet and stay wavy stickers applied to the 3D bottle",
    highlights: [
      "Up to 12 layered stickers per bottle design",
      "Click to place on the facing side, drag directly on the 3D mesh to reposition",
      "Stays mapped onto your dashboard companion bottle",
    ],
  },
  {
    id: "charms",
    label: "3D Charms",
    title: "Collectible keychain charms with real sway.",
    description:
      "Hook earned 3D charms and free accessories onto your bottle's neck ring or handle. Charms hang with gentle pendulum physics and track your unlock progress live.",
    image: "/images/screenshots/studio-charms.webp",
    alt: "Minums Bottle Studio Charms mode showing the Droplet and Satin Bow charms hanging from the bottle",
    highlights: [
      "11 earnable charms across Common, Rare, Epic, and Legendary tiers",
      "4 free accessories included for everyone: Satin Bow, Tassel, Carabiner, Bead Strand",
      "Live progress bars and season status on locked charms",
    ],
  },
];

export type CharmCategory = "streak" | "challenge" | "seasonal" | "free";

export interface CharmItem {
  id: string;
  name: string;
  rarity: "Common" | "Rare" | "Epic" | "Legendary" | "Free";
  category: CharmCategory;
  rule: string;
  image: string;
}

export const CHARM_SHOWCASE: CharmItem[] = [
  { id: "droplet", name: "Droplet", rarity: "Common", category: "streak", rule: "First daily goal", image: "/images/charms/droplet.png" },
  { id: "berry", name: "Berry", rarity: "Common", category: "streak", rule: "3-day streak", image: "/images/charms/berry.png" },
  { id: "cloudy", name: "Cloudy", rarity: "Rare", category: "streak", rule: "7-day streak", image: "/images/charms/cloudy.png" },
  { id: "moonlight", name: "Moonlight", rarity: "Epic", category: "streak", rule: "14-day streak", image: "/images/charms/moonlight.png" },
  { id: "teddy", name: "Teddy", rarity: "Legendary", category: "streak", rule: "30-day streak", image: "/images/charms/teddy.png" },
  { id: "little_sun", name: "Little Sun", rarity: "Rare", category: "challenge", rule: "10 daily quests", image: "/images/charms/little_sun.png" },
  { id: "frog", name: "Frog", rarity: "Rare", category: "challenge", rule: "Weekly challenge", image: "/images/charms/frog.png" },
  { id: "starry", name: "Starry", rarity: "Epic", category: "challenge", rule: "Monthly challenge", image: "/images/charms/starry.png" },
  { id: "rainbow", name: "Rainbow", rarity: "Legendary", category: "challenge", rule: "Sky Friends set", image: "/images/charms/rainbow.png" },
  { id: "penguin", name: "Penguin", rarity: "Epic", category: "seasonal", rule: "Winter Sips", image: "/images/charms/penguin.png" },
  { id: "cocoa", name: "Cocoa", rarity: "Rare", category: "seasonal", rule: "Winter Sips", image: "/images/charms/cocoa.png" },
  { id: "bow", name: "Satin Bow", rarity: "Free", category: "free", rule: "Included accessory", image: "/images/charms/bow.png" },
  { id: "tassel", name: "Tassel", rarity: "Free", category: "free", rule: "Included accessory", image: "/images/charms/tassel.png" },
  { id: "carabiner", name: "Carabiner", rarity: "Free", category: "free", rule: "Included accessory", image: "/images/charms/carabiner.png" },
  { id: "beads", name: "Bead Strand", rarity: "Free", category: "free", rule: "Included accessory", image: "/images/charms/beads.png" },
];

export interface FaqItem {
  question: string;
  answer: string;
}

export const FAQ_ITEMS: FaqItem[] = [
  {
    question: "Is Minums free and open source?",
    answer:
      "Yes. Minums is completely free and released under the MIT license on GitHub. There are no subscriptions, paywalls, or paid charm packs—every charm is earned by hydrating or included as a free accessory.",
  },
  {
    question: "Does Minums collect data or require an account?",
    answer:
      "No. Everything—your drink logs, streaks, bottle profiles, and custom designs—stays locally in a SQLite database on your computer. The only network request Minums makes is an optional, anonymous check to GitHub Releases for newer versions, which you can disable in Settings.",
  },
  {
    question: "Why does macOS say “Minums is damaged” or Windows show SmartScreen?",
    answer:
      "Minums is an independent open-source project and its builds aren't signed with a paid Apple Developer or Microsoft certificate yet. On Apple Silicon Macs, Gatekeeper labels downloaded unsigned apps as “damaged and can't be opened”—click Cancel, drag Minums to Applications, and run `xattr -dr com.apple.quarantine /Applications/Minums.app` once in Terminal. On Windows, click More info → Run anyway in SmartScreen.",
  },
  {
    question: "Does 3D bottle scanning work on Windows or Intel Macs?",
    answer:
      "On-device scanning uses Apple's Object Capture and currently requires macOS 13 or later on Apple Silicon. On Windows and Intel Macs, Bottle Studio still works in full—you can customise the three built-in bottles (Trail, Summit, Carafe) or import any .glb 3D model.",
  },
  {
    question: "Will the island steal keyboard focus or interrupt typing?",
    answer:
      "No. On both macOS and Windows, the island uses a non-activating floating window. When a reminder expands, you can keep typing in your editor, browser, or terminal uninterrupted. It stays visible across regular Spaces and desktops (note: macOS does not allow floating windows over native full-screen app Spaces).",
  },
  {
    question: "Does the 3D bottle drain battery when idle?",
    answer:
      "No. When the island is in its compact pill state, no 3D WebGL scene is mounted. The 3D bottle only renders while the dashboard or Bottle Studio is open, and you can switch the dashboard to a lightweight 2D water glass anytime in Settings.",
  },
  {
    question: "How do updates work?",
    answer:
      "Minums includes a built-in signed updater. Every six hours (or whenever you click Check now in Settings), it checks GitHub Releases for a newer version, verifies its cryptographic signature, installs, and relaunches while keeping all your local data intact.",
  },
];
