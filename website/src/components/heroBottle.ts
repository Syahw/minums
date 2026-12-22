// What the hero bottle can wear. Kept apart from `HeroBottle3D` so the page can
// use it without loading the 3D engine.

export type HeroBottleId = "summit" | "trail" | "carafe";
export type HeroFinishId = "soft-touch" | "glossy" | "frosted" | "steel";
export type HeroCharmId = "droplet" | "bow" | "teddy" | "berry" | "beads";

export interface HeroBottleProps {
  bottleId: HeroBottleId;
  color: string;
  finish: HeroFinishId;
  showStickers: boolean;
  charms: HeroCharmId[];
  /** See the water through an opaque bottle. */
  peekWater: boolean;
  /** 0…1 by volume. */
  waterFill: number;
}
