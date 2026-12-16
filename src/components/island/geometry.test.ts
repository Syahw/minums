import { describe, expect, it } from "vitest";
import type { IslandLayout } from "../../lib/types";
import { PAD, SHELL, shellRect, union, windowSize } from "./geometry";

const win = windowSize("dashboard");
const centred: IslandLayout = { width: win.w, height: win.h, ax: win.w / 2, ay: 0, growUp: false };

describe("shellRect", () => {
  it("centres every state on the anchor, below it", () => {
    for (const m of ["compact", "logged", "dashboard"] as const) {
      const r = shellRect(m, centred);
      expect(r.x + r.w / 2).toBe(win.w / 2);
      expect(r.y).toBe(PAD.top);
    }
  });

  it("the dashboard exactly fills the window", () => {
    expect(shellRect("dashboard", centred)).toEqual({ x: PAD.x, y: PAD.top, ...{ w: SHELL.dashboard.w, h: SHELL.dashboard.h } });
  });

  it("grows upward from the compact pill's bottom edge", () => {
    const low: IslandLayout = { ...centred, ay: win.h - windowSize("compact").h, growUp: true };
    const pill = shellRect("compact", low);
    const dash = shellRect("dashboard", low);
    expect(pill.y + pill.h).toBe(win.h - PAD.bottom);
    expect(dash.y + dash.h).toBe(pill.y + pill.h);
  });

  it("near a screen edge the pill stays on its anchor; bigger states stay inside the window", () => {
    // The window was clamped to the screen's left edge, so the anchor is off-centre.
    const edge: IslandLayout = { ...centred, ax: 146 };
    expect(shellRect("compact", edge).x).toBe(146 - SHELL.compact.w / 2);
    expect(shellRect("dashboard", edge).x).toBe(PAD.x);
  });

  it("union covers both states while morphing", () => {
    expect(union({ x: 10, y: 4, w: 20, h: 10 }, { x: 0, y: 4, w: 50, h: 100 })).toEqual({ x: 0, y: 4, w: 50, h: 100 });
  });
});
