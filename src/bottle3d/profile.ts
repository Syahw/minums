// Pure geometry for rotationally symmetric vessels (no three.js, unit-tested).
//
// A *profile* is the silhouette of a bottle's right half: points (r, y) with
// y increasing from the base, r ≥ 0 the distance from the vertical axis.
// Spinning it around Y gives the lathe surface; integrating π·r² gives volume.

export type Pt = readonly [r: number, y: number];
export type Profile = readonly Pt[];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function bottom(p: Profile) {
  return p[0][1];
}
export function top(p: Profile) {
  return p[p.length - 1][1];
}
export function maxRadius(p: Profile) {
  return p.reduce((m, [r]) => Math.max(m, r), 0);
}

/** Radius at height y (linear between points, clamped to the profile ends). */
export function radiusAt(p: Profile, y: number): number {
  if (y <= p[0][1]) return p[0][0];
  for (let i = 1; i < p.length; i++) {
    const [r1, y1] = p[i];
    if (y <= y1) {
      const [r0, y0] = p[i - 1];
      return y1 === y0 ? r1 : r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
    }
  }
  return p[p.length - 1][0];
}

/** Volume of the solid of revolution between the base and height h. */
export function volumeUpTo(p: Profile, h: number): number {
  let v = 0;
  for (let i = 1; i < p.length; i++) {
    const [r0, y0] = p[i - 1];
    if (y0 >= h) break;
    const y1 = Math.min(p[i][1], h);
    if (y1 <= y0) continue; // flat segment (a base or a step) holds no volume
    const r1 = y1 === p[i][1] ? p[i][0] : radiusAt(p, y1);
    // Frustum of a cone.
    v += (Math.PI * (y1 - y0) * (r0 * r0 + r0 * r1 + r1 * r1)) / 3;
  }
  return v;
}

export function totalVolume(p: Profile) {
  return volumeUpTo(p, top(p));
}

/**
 * The liquid height for a fill fraction (0…1) *by volume*, so a half-full
 * carafe with a narrow neck is drawn well below half its height.
 */
export function heightForFraction(p: Profile, fraction: number): number {
  const f = clamp(fraction, 0, 1);
  const lo0 = bottom(p);
  const hi0 = top(p);
  if (f <= 0) return lo0;
  if (f >= 1) return hi0;
  const target = f * totalVolume(p);
  let lo = lo0;
  let hi = hi0;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (volumeUpTo(p, mid) < target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * The inner cavity of a vessel: the outer profile inset by `wall` horizontally,
 * from `base` above the bottom up to `topY`. The result starts and ends with a
 * point on the axis-facing edge so it can be lathed directly.
 */
export function insetProfile(outer: Profile, wall: number, base: number, topY: number): Profile {
  const y0 = bottom(outer) + base;
  const y1 = Math.min(topY, top(outer));
  if (y1 <= y0) return [];
  const inner = (y: number): Pt => [Math.max(0, radiusAt(outer, y) - wall), y];
  const pts: Pt[] = [[0, y0], inner(y0)];
  for (const [, y] of outer) if (y > y0 && y < y1) pts.push(inner(y));
  pts.push(inner(y1));
  return pts;
}

/**
 * Estimate where the usable cavity ends: walking up from the widest section,
 * the first height at which the radius narrows below `ratio` of the maximum
 * (a shoulder or neck). Falls back to the top of the profile.
 */
export function neckHeight(p: Profile, ratio = 0.62): number {
  const rMax = maxRadius(p);
  let iMax = 0;
  p.forEach(([r], i) => {
    if (r >= rMax * 0.98 && iMax === 0) iMax = i;
  });
  for (let i = iMax; i < p.length; i++) {
    if (p[i][0] < rMax * ratio) {
      // Interpolate the exact crossing between the previous point and this one.
      const [r0, y0] = p[i - 1] ?? p[i];
      const [r1, y1] = p[i];
      const t = r0 === r1 ? 0 : (r0 - rMax * ratio) / (r0 - r1);
      return y0 + (y1 - y0) * clamp(t, 0, 1);
    }
  }
  return top(p);
}

/**
 * Measure a profile from arbitrary mesh vertices (an external scan), assuming
 * the model is upright along +Y. Vertices are binned by height; each bin's
 * radius is a high percentile of distance from the axis through the X/Z
 * centroid, which ignores stray handles and noise. Empty bins are filled from
 * their neighbours, then the curve is lightly smoothed.
 */
export function profileFromVertices(positions: ArrayLike<number>, bins = 48, percentile = 0.92): Profile {
  const n = Math.floor(positions.length / 3);
  if (n < 3) return [];
  let minY = Infinity;
  let maxY = -Infinity;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const height = maxY - minY;
  if (!(height > 0)) return [];
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;

  const buckets: number[][] = Array.from({ length: bins }, () => []);
  for (let i = 0; i < n; i++) {
    const y = positions[i * 3 + 1];
    const b = Math.min(bins - 1, Math.floor(((y - minY) / height) * bins));
    buckets[b].push(Math.hypot(positions[i * 3] - cx, positions[i * 3 + 2] - cz));
  }
  const radii: (number | null)[] = buckets.map((rs) => {
    if (rs.length === 0) return null;
    rs.sort((a, b) => a - b);
    return rs[Math.min(rs.length - 1, Math.floor(rs.length * percentile))];
  });
  // Fill gaps by linear interpolation between known neighbours.
  for (let i = 0; i < bins; i++) {
    if (radii[i] != null) continue;
    let a = i - 1;
    while (a >= 0 && radii[a] == null) a--;
    let b = i + 1;
    while (b < bins && radii[b] == null) b++;
    const ra = a >= 0 ? radii[a]! : null;
    const rb = b < bins ? radii[b]! : null;
    radii[i] = ra != null && rb != null ? ra + ((rb - ra) * (i - a)) / (b - a) : (ra ?? rb ?? 0);
  }
  const smooth = radii.map((_, i) => {
    const r = (j: number) => radii[clamp(j, 0, bins - 1)]!;
    return (r(i - 1) + 2 * r(i) + r(i + 1)) / 4;
  });
  const pts: Pt[] = [[0, minY]];
  smooth.forEach((r, i) => pts.push([r, minY + ((i + 0.5) / bins) * height]));
  pts.push([smooth[bins - 1], maxY]);
  return pts;
}

/**
 * Round a profile's hard corners with small arcs, so lathed edges catch a
 * highlight as moulded ones do. `radius` is how far a corner is cut back (less
 * where its sides are short). Ends, and bends that are already gentle, stay.
 */
export function filletProfile(p: Profile, radius: number, steps = 6): Profile {
  const out: Pt[] = [];
  p.forEach((b, i) => {
    const a = p[i - 1];
    const c = p[i + 1];
    if (!a || !c) return void out.push(b);
    const la = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const lc = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const cos = la && lc ? ((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])) / (la * lc) : 1;
    if (cos > 0.985) return void out.push(b);
    const cut = Math.min(radius, la * 0.45, lc * 0.45);
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const at = (j: 0 | 1) => {
        const from = b[j] + ((a[j] - b[j]) * cut) / la;
        const to = b[j] + ((c[j] - b[j]) * cut) / lc;
        return (1 - t) ** 2 * from + 2 * t * (1 - t) * b[j] + t * t * to;
      };
      out.push([at(0), at(1)]);
    }
  });
  return out;
}

/** Scale and shift a profile so its base sits at y = 0 and it is `height` tall. */
export function normalise(p: Profile, height = 1): { profile: Profile; scale: number; offset: number } {
  const y0 = bottom(p);
  const span = top(p) - y0 || 1;
  const scale = height / span;
  return { profile: p.map(([r, y]) => [r * scale, (y - y0) * scale] as Pt), scale, offset: -y0 };
}

/**
 * An SVG path of the full (mirrored) silhouette, in a box `w`×`h` with the
 * base at the bottom. Used by the 2D fallback and gallery cards.
 */
export function silhouettePath(p: Profile, w: number, h: number, pad = 2, extent?: { r: number; y0: number; y1: number }): string {
  const rMax = extent?.r ?? maxRadius(p);
  const y0 = extent?.y0 ?? bottom(p);
  const y1 = extent?.y1 ?? top(p);
  const s = Math.min((w / 2 - pad) / (rMax || 1), (h - 2 * pad) / (y1 - y0 || 1));
  const cx = w / 2;
  const X = (r: number, side: 1 | -1) => (cx + side * r * s).toFixed(2);
  const Y = (y: number) => (h - pad - (y - y0) * s).toFixed(2);
  const right = p.map(([r, y]) => `${X(r, 1)} ${Y(y)}`);
  const left = [...p].reverse().map(([r, y]) => `${X(r, -1)} ${Y(y)}`);
  return `M${right.join("L")}L${left.join("L")}Z`;
}

/** The part of a profile up to height h (for drawing a 2D liquid fill). */
export function clipProfile(p: Profile, h: number): Profile {
  const out: Pt[] = [];
  for (const pt of p) {
    if (pt[1] < h) out.push(pt);
    else break;
  }
  if (out.length === 0) return [];
  out.push([radiusAt(p, h), h], [0, h]);
  return out;
}
