import { describe, expect, it } from "vitest";
import { STICKERS, stickerById } from "./stickers";
import { FINISHES } from "./finishes";
import { EMPTY_LOOK, MAX_STICKERS, newSticker, sameLook, tidyLook, withPart, type Look } from "./look";

describe("tidyLook", () => {
  it("gives old designs (no look) an empty one", () => {
    expect(tidyLook(undefined)).toEqual(EMPTY_LOOK);
    expect(tidyLook(null)).toEqual(EMPTY_LOOK);
    expect(tidyLook({})).toEqual(EMPTY_LOOK);
  });

  it("drops malformed parts and clamps stickers, like the native side", () => {
    const raw = {
      parts: [
        { part: "body", color: "#AABBCC", finish: "matte" },
        { part: "body", color: "#000000" }, // duplicate
        { part: "cap", color: "red" }, // not hex, no finish: dropped
        { part: "bad part", color: "#000000" },
        { part: "lid", finish: "glossy" },
      ],
      stickers: [
        { key: "s1", stickerId: "leaf", angle: -Math.PI / 2, y: 1.4, rotation: 7, size: 9 },
        { key: "s1", stickerId: "leaf", angle: 0, y: 0.5, rotation: 0, size: 1 }, // duplicate key
        { key: "s2", stickerId: "leaf", angle: Number.NaN, y: 0.5, rotation: 0, size: 1 },
      ],
    } as unknown as Look;
    const t = tidyLook(raw);
    expect(t.parts).toEqual([
      { part: "body", color: "#aabbcc", finish: "matte" },
      { part: "lid", finish: "glossy" },
    ]);
    expect(t.stickers).toHaveLength(1);
    const s = t.stickers[0];
    expect(s.angle).toBeCloseTo((3 * Math.PI) / 2);
    expect(s.y).toBe(1);
    expect(s.rotation).toBeCloseTo(7 - 2 * Math.PI);
    expect(s.size).toBe(2.5);
  });

  it("keeps at most the native limit of stickers", () => {
    const stickers = Array.from({ length: 20 }, (_, i) => ({ key: `s${i}`, stickerId: "leaf", angle: 0, y: 0.5, rotation: 0, size: 1 }));
    expect(tidyLook({ parts: [], stickers }).stickers).toHaveLength(MAX_STICKERS);
  });
});

describe("withPart", () => {
  it("sets, changes and clears a part's colour and finish", () => {
    let l = withPart(EMPTY_LOOK, "body", { color: "#FF0000" });
    expect(l.parts).toEqual([{ part: "body", color: "#ff0000" }]);
    l = withPart(l, "body", { finish: "steel" });
    expect(l.parts).toEqual([{ part: "body", color: "#ff0000", finish: "steel" }]);
    l = withPart(l, "body", { color: null });
    expect(l.parts).toEqual([{ part: "body", finish: "steel" }]);
    l = withPart(l, "body", { finish: null });
    expect(l.parts).toEqual([]);
  });
});

describe("sameLook", () => {
  it("ignores order and treats a missing look as empty", () => {
    const a: Look = {
      parts: [
        { part: "body", color: "#ff0000" },
        { part: "cap", finish: "matte" },
      ],
      stickers: [],
    };
    const b: Look = { parts: [...a.parts].reverse(), stickers: [] };
    expect(sameLook(a, b)).toBe(true);
    expect(sameLook(undefined, EMPTY_LOOK)).toBe(true);
    expect(sameLook(a, EMPTY_LOOK)).toBe(false);
  });
});

describe("newSticker", () => {
  it("gets a fresh key and doesn't land on top of another sticker", () => {
    const first = newSticker(EMPTY_LOOK, "leaf", 0.3);
    const l: Look = { parts: [], stickers: [first] };
    const second = newSticker(l, "daisy", 0.3);
    expect(first.key).toBe("s1");
    expect(second.key).toBe("s2");
    expect(Math.abs(second.y - first.y)).toBeGreaterThanOrEqual(0.15);
  });
});

describe("catalog", () => {
  it("has unique ids that the native side accepts, in every starter category", () => {
    const ids = STICKERS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9_-]{1,40}$/);
    const cats = new Set(STICKERS.map((s) => s.category));
    for (const c of ["cute", "nature", "minimal", "motivational", "food", "seasonal", "hydration"]) expect(cats.has(c as never)).toBe(true);
    expect(stickerById("leaf")?.name).toBe("Leaf");
  });

  it("offers the eight finishes", () => {
    expect(FINISHES.map((f) => f.id)).toEqual(["matte", "glossy", "transparent", "frosted", "steel", "brushed", "ceramic", "soft-touch"]);
  });
});
