// The water surface as a small physics simulation (no three.js, unit-tested).
//
// A damped wave equation on a disc, solved on an N×N grid. Lengths are in
// units of the surface radius, so one simulation fits any bottle. The walls
// reflect, so ripples bounce, cross and interfere on their own.
//
// Moving the bottle is modelled as in a real tank: under a sideways
// acceleration the resting surface is a tilted plane (slope = −a/g), imposed
// at the walls. Slosh, its rebound and the swirl round a bottle that is being
// circled all emerge from that; nothing is keyframed.

export const GRID = 64;
/** Wave speed (radii/s). The first slosh mode is 1.84·C/2π ≈ 1.8 Hz. */
const C = 6;
const STEP = 1 / 360;
/** Overall damping, and extra damping of short ripples (viscosity). */
const DRAG = 1.8;
const VISCOSITY = 8; // per second, between neighbouring cells
/** Heights are softly limited to this (in radii), so nothing leaves the bottle. */
const MAX_HEIGHT = 0.4;
const DX = 2 / GRID;
/** Slosh frequency (rad/s), for driving the surface at resonance. */
export const SLOSH_OMEGA = 1.841 * C;

export class WaveSim {
  readonly height = new Float32Array(GRID * GRID);
  private readonly vel = new Float32Array(GRID * GRID);
  /** Cells inside the disc, and their neighbours (−1 where there is wall). */
  private readonly cells: Int32Array;
  private readonly near: Int32Array;
  /** For every cell outside, the inside cell whose value it borrows. */
  private readonly borrow: Int32Array;
  private pending = 0;
  peak = 0;

  constructor() {
    const N = GRID;
    const at = (i: number) => (i + 0.5) * DX - 1;
    const inside = (i: number, j: number) => i >= 0 && j >= 0 && i < N && j < N && at(i) ** 2 + at(j) ** 2 < 1;
    const cells: number[] = [];
    const near: number[] = [];
    const borrow: number[] = [];
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        if (inside(i, j)) {
          cells.push(j * N + i);
          near.push(
            inside(i + 1, j) ? j * N + i + 1 : -1,
            inside(i - 1, j) ? j * N + i - 1 : -1,
            inside(i, j + 1) ? (j + 1) * N + i : -1,
            inside(i, j - 1) ? (j - 1) * N + i : -1,
          );
        } else {
          const k = (1 - 1.5 * DX) / Math.hypot(at(i), at(j));
          const to = (v: number) => Math.floor((at(v) * k + 1) / DX);
          borrow.push(j * N + i, to(j) * N + to(i));
        }
      }
    }
    this.cells = Int32Array.from(cells);
    this.near = Int32Array.from(near);
    this.borrow = Int32Array.from(borrow);
  }

  /** Advance by `dt` seconds with the bottle accelerating at (ax, ay), in g. */
  advance(dt: number, ax = 0, ay = 0) {
    this.pending = Math.min(this.pending + dt, 0.06);
    while (this.pending >= STEP) {
      this.pending -= STEP;
      this.step(ax, ay);
    }
    this.limit();
  }

  /** Push the surface at (x, y) down (amount > 0) or up, like a landing drop. */
  poke(x: number, y: number, radius: number, amount: number) {
    const { cells, height } = this;
    for (let c = 0; c < cells.length; c++) {
      const k = cells[c];
      const dx = ((k % GRID) + 0.5) * DX - 1 - x;
      const dy = (Math.floor(k / GRID) + 0.5) * DX - 1 - y;
      const d2 = (dx * dx + dy * dy) / (radius * radius);
      // A dent with a raised rim, which holds (almost) no net volume.
      if (d2 < 9) height[k] -= amount * (1 - d2) * Math.exp(-d2);
    }
    this.limit();
  }

  /** Surface height (in radii) at a point of the disc. */
  sample(x: number, y: number) {
    const i = Math.min(GRID - 1, Math.max(0, Math.floor((x + 1) / DX)));
    const j = Math.min(GRID - 1, Math.max(0, Math.floor((y + 1) / DX)));
    return this.height[j * GRID + i];
  }

  /** Surface slope at a point, measured over a cube's width so that ice rides waves smoothly. */
  slope(x: number, y: number): [number, number] {
    const e = 0.16;
    // Stay inside the disc, where the heights are.
    const k = Math.min(1, 0.78 / Math.max(1e-6, Math.hypot(x, y)));
    const [u, v] = [x * k, y * k];
    return [(this.sample(u + e, v) - this.sample(u - e, v)) / (2 * e), (this.sample(u, v + e) - this.sample(u, v - e)) / (2 * e)];
  }

  /** Whether any visible motion is left. */
  get calm() {
    return this.peak < 7e-4;
  }

  reset() {
    this.height.fill(0);
    this.vel.fill(0);
    this.pending = this.peak = 0;
  }

  /**
   * Write (height, slope x, slope y, curvature) per cell for the shaders.
   * Cells outside the disc copy their nearest inside cell so that filtering
   * right at the wall stays correct.
   */
  write(set: (index: number, h: number, sx: number, sy: number, curve: number) => void) {
    const { cells, near, height: h, borrow } = this;
    for (let c = 0; c < cells.length; c++) {
      const k = cells[c];
      const v = h[k];
      const n = c * 4;
      const e = near[n] < 0 ? v : h[near[n]];
      const w = near[n + 1] < 0 ? v : h[near[n + 1]];
      const s = near[n + 2] < 0 ? v : h[near[n + 2]];
      const o = near[n + 3] < 0 ? v : h[near[n + 3]];
      const spanX = (near[n] < 0 ? 0 : 1) + (near[n + 1] < 0 ? 0 : 1);
      const spanY = (near[n + 2] < 0 ? 0 : 1) + (near[n + 3] < 0 ? 0 : 1);
      set(k, v, spanX ? (e - w) / (spanX * DX) : 0, spanY ? (s - o) / (spanY * DX) : 0, (e + w + s + o - 4 * v) / (DX * DX));
    }
    return borrow;
  }

  private step(ax: number, ay: number) {
    const { cells, near, height: h, vel } = this;
    const k = (C * C) / (DX * DX);
    const gx = -ax * DX;
    const gy = -ay * DX;
    const drag = Math.exp(-DRAG * STEP);
    const visc = VISCOSITY;
    let mean = 0;
    for (let c = 0; c < cells.length; c++) {
      const i = cells[c];
      const n = c * 4;
      const v = h[i];
      // Beyond a wall the surface continues at the slope the acceleration sets.
      const e = near[n] < 0 ? v + gx : h[near[n]];
      const w = near[n + 1] < 0 ? v - gx : h[near[n + 1]];
      const s = near[n + 2] < 0 ? v + gy : h[near[n + 2]];
      const o = near[n + 3] < 0 ? v - gy : h[near[n + 3]];
      vel[i] = (vel[i] + k * (e + w + s + o - 4 * v) * STEP) * drag;
    }
    for (let c = 0; c < cells.length; c++) {
      const i = cells[c];
      const n = c * 4;
      const v = vel[i];
      const lap =
        (near[n] < 0 ? 0 : vel[near[n]] - v) +
        (near[n + 1] < 0 ? 0 : vel[near[n + 1]] - v) +
        (near[n + 2] < 0 ? 0 : vel[near[n + 2]] - v) +
        (near[n + 3] < 0 ? 0 : vel[near[n + 3]] - v);
      h[i] += (v + visc * lap * STEP) * STEP;
      vel[i] = v + visc * lap * STEP;
      mean += h[i];
    }
    // Water is incompressible: the mean level never drifts.
    mean /= cells.length;
    for (let c = 0; c < cells.length; c++) h[cells[c]] -= mean;
  }

  private limit() {
    const { cells, height: h, vel } = this;
    let peak = 0;
    let speed = 0;
    for (let c = 0; c < cells.length; c++) {
      peak = Math.max(peak, Math.abs(h[cells[c]]));
      speed = Math.max(speed, Math.abs(vel[cells[c]]));
    }
    if (peak > MAX_HEIGHT) {
      const k = MAX_HEIGHT / peak;
      for (let c = 0; c < cells.length; c++) {
        h[cells[c]] *= k;
        vel[cells[c]] *= k;
      }
      peak = MAX_HEIGHT;
    }
    // Passing through level at speed is not calm.
    this.peak = Math.max(peak, speed / SLOSH_OMEGA);
  }
}
