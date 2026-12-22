// The sound of the water, synthesised: no audio files. Bubbles are short
// rising tones, sloshing and pouring are shaped noise. Nothing exists until
// the first sound after a click or key press, and the audio device is let go
// again when it has been quiet for a moment.

const VOLUME = 1;
/** Quiet for this long (ms): release the audio device. */
const RELEASE_MS = 2500;
/** The shortest time between two sounds of a kind (ms). */
const GAP = { slosh: 260, pop: 55, clink: 80, splash: 300 } as const;
export type WaterKind = keyof typeof GAP;

let enabled = false;
/** Browsers only allow sound once the user has done something. */
let touched = false;
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
let releaseTimer = 0;
const lastAt: Partial<Record<WaterKind, number>> = {};
let pouring: { gain: GainNode; band: BiquadFilterNode; src: AudioBufferSourceNode; timer: number; level: number } | null = null;

if (typeof window !== "undefined") {
  const touch = () => {
    touched = true;
    window.removeEventListener("pointerdown", touch, true);
    window.removeEventListener("keydown", touch, true);
  };
  window.addEventListener("pointerdown", touch, true);
  window.addEventListener("keydown", touch, true);
}

/** Switch all water sounds on or off (the user's setting). */
export function setWaterSounds(on: boolean) {
  enabled = on;
  if (on) return;
  stopPour();
  void ctx?.suspend().catch(() => {});
}

/** The audio graph, running, or null when nothing may be heard now. */
function audio(): AudioContext | null {
  // A bottle in a window you aren't using stays silent.
  if (!enabled || !touched || !document.hasFocus() || typeof AudioContext === "undefined") return null;
  if (!ctx) {
    try {
      ctx = new AudioContext();
    } catch {
      return null;
    }
    master = ctx.createGain();
    master.gain.value = VOLUME;
    master.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state !== "running") void ctx.resume().catch(() => {});
  window.clearTimeout(releaseTimer);
  releaseTimer = window.setTimeout(release, RELEASE_MS);
  return ctx;
}

function release() {
  if (pouring) releaseTimer = window.setTimeout(release, RELEASE_MS);
  else void ctx?.suspend().catch(() => {});
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** A gain that swells to `peak` and dies away. */
function envelope(c: AudioContext, at: number, attack: number, decay: number, peak: number): GainNode {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  g.connect(master!);
  return g;
}

function tone(c: AudioContext, at: number, from: number, to: number, length: number, peak: number) {
  const o = c.createOscillator();
  o.frequency.setValueAtTime(from, at);
  o.frequency.exponentialRampToValueAtTime(to, at + length);
  o.connect(envelope(c, at, 0.004, length, peak));
  o.start(at);
  o.stop(at + length + 0.03);
}

function wash(c: AudioContext, at: number, from: number, via: number, attack: number, decay: number, peak: number) {
  const s = c.createBufferSource();
  s.buffer = noise;
  const f = c.createBiquadFilter();
  f.type = "bandpass";
  f.Q.value = 0.9;
  f.frequency.setValueAtTime(from, at);
  f.frequency.exponentialRampToValueAtTime(via, at + attack);
  f.frequency.exponentialRampToValueAtTime(from * 0.8, at + attack + decay);
  s.connect(f).connect(envelope(c, at, attack, decay, peak));
  s.start(at, Math.random());
  s.stop(at + attack + decay + 0.03);
}

/** A bubble: the smaller, the higher. */
function bubble(c: AudioContext, at: number, strength: number) {
  const f = rnd(1050, 1500) - 700 * strength;
  tone(c, at, f, f * rnd(1.5, 2.1), rnd(0.035, 0.075), 0.05 + 0.1 * strength);
}

/** Play a water sound, `strength` 0 (faint) … 1 (loud). */
export function playWater(kind: WaterKind, strength: number) {
  const now = performance.now();
  if (now - (lastAt[kind] ?? -1e9) < GAP[kind]) return;
  const c = audio();
  if (!c) return;
  lastAt[kind] = now;
  const s = Math.max(0, Math.min(1, strength));
  const t = c.currentTime + 0.005;
  if (kind === "pop") bubble(c, t, s);
  else if (kind === "clink") {
    const f = rnd(2300, 3000);
    tone(c, t, f, f * 0.98, 0.09, 0.02 + 0.05 * s);
    tone(c, t, f * 1.63, f * 1.6, 0.05, 0.01 + 0.025 * s);
  } else if (kind === "slosh") {
    wash(c, t, rnd(210, 290), rnd(480, 640) + 260 * s, 0.1, 0.3, 0.05 + 0.2 * s);
    if (s > 0.35) bubble(c, t + rnd(0.1, 0.25), s * 0.6);
  } else {
    wash(c, t, 700, 1900, 0.05, 0.3 + 0.5 * s, 0.06 + 0.24 * s);
    for (let i = 0; i < 2 + s * 9; i++) bubble(c, t + rnd(0.06, 0.25 + 0.8 * s), rnd(0.2, 0.9) * Math.max(0.4, s));
  }
}

/** Water runs from the bottle until `stopPour`. */
export function startPour() {
  stopPour();
  const c = audio();
  if (!c || !master) return;
  const src = c.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  const band = c.createBiquadFilter();
  band.type = "bandpass";
  band.Q.value = 1.1;
  band.frequency.value = 520;
  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, c.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.16, c.currentTime + 0.18);
  src.connect(band).connect(gain).connect(master);
  src.start();
  const p = { gain, band, src, timer: 0, level: 0 };
  // Glugs, irregular as air gets in.
  const glug = () => {
    bubble(c, c.currentTime + 0.01, rnd(0.55, 1) * (1 - p.level * 0.5));
    p.timer = window.setTimeout(glug, rnd(70, 190));
  };
  p.timer = window.setTimeout(glug, 120);
  pouring = p;
}

/** How full the glass is (0…1): the pitch rises with it, as it really does. */
export function pourLevel(level: number) {
  if (!pouring || !ctx) return;
  pouring.level = Math.max(0, Math.min(1, level));
  pouring.band.frequency.setTargetAtTime(520 + 900 * pouring.level, ctx.currentTime, 0.1);
}

export function stopPour() {
  const p = pouring;
  if (!p || !ctx) return;
  pouring = null;
  window.clearTimeout(p.timer);
  p.gain.gain.cancelScheduledValues(ctx.currentTime);
  p.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.05);
  p.src.stop(ctx.currentTime + 0.35);
}
