import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Anchor } from "../../charms/anchors";
import * as book from "../../charms/designBook";
import type { DesignRepo } from "./repo";
import * as store from "./store";

const anchors: Anchor[] = [
  { id: "neck_anchor", label: "Neck", kind: "ring", y: 0.8, r: 0.1 },
  { id: "side_anchor", label: "Strap", kind: "ring", y: 0.6, r: 0.15 },
];
const earned = (ids: string[], seen = true) => ids.map((charmId) => ({ charmId, unlockedAt: 1, achievement: "x", seen }));
const shown = () => store.getCharms().draft.placements.map((p) => p.charmId);

// Notices use window timers.
vi.stubGlobal("window", globalThis);

/** Designs kept in memory, as for a bottle that isn't saved (the database follows the same rules). */
let shelf: book.DesignBook;
const repos = new Map<string, DesignRepo>();
function repo(bottle: string): DesignRepo {
  let r = repos.get(bottle);
  if (r) return r;
  const id = repos.size + 1;
  r = {
    lasting: true,
    list: async () => book.listDesigns(shelf, id),
    save: async (d, set, name) => book.saveDesign(shelf, id, d, set, name),
    rename: async (d, name) => book.renameDesign(shelf, d, name),
    duplicate: async (d) => book.duplicateDesign(shelf, d),
    remove: async (d) => book.deleteDesign(shelf, d),
    activate: async (d) => book.activateDesign(shelf, id, d),
  };
  repos.set(bottle, r);
  return r;
}
const open = (bottle: string) => store.openFor(bottle, repo(bottle));
const names = () => store.getCharms().designs.map((d) => `${d.name}${d.active ? "*" : ""}`);

beforeEach(async () => {
  shelf = { designs: [], nextDesignId: 1 };
  repos.clear();
  store.close();
  store.setCharms({ drafts: {}, anchors, unlocked: [] });
  store.syncUnlocks(earned(["droplet", "berry"]));
  await open("bottle-1");
});

describe("charm store", () => {
  it("follows the charms you've earned, marks unseen ones new, and celebrates new ones", () => {
    expect(store.getCharms().unlocked).toEqual(["berry", "droplet"]);
    store.setCharms({ celebrate: null });
    store.syncUnlocks([...earned(["droplet", "berry"]), ...earned(["teddy", "not-a-charm"], false)]);
    const s = store.getCharms();
    expect(s.unlocked).toEqual(["berry", "droplet", "teddy"]);
    expect(s.fresh).toEqual(["teddy"]);
    expect(s.celebrate?.ids).toEqual(["teddy"]);
    store.syncUnlocks(earned([]));
    expect(store.getCharms().unlocked).toEqual([]);
  });

  it("refuses locked charms", () => {
    store.equip("teddy");
    store.preview("teddy");
    expect(shown()).toEqual([]);
    expect(store.getCharms().preview).toBeNull();
  });

  it("previews before equipping, then equips in the previewed spot", () => {
    store.preview("berry");
    const pv = store.getCharms().preview!;
    expect(pv.charmId).toBe("berry");
    expect(shown()).toEqual([]);
    expect(store.shownPlacements().map((p) => p.charmId)).toEqual(["berry"]);
    store.equip("berry");
    expect(shown()).toEqual(["berry"]);
    expect(store.getCharms().preview).toBeNull();
    expect(store.getCharms().selectedKey).toBe("berry");
  });

  it("never puts the same charm on twice", () => {
    store.equip("berry");
    store.equip("berry");
    expect(shown()).toEqual(["berry"]);
  });

  it("replaces a charm in place, keeping its spot and size", () => {
    store.equip("berry");
    store.update("berry", { scale: 1.3 });
    const before = store.getCharms().draft.placements[0];
    store.select("berry");
    store.replaceWith("droplet");
    const after = store.getCharms().draft.placements[0];
    expect(after.charmId).toBe("droplet");
    expect(after.position).toEqual(before.position);
    expect(after.scale).toBe(1.3);
  });

  it("slides a dropped charm off one that's already there", () => {
    store.equip("berry");
    const berry = store.getCharms().draft.placements[0];
    store.equip("droplet", { anchorId: "neck_anchor", position: berry.position });
    const [a, b] = store.getCharms().draft.placements;
    const ang = (p: typeof a) => Math.atan2(p.position[0], p.position[2]);
    expect(Math.abs(ang(a) - ang(b))).toBeGreaterThan(0.5);
  });

  it("saves, resets to the saved design, and tracks unsaved changes", async () => {
    store.equip("berry");
    expect(store.isDirty()).toBe(true);
    await store.save();
    expect(store.isDirty()).toBe(false);
    expect(names()).toEqual(["Design 1*"]);
    store.remove("berry");
    expect(shown()).toEqual([]);
    store.reset();
    expect(shown()).toEqual(["berry"]);
  });

  it("saves into the same design until you save as new", async () => {
    store.equip("berry");
    await store.save();
    store.equip("droplet");
    await store.save();
    expect(names()).toEqual(["Design 1*"]);
    expect(shelf.designs[0].placements.map((p) => p.charmId)).toEqual(["berry", "droplet"]);

    store.remove("berry");
    await store.saveAsNew("Just droplet");
    expect(names()).toEqual(["Design 1", "Just droplet*"]);
    expect(shelf.designs[0].placements).toHaveLength(2);
    expect(store.isDirty()).toBe(false);
  });

  it("restores the worn design when the bottle is opened again (after a restart)", async () => {
    store.equip("berry");
    store.update("berry", { scale: 1.4, rotation: [0, 0.3, 0] });
    await store.save();
    const saved = store.getCharms().draft;
    store.close();
    store.setCharms({ drafts: {} });
    await open("bottle-1");
    expect(store.getCharms().draft).toEqual(saved);
    expect(store.isDirty()).toBe(false);
  });

  it("switches designs, keeping unsaved changes on each", async () => {
    store.equip("berry");
    await store.save();
    await store.switchTo(null);
    expect(shown()).toEqual([]);
    store.equip("droplet");
    await store.save();
    expect(names()).toEqual(["Design 1", "Design 2*"]);

    store.equip("berry");
    await store.switchTo(shelf.designs[0].id);
    expect(shown()).toEqual(["berry"]);
    expect(names()).toEqual(["Design 1*", "Design 2"]);
    await store.switchTo(shelf.designs[1].id);
    expect(shown().sort()).toEqual(["berry", "droplet"]);
    expect(store.isDirty()).toBe(true);
  });

  it("renames, duplicates (not worn) and deletes designs", async () => {
    store.equip("berry");
    await store.save();
    const id = store.getCharms().designId!;
    await store.renameDesign(id, "  Daily  ");
    await store.duplicateDesign(id);
    expect(names()).toEqual(["Daily*", "Daily copy"]);
    await store.deleteDesign(id);
    // The copy is worn now, and edited.
    expect(names()).toEqual(["Daily copy*"]);
    expect(store.getCharms().designId).toBe(shelf.designs[0].id);
    expect(shown()).toEqual(["berry"]);
  });

  it("keeps unsaved changes per bottle when switching", async () => {
    store.equip("berry");
    await open("bottle-2");
    expect(shown()).toEqual([]);
    await open("bottle-1");
    expect(shown()).toEqual(["berry"]);
    expect(store.isDirty()).toBe(true);
  });

  it("adds and removes your own hook points, moving charms off a removed one", () => {
    store.addPoint([0.1, 0.5, 0.12]);
    const pt = store.getCharms().draft.points[0];
    expect(pt).toMatchObject({ id: "p1", label: "Point 1" });
    store.setCharms({ anchors: [...anchors, { id: "custom_p1", label: "Point 1", kind: "point", at: pt.at }] });
    store.equip("berry", { anchorId: "custom_p1", position: pt.at });
    store.removePoint("p1");
    const s = store.getCharms();
    expect(s.draft.points).toEqual([]);
    expect(s.draft.placements[0].anchorId).toBe("neck_anchor");
  });
});

describe("the look in a design", () => {
  const look = () => store.getCharms().draft.look;

  it("saves colours, finishes and stickers with the design, and restores them", async () => {
    store.stylePart("body", { color: "#ff8fa3", finish: "matte" });
    store.addSticker("leaf");
    expect(store.isDirty()).toBe(true);
    await store.save();
    expect(store.isDirty()).toBe(false);
    const saved = store.getCharms().designs[0];
    expect(saved.look?.parts).toEqual([{ part: "body", color: "#ff8fa3", finish: "matte" }]);
    expect(saved.look?.stickers.map((s) => s.stickerId)).toEqual(["leaf"]);
    // Leaving and coming back shows the saved look.
    store.close();
    await open("bottle-1");
    expect(look().parts).toEqual([{ part: "body", color: "#ff8fa3", finish: "matte" }]);
    expect(look().stickers).toHaveLength(1);
  });

  it("undoes one step at a time, and a slider drag is one step", () => {
    store.addSticker("leaf");
    const key = look().stickers[0].key;
    for (const size of [1.1, 1.2, 1.3]) store.updateSticker(key, { size }, `size:${key}`);
    store.updateSticker(key, { rotation: 1 }, `turn:${key}`);
    expect(look().stickers[0]).toMatchObject({ size: 1.3, rotation: 1 });
    store.undo();
    expect(look().stickers[0]).toMatchObject({ size: 1.3, rotation: 0 });
    store.undo();
    expect(look().stickers[0].size).toBe(1);
    store.undo();
    expect(look().stickers).toHaveLength(0);
    expect(store.getCharms().history).toHaveLength(0);
  });

  it("reset can be undone, and switching designs clears the history", async () => {
    store.stylePart("cap", { finish: "steel" });
    store.reset();
    expect(look().parts).toEqual([]);
    store.undo();
    expect(look().parts).toEqual([{ part: "cap", finish: "steel" }]);
    await store.save();
    await store.switchTo(null);
    expect(store.getCharms().history).toEqual([]);
  });

  it("removes and swaps stickers, keeping the spot", () => {
    store.addSticker("leaf");
    const before = look().stickers[0];
    store.swapSticker(before.key, "daisy");
    expect(look().stickers[0]).toEqual({ ...before, stickerId: "daisy" });
    store.removeSticker(before.key);
    expect(look().stickers).toEqual([]);
    expect(store.getCharms().stickerKey).toBeNull();
  });
});

describe("accessories", () => {
  it("are free: they go on without being earned", () => {
    store.syncUnlocks([]);
    store.equip("teddy");
    store.equip("bow");
    expect(shown()).toEqual(["bow"]);
  });
});

describe("trying a charm on from Awards", () => {
  it("waits until the bottle is ready, then previews it", async () => {
    store.close();
    store.setCharms({ anchors: [], section: "style" });
    store.tryOn("droplet");
    expect(store.getCharms().section).toBe("charms");
    expect(store.getCharms().preview).toBeNull();
    await open("bottle-2");
    expect(store.getCharms().preview).toBeNull();
    store.setCharms({ anchors });
    expect(store.getCharms().preview?.charmId).toBe("droplet");
    expect(shown()).toEqual([]);
  });

  it("only previews charms you have, and each request once", () => {
    store.tryOn("teddy");
    expect(store.getCharms().preview).toBeNull();
    store.setCharms({ anchors });
    expect(store.getCharms().preview).toBeNull();
    store.tryOn("not-a-charm");
    expect(store.getCharms().preview).toBeNull();
    store.tryOn("berry");
    expect(store.getCharms().preview?.charmId).toBe("berry");
    store.cancelPreview();
    store.setCharms({ anchors });
    expect(store.getCharms().preview).toBeNull();
  });
});

