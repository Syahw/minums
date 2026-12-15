// Photo quality analysis for the scanner. Pure functions over a small
// grayscale copy of each photo (long edge ≈ ANALYSIS_SIZE), so a check costs
// a few milliseconds and runs fine on the main thread. (768 px keeps blur of
// a few full-resolution pixels visible; at 256 px it disappears.) Decoding the full
// photo is the expensive part and happens in the browser's image decoder.
//
// The thresholds are heuristics, calibrated on simulated turntable scenes with
// sensor noise (not yet on a broad set of real photos). Sharpness depends on
// how much texture a scene has, so the absolute cut-off is deliberately low
// and a relative check compares each photo with the rest of its set. Only
// clearly unusable photos are excluded; everything else is a hint.

export const ANALYSIS_SIZE = 768;
/** Signature grid used for overlap and duplicate checks. */
export const SIG_W = 32;
export const SIG_H = 24;

export interface Gray {
  data: Float32Array; // luma in 0..1
  width: number;
  height: number;
}

export interface PhotoMetrics {
  width: number;
  height: number;
  /** Laplacian variance of the sharpest regions (×1000). Higher is sharper. */
  sharpness: number;
  /** Mean luma, 0..1. */
  brightness: number;
  /** Fraction of pixels that are blown out (≥ 0.98). */
  clipped: number;
  /** Fraction of pixels that are crushed to black (≤ 0.02). */
  crushed: number;
  /** Brightness-normalised SIG_W×SIG_H thumbnail, for overlap checks. */
  signature: Float32Array;
}

export type IssueCode = "blurry" | "soft" | "dark" | "bright" | "clipped" | "lowres" | "duplicate" | "unsaved";

export interface Issue {
  code: IssueCode;
  /** "error" photos are excluded from reconstruction; "warn" ones are kept. */
  level: "error" | "warn";
  message: string;
}

export const THRESHOLDS = {
  blurry: 0.8, // sharpness below this: unusable (≈ 8× blur in calibration)
  soft: 2.5, // below this: usable but soft (≈ 4× blur)
  relativeSoft: 0.4, // below this share of the set's median sharpness: soft
  dark: 0.12,
  bright: 0.9,
  clipped: 0.12,
  minLongEdge: 1000,
  duplicate: 0.015, // fraction of the view changed below this: same view
};

/** RGBA bytes → luma (Rec. 709 weights on the encoded values). */
export function toGray(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number): Gray {
  const data = new Float32Array(width * height);
  for (let i = 0, p = 0; i < data.length; i++, p += 4) {
    data[i] = (0.2126 * rgba[p] + 0.7152 * rgba[p + 1] + 0.0722 * rgba[p + 2]) / 255;
  }
  return { data, width, height };
}

/**
 * Sharpness: variance of the 4-neighbour Laplacian, computed per tile on a
 * 4×4 grid. The bottle rarely fills the frame and plain backgrounds have no
 * detail at all, so we score the photo by its sharper tiles (the 75th
 * percentile) rather than the whole-image variance.
 */
export function sharpness(g: Gray): number {
  const { data, width: w, height: h } = g;
  if (w < 3 || h < 3) return 0;
  const tiles = 4;
  const sum = new Float64Array(tiles * tiles);
  const sq = new Float64Array(tiles * tiles);
  const n = new Uint32Array(tiles * tiles);
  for (let y = 1; y < h - 1; y++) {
    const ty = Math.min(tiles - 1, Math.floor((y * tiles) / h));
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const lap = data[i - 1] + data[i + 1] + data[i - w] + data[i + w] - 4 * data[i];
      const t = ty * tiles + Math.min(tiles - 1, Math.floor((x * tiles) / w));
      sum[t] += lap;
      sq[t] += lap * lap;
      n[t]++;
    }
  }
  const vars: number[] = [];
  for (let t = 0; t < sum.length; t++) {
    if (n[t] === 0) continue;
    const m = sum[t] / n[t];
    vars.push(sq[t] / n[t] - m * m);
  }
  vars.sort((a, b) => a - b);
  return vars[Math.floor((vars.length - 1) * 0.75)] * 1000;
}

export function exposure(g: Gray): { brightness: number; clipped: number; crushed: number } {
  let total = 0;
  let hi = 0;
  let lo = 0;
  for (const v of g.data) {
    total += v;
    if (v >= 0.98) hi++;
    else if (v <= 0.02) lo++;
  }
  const n = g.data.length || 1;
  return { brightness: total / n, clipped: hi / n, crushed: lo / n };
}

/** Area-averaged SIG_W×SIG_H thumbnail, normalised to zero mean and unit spread. */
export function signature(g: Gray): Float32Array {
  const out = new Float32Array(SIG_W * SIG_H);
  const cnt = new Float32Array(SIG_W * SIG_H);
  const { data, width: w, height: h } = g;
  for (let y = 0; y < h; y++) {
    const sy = Math.min(SIG_H - 1, Math.floor((y * SIG_H) / h));
    for (let x = 0; x < w; x++) {
      const s = sy * SIG_W + Math.min(SIG_W - 1, Math.floor((x * SIG_W) / w));
      out[s] += data[y * w + x];
      cnt[s]++;
    }
  }
  let mean = 0;
  for (let i = 0; i < out.length; i++) {
    out[i] = cnt[i] ? out[i] / cnt[i] : 0;
    mean += out[i];
  }
  mean /= out.length;
  let dev = 0;
  for (let i = 0; i < out.length; i++) dev += Math.abs(out[i] - mean);
  dev = dev / out.length || 1;
  // Exposure changes between shots shouldn't read as a different view.
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - mean) / dev;
  return out;
}

/**
 * How much of the view changed between two frames: the fraction of signature
 * cells whose brightness moved noticeably. A turning bottle in front of a
 * still background changes only the cells it covers, so this tracks the
 * bottle's motion far better than a whole-frame average would.
 */
export function viewChange(a: Float32Array, b: Float32Array): number {
  let changed = 0;
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > CELL_CHANGE) changed++;
  return changed / a.length;
}
/** Per-cell difference (in signature units) that counts as a change. */
const CELL_CHANGE = 0.35;

export function measure(g: Gray, width: number, height: number): PhotoMetrics {
  return { width, height, sharpness: sharpness(g), ...exposure(g), signature: signature(g) };
}

/** Issues that depend on the photo alone. */
export function photoIssues(m: PhotoMetrics): Issue[] {
  const t = THRESHOLDS;
  const out: Issue[] = [];
  if (Math.max(m.width, m.height) < t.minLongEdge) {
    out.push({ code: "lowres", level: "error", message: `Too small (${m.width}×${m.height}). Use at least ${t.minLongEdge} px on the long side.` });
  }
  if (m.sharpness < t.blurry) out.push({ code: "blurry", level: "error", message: "Blurry. Hold the camera and bottle still, and check the focus." });
  else if (m.sharpness < t.soft) out.push({ code: "soft", level: "warn", message: "A little soft. Fine detail may be lost." });
  if (m.brightness < t.dark) out.push({ code: "dark", level: "error", message: "Too dark. Add soft, even light." });
  else if (m.brightness > t.bright) out.push({ code: "bright", level: "warn", message: "Very bright. Reduce the light or move away from the window." });
  if (m.clipped > t.clipped) out.push({ code: "clipped", level: "warn", message: "Large blown-out highlights. Diffuse the light to reduce glare." });
  return out;
}

/**
 * Issues that depend on other photos: near-duplicates add nothing to a
 * reconstruction. (Overlap between neighbours can't be judged reliably from
 * thumbnails when the camera moves, so spacing is guided by the ring plan.)
 */
export function sequenceIssues(m: PhotoMetrics, others: { label: string; m: PhotoMetrics }[], medianSharpness: number, own: Issue[]): Issue[] {
  const out: Issue[] = [];
  const alreadySoft = own.some((i) => i.code === "blurry" || i.code === "soft");
  if (!alreadySoft && medianSharpness > 0 && m.sharpness < medianSharpness * THRESHOLDS.relativeSoft) {
    out.push({ code: "soft", level: "warn", message: "Noticeably blurrier than the rest of the set." });
  }
  for (const o of others) {
    if (viewChange(m.signature, o.m.signature) < THRESHOLDS.duplicate) {
      out.push({ code: "duplicate", level: "warn", message: `Almost the same view as ${o.label}. Turn the bottle a little more between shots.` });
      break;
    }
  }
  return out;
}

export function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

export const isUsable = (issues: Issue[]) => !issues.some((i) => i.level === "error");
