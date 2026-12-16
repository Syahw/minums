import { describe, expect, it } from "vitest";
import type { CharmStatus } from "../lib/types";
import { charmById } from "./catalog";
import { lockedNote } from "./status";

const base = { season: null, seasonStart: null, seasonEnd: null, availability: "open" } as const;
const st = (s: Partial<CharmStatus> & Pick<CharmStatus, "id">): CharmStatus => ({ progress: 0, target: 1, unit: "days", ...base, ...s });

describe("locked charm wording", () => {
  it("shows the rule alone without a status or for a yes/no goal", () => {
    const droplet = charmById("droplet")!;
    expect(lockedNote(droplet).line).toBe(droplet.unlock!.requirement);
    expect(lockedNote(droplet, st({ id: "droplet" })).progress).toBeNull();
  });

  it("counts toward a counted goal", () => {
    const sun = charmById("little_sun")!;
    const n = lockedNote(sun, st({ id: "little_sun", progress: 4, target: 10, unit: "challenges" }));
    expect(n.progress).toEqual({ value: 0.4, label: "4 / 10" });
    expect(n.full).toBe("Finish 10 daily challenges. 4 of 10 challenges so far.");
  });

  it("says when a season hasn't started or is over", () => {
    const penguin = charmById("penguin")!;
    const season = { season: "Winter Sips", seasonStart: "2026-12-01", seasonEnd: "2027-02-28" };
    const soon = lockedNote(penguin, st({ id: "penguin", ...season, availability: "upcoming", target: 15 }));
    expect(soon.line).toMatch(/^Starts /);
    expect(soon.progress).toBeNull();
    const over = lockedNote(penguin, st({ id: "penguin", ...season, availability: "ended", progress: 9, target: 15 }));
    expect(over).toMatchObject({ line: "Winter Sips has ended.", progress: null, ended: true });
    expect(over.full).toBe("Winter Sips has ended. Penguin can't be earned any more.");
  });
});
