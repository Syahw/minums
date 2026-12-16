import { describe, expect, it } from "vitest";
import type { CharmSet } from "../lib/types";
import * as book from "./designBook";

const set = (...ids: string[]): CharmSet => ({
  placements: ids.map((id) => ({ key: id, charmId: id, anchorId: "neck_anchor", position: [0, 0.8, 0.1], rotation: [0, 0, 0], scale: 3 })),
  points: [],
});

describe("design book (same rules as the database)", () => {
  it("names designs tidily and uniquely, and wears one per bottle", () => {
    const b: book.DesignBook = { designs: [], nextDesignId: 1 };
    const a = book.saveDesign(b, 1, null, set("berry"), undefined, 1);
    const c = book.saveDesign(b, 1, null, set(), "  Two   words ", 2);
    book.saveDesign(b, 2, null, set(), undefined, 3);
    expect([a.name, c.name]).toEqual(["Design 1", "Two words"]);
    expect(book.listDesigns(b, 1).filter((d) => d.active).map((d) => d.id)).toEqual([c.id]);
    expect(book.wornSet(b, 2)).toEqual({ placements: [], points: [], look: { parts: [], stickers: [] } });
    expect(a.placements[0].scale).toBe(1.6);
    expect(book.renameDesign(b, a.id, "Two words").name).toBe("Two words 2");
    expect(() => book.activateDesign(b, 2, a.id)).toThrow();
  });

  it("deleting the worn design wears the most recently changed other one", () => {
    const b: book.DesignBook = { designs: [], nextDesignId: 1 };
    const a = book.saveDesign(b, 1, null, set("a"), undefined, 1);
    const old = book.duplicateDesign(b, a.id, 2);
    const newer = book.duplicateDesign(b, a.id, 3);
    expect(old.active || newer.active).toBe(false);
    book.deleteDesign(b, a.id);
    expect(book.listDesigns(b, 1).find((d) => d.active)?.id).toBe(newer.id);
    book.forgetBottle(b, 1);
    expect(book.wornSet(b, 1)).toBeNull();
  });
});
