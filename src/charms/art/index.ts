import { beads, bow, carabiner, tassel } from "./accessories";
import { berry } from "./berry";
import { cloudy } from "./cloudy";
import { cocoa, frog, penguin } from "./critters";
import { droplet } from "./droplet";
import type { CharmArt } from "./kit";
import { moonlight } from "./moonlight";
import { cactus, donut, duck, ghost, mushroom, whale } from "./mystery";
import { littleSun, rainbow, starry } from "./sky";
import { teddy } from "./teddy";

/** Procedural charm builders by id (see `CharmModelSource`). */
export const ART: Record<string, () => CharmArt> = {
  droplet,
  berry,
  cloudy,
  moonlight,
  teddy,
  little_sun: littleSun,
  frog,
  starry,
  penguin,
  cocoa,
  rainbow,
  whale,
  mushroom,
  donut,
  cactus,
  ghost,
  duck,
  bow,
  tassel,
  carabiner,
  beads,
};
