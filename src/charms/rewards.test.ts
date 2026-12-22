// How charms are earned is listed twice: in the catalog (the UI) and in
// `src-tauri/src/core/charms.rs::CHARMS` (which grants them). This keeps the two, and the
// achievement ids on both sides, in step.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ACHIEVEMENTS } from "../lib/achievements";
import { CHARMS, EARNABLE, FREE_CHARM_IDS } from "./catalog";

const rust = (file: string) => readFileSync(new URL(`../../src-tauri/src/core/${file}`, import.meta.url), "utf8");

describe("charm rewards", () => {
  it("match between the catalog and the native side", () => {
    const table = rust("charms.rs").match(/pub const CHARMS[^=]*=\s*\[([\s\S]*?)\];/)![1];
    const native = [...table.matchAll(/\("([a-z_]+)",\s*Unlock::(\w+)(?:\("?([a-z0-9_-]+)"?\))?\)/g)]
      .filter((m) => m[2] !== "Free")
      .map((m) => `${m[1]}:${m[2].toLowerCase()}:${m[3] ?? ""}`)
      .sort();
    expect(native.length).toBeGreaterThan(5);
    const catalog = EARNABLE.map((c) => `${c.id}:${c.unlock.kind}:${"count" in c.unlock ? c.unlock.count : "id" in c.unlock ? c.unlock.id : ""}`).sort();
    expect(native).toEqual(catalog);
  });

  it("agree on the free accessories", () => {
    const table = rust("charms.rs").match(/pub const CHARMS[^=]*=\s*\[([\s\S]*?)\];/)![1];
    const native = [...table.matchAll(/\("([a-z_]+)",\s*Unlock::Free\)/g)].map((m) => m[1]).sort();
    expect(native).toEqual([...FREE_CHARM_IDS].sort());
    expect(native.length).toBeGreaterThan(0);
    // Every charm is either earned or free.
    expect(EARNABLE.length + FREE_CHARM_IDS.length).toBe(CHARMS.length);
  });

  it("use achievements both sides know about", () => {
    const list = rust("hydration.rs").match(/pub const ACHIEVEMENTS[^=]*=\s*\[([\s\S]*?)\];/)![1];
    const native = [...list.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
    expect(ACHIEVEMENTS.map((a) => a.id)).toEqual(native);
    for (const c of EARNABLE) if (c.unlock.kind === "achievement") expect(native).toContain(c.unlock.id);
  });
});

describe("charm artwork", () => {
  it("every charm in the catalog has a real model", async () => {
    const { ART } = await import("./art");
    for (const c of CHARMS) {
      if (c.model.kind === "procedural") expect(ART[c.model.id], c.id).toBeTypeOf("function");
    }
  });
});

describe("charm pictures", () => {
  it("every charm has a static picture for the island and Awards (no 3D there)", async () => {
    const { existsSync } = await import("node:fs");
    for (const c of CHARMS) expect(existsSync(new URL(`../../public/charms/${c.id}.png`, import.meta.url)), c.id).toBe(true);
  });
});
