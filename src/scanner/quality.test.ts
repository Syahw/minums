import { describe, expect, it } from "vitest";
import { assessSession, MIN_USABLE, type PlanPhoto } from "./plan";
import { guide, shouldAutoCapture, type Guidance } from "./guidance";
import { exposure, isUsable, measure, photoIssues, sequenceIssues, sharpness, signature, toGray, viewChange, type Gray } from "./quality";

const W = 256;
const H = 192;

/** A textured scene: blobs of varying brightness, shifted by `dx` pixels. */
function scene(dx = 0, light = 1): Gray {
  const data = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = x + dx;
      const v = 0.5 + 0.25 * Math.sin(u * 0.9) * Math.cos(y * 0.7) + 0.2 * Math.sin(u * 0.05 + y * 0.03);
      data[y * W + x] = Math.max(0, Math.min(1, v * light));
    }
  }
  return { data, width: W, height: H };
}

function boxBlur(g: Gray, r: number): Gray {
  const out = new Float32Array(g.data.length);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let s = 0;
      let n = 0;
      for (let j = -r; j <= r; j++) {
        for (let i = -r; i <= r; i++) {
          const xx = x + i;
          const yy = y + j;
          if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
          s += g.data[yy * W + xx];
          n++;
        }
      }
      out[y * W + x] = s / n;
    }
  }
  return { data: out, width: W, height: H };
}

const metricsOf = (g: Gray, w = 4032, h = 3024) => measure(g, w, h);

describe("quality", () => {
  it("converts RGBA to luma", () => {
    const g = toGray(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]), 2, 1);
    expect(g.data[0]).toBeCloseTo(1);
    expect(g.data[1]).toBeCloseTo(0);
  });

  it("scores sharp photos above blurred ones", () => {
    const sharp = sharpness(scene());
    const blurred = sharpness(boxBlur(scene(), 3));
    expect(sharp).toBeGreaterThan(blurred * 10);
    expect(photoIssues(metricsOf(scene())).map((i) => i.code)).not.toContain("blurry");
    expect(photoIssues(metricsOf(boxBlur(scene(), 3))).map((i) => i.code)).toContain("blurry");
  });

  it("isn't fooled by a plain background around a sharp subject", () => {
    const g = scene();
    // Blank out three quarters of the frame.
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (x > W / 2 || y > H / 2) g.data[y * W + x] = 0.5;
    expect(isUsable(photoIssues(metricsOf(g)))).toBe(true);
  });

  it("flags dark, very bright and small photos", () => {
    expect(photoIssues(metricsOf(scene(0, 0.15))).map((i) => i.code)).toContain("dark");
    const flat = { data: new Float32Array(W * H).fill(1), width: W, height: H };
    expect(exposure(flat).clipped).toBe(1);
    expect(photoIssues(metricsOf(flat)).map((i) => i.code)).toEqual(expect.arrayContaining(["bright", "clipped"]));
    expect(photoIssues(metricsOf(scene(), 640, 480))[0].code).toBe("lowres");
  });

  it("measures how much of the view changed, ignoring exposure", () => {
    const a = signature(scene());
    expect(viewChange(a, a)).toBe(0);
    expect(viewChange(a, signature(scene(0, 0.8)))).toBeLessThan(0.01);
    expect(viewChange(a, signature(scene(80)))).toBeGreaterThan(0.3);
  });

  it("flags near-duplicates", () => {
    const a = metricsOf(scene());
    expect(sequenceIssues(metricsOf(scene(0, 0.95)), [{ label: "photo 1", m: a }], 0, []).map((i) => i.code)).toEqual(["duplicate"]);
    expect(sequenceIssues(metricsOf(scene(40)), [{ label: "photo 1", m: a }], 0, [])).toEqual([]);
  });

  it("flags photos much blurrier than the rest of the set", () => {
    const sharp = metricsOf(scene());
    const softer = metricsOf(boxBlur(scene(60), 1));
    expect(softer.sharpness).toBeLessThan(sharp.sharpness * 0.4);
    const own = photoIssues(softer).filter((i) => i.code === "soft" || i.code === "blurry");
    expect(sequenceIssues(softer, [], sharp.sharpness, own).some((i) => i.code === "soft") || own.length > 0).toBe(true);
    expect(sequenceIssues(sharp, [], sharp.sharpness, [])).toEqual([]);
  });
});

/** A still background with a textured "bottle" band in the middle that turns. */
function turntable(angle: number): Gray {
  const g = scene(0, 0.9);
  const x0 = Math.round(W * 0.42);
  const x1 = Math.round(W * 0.58);
  for (let y = Math.round(H * 0.15); y < Math.round(H * 0.9); y++) {
    for (let x = x0; x < x1; x++) {
      const u = Math.asin((x - (x0 + x1) / 2) / ((x1 - x0) / 2 + 0.5)) + (angle * Math.PI) / 180;
      g.data[y * W + x] = 0.5 + 0.3 * Math.sin(u * 7) * Math.cos(y * 0.25) + 0.15 * Math.sin(u * 23);
    }
  }
  return g;
}

describe("guidance", () => {
  const m = (a: number) => metricsOf(turntable(a), 1920, 1080);

  it("waits for a turn, then for a steady view, before auto-capturing", () => {
    const shot = m(0);
    let g: Guidance | null = null;
    // Not turned yet.
    for (let i = 0; i < 4; i++) g = guide(m(0), m(0), shot, g);
    expect(g?.cue).toBe("same");
    expect(shouldAutoCapture(g as Guidance)).toBe(false);
    // Turning: consecutive frames differ.
    g = guide(m(20), m(10), shot, g);
    expect(g.cue).toBe("moving");
    // Stopped at 30°: ready after a few steady frames.
    for (let i = 0; i < 3; i++) g = guide(m(30), m(30), shot, g);
    expect(g.cue).toBe("ready");
    expect(shouldAutoCapture(g)).toBe(true);
  });

  it("asks for light first", () => {
    const dark = metricsOf(scene(0, 0.12), 1920, 1080);
    expect(guide(dark, null, null, null).cue).toBe("dark");
  });
});

describe("session", () => {
  const photo = (ring: PlanPhoto["ring"], ok = true, w = 4032): PlanPhoto => ({
    ring,
    width: w,
    height: 3024,
    issues: ok ? [] : [{ code: "blurry", level: "error", message: "" }],
  });

  it("needs enough usable photos", () => {
    const few = Array.from({ length: MIN_USABLE - 1 }, () => photo("level"));
    expect(assessSession(few).ready).toBe(false);
    const withBlur = [...few, photo("high", false)];
    expect(assessSession(withBlur).ready).toBe(false);
    expect(assessSession([...few, photo("high")]).ready).toBe(true);
  });

  it("reports ring coverage and mixed cameras", () => {
    const one = Array.from({ length: 24 }, () => photo("level"));
    expect(assessSession(one).checks.find((c) => c.id === "rings")?.level).toBe("warn");
    const all = (["level", "high", "flipped"] as const).flatMap((r) => Array.from({ length: 12 }, () => photo(r)));
    const r = assessSession(all);
    expect(r.checks.find((c) => c.id === "rings")?.level).toBe("ok");
    expect(r.checks.find((c) => c.id === "consistent")).toBeUndefined();
    expect(assessSession([...all, photo("level", true, 1920)]).checks.find((c) => c.id === "consistent")).toBeDefined();
  });
});
