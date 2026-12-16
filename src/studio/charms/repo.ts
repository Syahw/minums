// Where a Studio bottle's charm designs are kept: in the database for your
// saved bottles, in memory (until you quit) for sample designs and unsaved
// imports. Both follow the same rules, so the charms store doesn't care which.

import * as book from "../../charms/designBook";
import { getBackend } from "../../lib/backend";
import type { CharmDesign, CharmSet } from "../../lib/types";
import { updateBottle, type StudioBottle } from "../state";

export interface DesignRepo {
  /** True when designs outlive the app (the bottle is saved). */
  readonly lasting: boolean;
  list(): Promise<CharmDesign[]>;
  /** Save into design `id`, or as a new design the bottle wears (`id` null). */
  save(id: number | null, set: CharmSet, name?: string): Promise<CharmDesign>;
  rename(id: number, name: string): Promise<CharmDesign>;
  duplicate(id: number): Promise<CharmDesign>;
  remove(id: number): Promise<void>;
  /** Wear a design, or none. */
  activate(id: number | null): Promise<void>;
}

function backendRepo(bottleId: number): DesignRepo {
  const be = getBackend;
  return {
    lasting: true,
    list: async () => (await be()).charmDesigns(bottleId),
    save: async (id, set, name) => (await be()).saveCharmDesign(bottleId, id, set, name),
    rename: async (id, name) => (await be()).renameCharmDesign(id, name),
    duplicate: async (id) => (await be()).duplicateCharmDesign(id),
    remove: async (id) => (await be()).deleteCharmDesign(id),
    activate: async (id) => (await be()).activateCharmDesign(bottleId, id),
  };
}

// ── in memory, for bottles that aren't saved ─────────────────────────────

const memory: book.DesignBook = { designs: [], nextDesignId: 1 };
const memoryIds = new Map<string, number>();

function memoryRepo(studioId: string): DesignRepo {
  let bottleId = memoryIds.get(studioId);
  if (bottleId == null) memoryIds.set(studioId, (bottleId = memoryIds.size + 1));
  const id = bottleId;
  /** Run a change, then show what the bottle now wears. */
  const change = async <T>(f: () => T): Promise<T> => {
    const out = f();
    updateBottle(studioId, { charms: book.wornSet(memory, id) });
    return out;
  };
  return {
    lasting: false,
    list: async () => book.listDesigns(memory, id),
    save: (d, set, name) => change(() => book.saveDesign(memory, id, d, set, name)),
    rename: (d, name) => change(() => book.renameDesign(memory, d, name)),
    duplicate: (d) => change(() => book.duplicateDesign(memory, d)),
    remove: (d) => change(() => book.deleteDesign(memory, d)),
    activate: (d) => change(() => book.activateDesign(memory, id, d)),
  };
}

export const repoFor = (b: StudioBottle): DesignRepo => (b.dbId != null ? backendRepo(b.dbId) : memoryRepo(b.id));
