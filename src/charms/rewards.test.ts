// The charm rewards are listed twice: in the catalog (the UI) and in
// `src-tauri/src/charms.rs` (which grants them). This keeps the two, and the
// achievement ids on both sides, in step.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ACHIEVEMENTS } from "../lib/achievements";
import { CHARMS, EARNABLE, FREE_CHARM_IDS } from "./catalog";

const rust = (file: string) => readFileSync(new URL(`../../src-tauri/src/${file}`, import.meta.url), "utf8");

describe("charm rewards", () => {
  it("match between the catalog and the native side", () => {
    const table = rust("charms.rs").match(/CHARM_REWARDS[^=]*=\s*\[([\s\S]*?)\];/)![1];
    const native = [...table.matchAll(/\("([a-z_]+)",\s*"([a-z_]+)"\)/g)].map((m) => `${m[1]}:${m[2]}`).sort();
    const catalog = EARNABLE.map((c) => `${c.id}:${c.unlock.achievement}`).sort();
    expect(native).toEqual(catalog);
  });

  it("agree on the free accessories", () => {
    const table = rust("charms.rs").match(/FREE_CHARMS[^=]*=\s*\[([\s\S]*?)\];/)![1];
    const native = [...table.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]).sort();
    expect(native).toEqual([...FREE_CHARM_IDS].sort());
    expect(native.length).toBeGreaterThan(0);
    // Every charm is either earned or free.
    expect(EARNABLE.length + FREE_CHARM_IDS.length).toBe(CHARMS.length);
  });

  it("use achievements both sides know about", () => {
    const list = rust("hydration.rs").match(/pub const ACHIEVEMENTS[^=]*=\s*\[([\s\S]*?)\];/)![1];
    const native = [...list.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
    expect(ACHIEVEMENTS.map((a) => a.id)).toEqual(native);
    for (const c of EARNABLE) expect(native).toContain(c.unlock.achievement);
  });
});
