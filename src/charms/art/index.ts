import { beads, bow, carabiner, tassel } from "./accessories";
import { berry } from "./berry";
import { cloudy } from "./cloudy";
import { droplet } from "./droplet";
import type { CharmArt } from "./kit";
import { moonlight } from "./moonlight";
import { teddy } from "./teddy";

/** Procedural charm builders by id (see `CharmModelSource`). */
export const ART: Record<string, () => CharmArt> = { droplet, berry, cloudy, moonlight, teddy, bow, tassel, carabiner, beads };
