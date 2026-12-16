// A charm's hang: two damped angular springs, tilting *out* from the bottle
// and swinging *sideways* along it. Lightweight (a few multiplies a frame), stable at
// any frame rate (semi-implicit Euler in sub-steps), and it goes to sleep
// when settled so the scene can stop rendering. Pure, unit-tested.

export interface Swing {
  /** Outward tilt from straight down (rad), never below `minOut` (the bottle is in the way). */
  out: number;
  /** Sideways swing (rad). */
  side: number;
  vOut: number;
  vSide: number;
}

export interface PendulumParams {
  /** Natural frequency (rad/s): longer charms swing slower. */
  omega: number;
  /** Damping ratio (< 1 swings a few times, then settles). */
  zeta: number;
  /** The tilt the charm rests at: 0, or what it takes to clear the bottle. */
  minOut: number;
  /** Largest sideways swing (rad). */
  maxSide: number;
}

const SLEEP_ANGLE = 0.0015;
const SLEEP_SPEED = 0.004;
const STEP = 1 / 240;

export const rest = (p: PendulumParams): Swing => ({ out: p.minOut, side: 0, vOut: 0, vSide: 0 });

/** Natural frequency for a hanging length (in normalised bottle units, 1 ≈ 24 cm). */
export const omegaFor = (length: number) => Math.sqrt(9.81 / Math.max(0.02, length * 0.24)) * 0.8;

/**
 * Advance by `dt` seconds. `pushOut` and `pushSide` are angular accelerations
 * (rad/s²) from the bottle moving (turning, a tap). Returns true while moving.
 */
export function step(s: Swing, p: PendulumParams, dt: number, pushOut = 0, pushSide = 0): boolean {
  const k = p.omega * p.omega;
  const c = 2 * p.zeta * p.omega;
  let t = Math.min(dt, 0.1);
  while (t > 1e-6) {
    const h = Math.min(STEP, t);
    t -= h;
    s.vOut += (-k * (s.out - p.minOut) - c * s.vOut + pushOut) * h;
    s.vSide += (-k * s.side - c * s.vSide + pushSide) * h;
    s.out += s.vOut * h;
    s.side += s.vSide * h;
    // The bottle stops it swinging inward: a soft bounce off the wall.
    if (s.out < p.minOut) {
      s.out = p.minOut;
      if (s.vOut < 0) s.vOut *= -0.3;
    }
    if (Math.abs(s.side) > p.maxSide) {
      s.side = Math.sign(s.side) * p.maxSide;
      s.vSide *= -0.3;
    }
  }
  const moving =
    Math.abs(s.out - p.minOut) > SLEEP_ANGLE ||
    Math.abs(s.side) > SLEEP_ANGLE ||
    Math.abs(s.vOut) > SLEEP_SPEED ||
    Math.abs(s.vSide) > SLEEP_SPEED;
  if (!moving) Object.assign(s, rest(p));
  return moving;
}

/** A one-off kick (rad/s), e.g. when a charm is hooked on. */
export function kick(s: Swing, out: number, side: number) {
  s.vOut += out;
  s.vSide += side;
}
