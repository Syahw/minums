// Orientation of reconstructed models. Photogrammetry output has no reliable
// "up" when the photos carry no gravity data (a webcam, a turntable), so we
// stand the model up automatically and let the user correct it in 90° steps.
// Pure math (no three.js) so it can be unit-tested.

export type Quat = [number, number, number, number]; // x, y, z, w
type V3 = [number, number, number];

export const IDENTITY: Quat = [0, 0, 0, 1];

export function quatMul(a: Quat, b: Quat): Quat {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return normalise([
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ]);
}

function normalise(q: Quat): Quat {
  const l = Math.hypot(...q) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}

export function axisAngle(axis: V3, angle: number): Quat {
  const s = Math.sin(angle / 2);
  const l = Math.hypot(...axis) || 1;
  return [(axis[0] / l) * s, (axis[1] / l) * s, (axis[2] / l) * s, Math.cos(angle / 2)];
}

export function rotate(q: Quat, v: V3): V3 {
  const [x, y, z, w] = q;
  // v + 2w(q×v) + 2q×(q×v)
  const cx = y * v[2] - z * v[1];
  const cy = z * v[0] - x * v[2];
  const cz = x * v[1] - y * v[0];
  return [
    v[0] + 2 * (w * cx + y * cz - z * cy),
    v[1] + 2 * (w * cy + z * cx - x * cz),
    v[2] + 2 * (w * cz + x * cy - y * cx),
  ];
}

/** Shortest rotation taking unit vector `a` to unit vector `b`. */
export function quatFromTo(a: V3, b: V3): Quat {
  const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  if (d > 0.999999) return IDENTITY;
  if (d < -0.999999) {
    // Opposite: turn half a revolution about any perpendicular axis.
    const perp: V3 = Math.abs(a[0]) < 0.9 ? [0, -a[2], a[1]] : [a[2], 0, -a[0]];
    return axisAngle(perp, Math.PI);
  }
  return normalise([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0], 1 + d]);
}

/** Principal axes of a point cloud (flat xyz array): the dominant direction and how dominant it is. */
export function principalAxis(pts: ArrayLike<number>): { axis: V3; elongation: number; centroid: V3 } {
  const n = Math.floor(pts.length / 3);
  const c: V3 = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) c[k] += pts[i * 3 + k] / n;
  const m = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    const d = [pts[i * 3] - c[0], pts[i * 3 + 1] - c[1], pts[i * 3 + 2] - c[2]];
    for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) m[r * 3 + k] += (d[r] * d[k]) / n;
  }
  const mul = (v: V3): V3 => [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ];
  const power = (start: V3, deflate?: { v: V3; l: number }) => {
    let v = start;
    let l = 0;
    for (let it = 0; it < 80; it++) {
      let w = mul(v);
      if (deflate) {
        const dot = deflate.v[0] * v[0] + deflate.v[1] * v[1] + deflate.v[2] * v[2];
        w = [w[0] - deflate.l * dot * deflate.v[0], w[1] - deflate.l * dot * deflate.v[1], w[2] - deflate.l * dot * deflate.v[2]];
      }
      l = Math.hypot(...w);
      if (l === 0) break;
      v = [w[0] / l, w[1] / l, w[2] / l];
    }
    return { v, l };
  };
  // Start near +Y: an already-upright model converges to it quickly.
  const first = power([0.1, 1, 0.07]);
  const second = power([1, 0.05, 0.3], first);
  return { axis: first.v, elongation: second.l > 0 ? first.l / second.l : Infinity, centroid: c };
}

/**
 * A rotation that stands a bottle upright: its long axis becomes +Y, and the
 * wider end goes down (bottles are almost always widest at the base).
 * Squat shapes (no clear long axis) are left as they are.
 */
export function autoUpright(pts: ArrayLike<number>): Quat {
  const n = Math.floor(pts.length / 3);
  if (n < 10) return IDENTITY;
  const { axis, elongation, centroid } = principalAxis(pts);
  if (elongation < 2) return IDENTITY;
  let u: V3 = axis[1] < 0 ? [-axis[0], -axis[1], -axis[2]] : axis;

  // Compare the spread of the two ends along the axis.
  const t = new Float64Array(n);
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < n; i++) {
    t[i] = (pts[i * 3] - centroid[0]) * u[0] + (pts[i * 3 + 1] - centroid[1]) * u[1] + (pts[i * 3 + 2] - centroid[2]) * u[2];
    lo = Math.min(lo, t[i]);
    hi = Math.max(hi, t[i]);
  }
  const band = (hi - lo) * 0.15;
  const radius = (fromLow: boolean) => {
    let sum = 0;
    let k = 0;
    for (let i = 0; i < n; i++) {
      if (fromLow ? t[i] > lo + band : t[i] < hi - band) continue;
      const d = [pts[i * 3] - centroid[0] - t[i] * u[0], pts[i * 3 + 1] - centroid[1] - t[i] * u[1], pts[i * 3 + 2] - centroid[2] - t[i] * u[2]];
      sum += Math.hypot(d[0], d[1], d[2]);
      k++;
    }
    return k ? sum / k : 0;
  };
  if (radius(false) > radius(true) * 1.2) u = [-u[0], -u[1], -u[2]];
  return quatFromTo(u, [0, 1, 0]);
}

/** Manual corrections, applied on top of the current orientation (in world space). */
export const TURNS = {
  /** Tip forwards or backwards by 90° (about X). */
  tipX: axisAngle([1, 0, 0], Math.PI / 2),
  /** Tip sideways by 90° (about Z). */
  tipZ: axisAngle([0, 0, 1], Math.PI / 2),
  /** Upside down. */
  flip: axisAngle([1, 0, 0], Math.PI),
};
