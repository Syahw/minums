// Procedural liquid inside a bottle's cavity profile.
//
// - Motion: `WaveSim`, a wave equation with reflecting walls, driven by how the
//   bottle is moved, by pouring and by bubbles and droplets.
// - Shape: the wall of water is a lathe of the cavity, cut per pixel at the
//   simulated surface; the surface is a disc displaced by the same heights, so
//   the two meet exactly along a moving waterline.
// - Shading: every pixel is one ray entering the water. The shader refracts
//   it, traces it to where it leaves (with total internal reflection), looks up
//   the studio in the direction it leaves in, and absorbs light over the
//   distance travelled. It needs no extra render pass.
// - Fill level is volume-correct (see `heightForFraction`) on a spring.
//
// `update()` reports whether anything is still moving, so the scene can stop
// rendering entirely when the water has settled.

import {
  ClampToEdgeWrapping,
  Color,
  DataTexture,
  DataUtils,
  Group,
  HalfFloatType,
  LatheGeometry,
  LinearFilter,
  Mesh,
  RGBAFormat,
  RingGeometry,
  ShaderMaterial,
  Vector2,
} from "three";
import type { BottleMood } from "../lib/mood";
import type { PetState } from "../lib/pet";
import { type DrinkStyle, drinkStyle } from "../look/drinks";
import { Bubbles, type Vessel } from "./bubbles";
import { IceCubes } from "./ice";
import { SURFACE_GLSL } from "./inside";
import { Pet } from "./pet";
import { bottom, filletProfile, heightForFraction, maxRadius, radiusAt, top, type Profile } from "./profile";
import { STUDIO_GLSL } from "./studioLight";
import { GRID, SLOSH_OMEGA, WaveSim } from "./waveSim";

/** Something to hear, 0 (faint) … 1 (loud). */
export type WaterSound = (kind: "slosh" | "pop" | "clink" | "splash", strength: number) => void;

/** How long a celebration holds the water at the brim (s). */
const SURGE = 1.15;
/** Ripples below this are only fizz. */
const CALM_PEAK = 0.06;
/** Fill spring. */
const FK = 26;
const FC = 2 * Math.sqrt(FK) * 0.9;
/** How long a swirl of the bottle lasts (s). */
const SWIRL = 1.05;
const PROFILE_SAMPLES = 256;
const half = DataUtils.toHalfFloat;

const FRAGMENT_GLSL = /* glsl */ `
uniform float uAzimuth;
uniform float uMaxRadius;
uniform vec3 uAbsorb;
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform vec3 uGlint;
uniform float uMurk;
uniform float uDusk;
uniform float uGlow;
varying vec3 vPos;
varying vec3 vNor;
${STUDIO_GLSL}

vec3 mEnv(vec3 d) {
  float c = cos(uAzimuth), s = sin(uAzimuth);
  // At dusk the studio's light turns golden.
  return mStudio(vec3(d.x * c - d.z * s, d.y, d.x * s + d.z * c)) * mix(vec3(1.0), vec3(1.12, 0.74, 0.5), uDusk * 0.75);
}
vec3 mUp(vec2 xz) {
  vec4 h = mSurf(xz);
  return normalize(vec3(-h.y, 1.0, -h.z));
}
vec3 mOut(vec3 p) {
  vec2 o = normalize(p.xz + 1e-6);
  return normalize(vec3(o.x, -clamp(mWall(p.y).y, -6.0, 6.0), o.y));
}
// Signed "outside-ness" of the three boundaries: wall, base, surface.
vec3 mSides(vec3 p) {
  return vec3(length(p.xz) - mWall(p.y).x, uBase - p.y, p.y - uLevel - uRadius * mSurf(p.xz).x);
}
float mMax(vec3 v) { return max(v.x, max(v.y, v.z)); }

// Distance along d until the ray leaves the water.
float mExit(vec3 p, vec3 d) {
  float a = max(dot(d.xz, d.xz), 1e-5);
  float b = dot(p.xz, d.xz);
  float far = (-b + sqrt(max(0.0, b * b - a * (dot(p.xz, p.xz) - uMaxRadius * uMaxRadius)))) / a;
  if (d.y < -1e-4) far = min(far, (uBase - p.y) / d.y);
  if (d.y > 1e-4) far = min(far, (uLevel + uRadius * 0.45 * uScale - p.y) / d.y);
  far = max(far, 1e-4);
  float lo = 0.0, hi = far;
  for (int i = 1; i <= 12; i++) {
    float t = far * float(i) / 12.0;
    if (mMax(mSides(p + d * t)) > 0.0) { hi = t; break; }
    lo = t;
  }
  for (int i = 0; i < 6; i++) {
    float m = 0.5 * (lo + hi);
    if (mMax(mSides(p + d * m)) > 0.0) hi = m; else lo = m;
  }
  return lo;
}

vec4 mWater(vec3 p, vec3 n) {
  vec3 v = normalize(p - cameraPosition);
  float fr = 0.02 + 0.98 * pow(1.0 - clamp(-dot(v, n), 0.0, 1.0), 5.0);
  vec3 col = mEnv(reflect(v, n)) * fr;
  vec3 d = refract(v, n, 1.0 / 1.333);
  float through = 1.0 - fr;
  float len = 0.0;
  float first = 0.0;
  vec3 q = p;
  for (int b = 0; b < 3; b++) {
    float t = mExit(q, d);
    q += d * t;
    len += t;
    if (b == 0) first = t;
    vec3 s = mSides(q);
    vec3 inward = s.z >= s.x && s.z >= s.y ? -mUp(q.xz) : (s.y >= s.x ? vec3(0.0, 1.0, 0.0) : -mOut(q));
    vec3 pass = exp(-uAbsorb * len) * through;
    // Light focused by the ripples above lands on the walls and base.
    if (s.z < max(s.x, s.y)) {
      float focus = clamp(-mSurf(q.xz * 0.92).w * 0.055, 0.0, 2.2);
      col += pass * mix(uGlint, vec3(1.0), 0.3) * focus * focus * exp(-(uLevel - q.y) * 1.4);
    }
    vec3 o = refract(d, inward, 1.333);
    if (dot(o, o) < 0.01) { d = reflect(d, inward); q += inward * 1e-4; if (b == 2) col += pass * 0.35 * mEnv(d); continue; }
    float f = 0.02 + 0.98 * pow(1.0 - clamp(-dot(o, inward), 0.0, 1.0), 5.0);
    col += pass * (1.0 - f) * mEnv(o);
    break;
  }
  // Light scattered back by the water itself: aqua near the top, blue below.
  float depth = clamp((p.y - uBase) / max(0.001, uLevel - uBase), 0.0, 1.0);
  float body = 1.0 - exp(-len * uMurk);
  vec3 deep = mix(uDeep, uDeep * 0.35 + vec3(0.11, 0.03, 0.17), uDusk * 0.85);
  // Sunset: peach at the surface, falling through rose into the drink's own deep colour.
  vec3 sky = mix(vec3(0.72, 0.04, 0.2), vec3(1.0, 0.26, 0.02), smoothstep(0.35, 1.0, depth));
  vec3 shallow = mix(uShallow, uShallow * 0.04 + sky * 0.96, uDusk);
  col += mix(deep, shallow, mix(depth * depth, smoothstep(0.05, 0.9, depth), uDusk)) * body * through;
  // A long streak lights the water from within.
  col += mix(uGlint, vec3(1.0, 0.36, 0.1), uDusk * 0.9) * uGlow * body * through * (0.08 + 0.17 * (1.0 - depth)) * (1.0 - 0.35 * uDusk);
  return vec4(col, mix(0.7, 0.97, 1.0 - exp(-first * 2.0 * uMurk)));
}
`;

const OUTPUT_GLSL = /* glsl */ `
  gl_FragColor = vec4(c.rgb, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * c.a, c.a) * cover;
`;

export class WaterVolume {
  readonly group = new Group();
  private readonly body: Mesh<LatheGeometry, ShaderMaterial>;
  private readonly surface: Mesh<RingGeometry, ShaderMaterial>;
  private readonly sim = new WaveSim();
  private readonly bubbles: Bubbles;
  private readonly heights = halfTexture(GRID, GRID);
  private readonly profile = halfTexture(PROFILE_SAMPLES, 1);
  /** Shared with the ground, which shows the light the ripples focus. */
  readonly uniforms = {
    uHeights: { value: this.heights },
    uProfile: { value: this.profile },
    uLevel: { value: 0 },
    uRadius: { value: 0.1 },
    uScale: { value: 1 },
    uBase: { value: 0 },
    uTop: { value: 1 },
    uMaxRadius: { value: 0.1 },
    uAzimuth: { value: 0 },
    uAbsorb: { value: new Color(11, 3.2, 0.7) },
    uShallow: { value: new Color(0.012, 0.3, 0.56) },
    uDeep: { value: new Color(0.002, 0.07, 0.5) },
    uGlint: { value: new Color(0.3, 0.78, 1) },
    uMurk: { value: 7 },
    uDusk: { value: 0 },
    uGlow: { value: 0 },
  };
  private readonly vessel: Vessel;
  private readonly cavity: Profile;
  private level = 0;
  private levelVel = 0;
  private target = 0;
  private height = 0;
  private accX = 0;
  private accZ = 0;
  /** The bottle being circled by hand: time left, strength, phase, direction. */
  private swirl = { left: 0, strength: 0, phase: 0, dir: 1 };
  private spawn = 0;
  private style: DrinkStyle = drinkStyle("water");
  /** The colours are still blending into `style`. */
  private blending = false;
  private readonly ice: IceCubes;
  private pet: Pet | null = null;
  private fizz = 0;
  private mood: Pick<BottleMood, "dusk" | "glow"> = { dusk: 0, glow: 0 };
  /** Time left of a celebration (s). */
  private surge = 0;
  /** Told about everything there is to hear. */
  onSound: WaterSound | null = null;
  private lastPeak = 0;
  private quiet = 0;

  constructor(
    cavity: Profile,
    private readonly reducedMotion = false,
  ) {
    this.cavity = filletProfile(cavity, maxRadius(cavity) * 0.22);
    this.bubbles = new Bubbles(this.uniforms);
    this.writeProfile();
    this.vessel = {
      base: bottom(this.cavity),
      top: top(this.cavity),
      radius: (y) => radiusAt(this.cavity, y),
      surface: (x, z) => {
        const u = this.uniforms;
        const r = u.uRadius.value;
        return this.height + this.sim.sample(x / r, z / r) * r * u.uScale.value;
      },
      hit: (x, z, size, droplet) => {
        const r = this.uniforms.uRadius.value;
        this.sim.poke(x / r, z / r, droplet ? 0.1 : 0.08, (droplet ? 5 : -2.2) * size);
        // Fizz is too fine to hear.
        if (size > 0.0052) this.onSound?.(size > 0.015 ? "splash" : "pop", size > 0.015 ? 0.25 : Math.min(1, size * 80));
      },
    };

    // The water writes depth: it is drawn before the shell, so the far wall of
    // a clear bottle is hidden behind it instead of being painted over it.
    const material = (vertexShader: string, fragmentShader: string) =>
      new ShaderMaterial({ uniforms: this.uniforms, vertexShader, fragmentShader, transparent: true, premultipliedAlpha: true });

    this.body = new Mesh(
      new LatheGeometry(
        this.cavity.map(([r, y]) => new Vector2(r, y)),
        128,
      ),
      material(
        /* glsl */ `varying vec3 vPos; varying vec3 vNor;
        void main() { vPos = position; vNor = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        /* glsl */ `${SURFACE_GLSL}${FRAGMENT_GLSL}
        void main() {
          float gap = uLevel + uRadius * mSurf(vPos.xz).x - vPos.y;
          float aa = max(fwidth(vPos.y), 1e-5);
          float cover = clamp(gap / aa + 0.5, 0.0, 1.0);
          if (cover <= 0.0) discard;
          vec3 n = vNor.y < -0.95 ? vec3(0.0, -1.0, 0.0) : mOut(vPos);
          vec4 c = mWater(vPos, n);
          // The meniscus: water climbs the wall a little and catches the light.
          c.rgb += mix(uGlint, vec3(1.0), 0.5) * 0.55 * exp(-gap * gap / 9e-6);
          ${OUTPUT_GLSL}
        }`,
      ),
    );
    this.body.renderOrder = 1;

    const disc = new RingGeometry(0.0001, 1, 128, 40);
    disc.rotateX(-Math.PI / 2);
    this.surface = new Mesh(
      disc,
      material(
        /* glsl */ `${SURFACE_GLSL} varying vec3 vPos; varying vec3 vNor;
        void main() {
          // Follow the wall: the disc widens or narrows with the local height.
          float r = length(position.xz);
          vec2 dir = position.xz / max(r, 1e-5);
          float y = uLevel + uRadius * mSurf(dir * uRadius).x;
          vec2 xz = dir * r * mWall(y).x;
          vPos = vec3(xz.x, uLevel + uRadius * mSurf(xz).x, xz.y);
          vNor = normal;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(vPos, 1.0);
        }`,
        /* glsl */ `${SURFACE_GLSL}${FRAGMENT_GLSL}
        void main() {
          float cover = 1.0;
          vec4 c = mWater(vPos - vec3(0.0, 1e-4, 0.0), mUp(vPos.xz));
          float gap = mWall(vPos.y).x - length(vPos.xz);
          c.rgb += mix(uGlint, vec3(1.0), 0.5) * 0.35 * exp(-gap * gap / 1.2e-5);
          ${OUTPUT_GLSL}
        }`,
      ),
    );
    this.surface.renderOrder = 1;
    this.body.frustumCulled = this.surface.frustumCulled = false;

    const neck = radiusAt(this.cavity, this.vessel.top);
    this.ice = new IceCubes(this.uniforms, Math.min(maxRadius(cavity) * 0.4, neck * 0.7), this.vessel, (x, z) => {
      const u = this.uniforms;
      const r = u.uRadius.value;
      const s = this.sim.slope(x / r, z / r);
      return [s[0] * u.uScale.value, s[1] * u.uScale.value];
    }, (speed) => this.onSound?.("clink", Math.min(1, speed * 5)));
    this.group.add(this.body, this.surface, this.bubbles.points, this.ice.group);
    this.apply();
  }

  /** Target fill (0…1 by volume). */
  setFill(fraction: number, animate = true, pouring = false) {
    const f = Math.min(1, Math.max(0, fraction));
    if (!animate || this.reducedMotion) {
      this.level = this.target = f;
      this.levelVel = 0;
      this.apply();
      return;
    }
    const delta = f - this.target;
    this.target = f;
    // A sip tips the bottle a little (pouring tips it for real); `update`
    // handles liquid arriving.
    if (!pouring && delta < -0.001) this.disturb(Math.min(0.6, -delta * 3));
  }

  /** Change what the liquid is and whether there's ice in it. */
  setContents(type: string, ice: boolean, animate = true) {
    const move = animate && !this.reducedMotion;
    const style = drinkStyle(type);
    if (style !== this.style) {
      this.style = style;
      this.blending = move;
      if (!move) this.blend(1);
      else if (this.level > 0.03) this.bubbles.bubble(12, this.vessel);
    }
    this.ice.set(ice, move);
  }

  /** Who lives in here (null: nobody). */
  setPet(state: PetState | null) {
    if (state && this.pet?.fits(state)) return this.pet.setMood(state);
    if (this.pet) {
      this.group.remove(this.pet.group);
      this.pet.dispose();
      this.pet = null;
    }
    if (!state) return;
    this.pet = new Pet(this.uniforms, state, this.vessel, maxRadius(this.cavity), () => this.uniforms.uAzimuth.value);
    this.pet.update(0);
    this.group.add(this.pet.group);
  }

  /** The companion celebrates a drink (more so when the goal is reached). */
  cheer(times: number) {
    if (!this.reducedMotion) this.pet?.cheer(times);
  }

  /** The evening's tint and the streak's glow. */
  setMood(mood: BottleMood) {
    this.mood = mood;
    if (this.reducedMotion) this.settleMood(1);
  }

  /** The goal is reached: the water wells up to the brim, churning, then sinks back. */
  overflow() {
    if (this.reducedMotion) return;
    this.surge = SURGE;
    this.bubbles.bubble(40, this.vessel);
    this.onSound?.("splash", 1);
  }

  /** Something in here moves by itself: a companion, or fizz. */
  get alive() {
    return !this.reducedMotion && (!!this.pet || (this.style.fizz > 0 && this.level > 0.02));
  }

  get fill() {
    return this.target;
  }

  /** Swirl the bottle by hand, as one swirls a glass: `strength` 0…1. */
  disturb(strength = 0.6) {
    if (this.reducedMotion) return;
    const s = this.swirl;
    if (s.left <= 0) {
      s.phase = Math.random() * Math.PI * 2;
      s.dir = Math.random() < 0.5 ? -1 : 1;
      s.strength = 0;
    }
    s.left = SWIRL;
    s.strength = Math.min(1, s.strength + strength);
    if (this.level > 0.03) this.bubbles.bubble(Math.round(strength * 14), this.vessel);
    if (strength > 0.4) this.pet?.startle();
  }

  /** The bottle's sideways acceleration (world x, z; in g) until the next `update`. */
  accelerate(x: number, z: number) {
    if (this.reducedMotion) return;
    this.accX += x;
    this.accZ += z;
  }

  /** The studio follows the camera: keep the refracted lights in step. */
  setAzimuth(a: number) {
    this.uniforms.uAzimuth.value = a;
  }

  /**
   * Advance the simulation. Returns true while anything is still settling.
   * While `awake`, the companion and the fizz carry on by themselves (see
   * `alive`); otherwise they wind down so that drawing can stop.
   */
  update(dt: number, awake = false): boolean {
    // Fill spring.
    this.surge = Math.max(0, this.surge - dt);
    const target = this.surge > 0 ? Math.max(this.target, 0.985) : this.target;
    const acc = FK * (target - this.level) - FC * this.levelVel;
    this.levelVel += acc * dt;
    this.level += this.levelVel * dt;
    if (Math.abs(this.target - this.level) < 1e-4 && Math.abs(this.levelVel) < 1e-4) {
      this.level = this.target;
      this.levelVel = 0;
    }
    const s = this.swirl;
    if (s.left > 0) {
      s.left -= dt;
      s.phase += s.dir * SLOSH_OMEGA * dt;
      const push = s.strength * 0.15 * Math.sin(Math.PI * Math.max(0, s.left / SWIRL)) ** 2;
      this.accX += Math.cos(s.phase) * push;
      this.accZ += Math.sin(s.phase) * push;
    }
    this.pour(dt);
    if (this.blending) this.blending = this.blend(1 - Math.exp(-dt * 5));
    if (this.style.fizz && awake && !this.reducedMotion && this.level > 0.02) {
      // Stirring a fizzy drink sets it off.
      this.fizz += dt * this.style.fizz * (1 + Math.min(4, this.sim.peak * 16));
      const n = Math.floor(this.fizz);
      this.fizz -= n;
      this.bubbles.bubble(n, this.vessel, true);
    }
    const tinting = this.settleMood(1 - Math.exp(-dt * 2.5));
    const icy = this.ice.update(dt);
    if (this.pet) {
      this.pet.doze(!awake);
      if (!this.reducedMotion) this.pet.update(dt);
    }

    if (this.accX || this.accZ || !this.sim.calm) this.sim.advance(dt, this.accX, this.accZ);
    this.accX = this.accZ = 0;
    if (this.bubbles.alive) this.bubbles.update(dt, this.vessel);

    // Fizz pops ripple the surface and jiggle the ice for as long as it's
    // awake; that alone doesn't count as unsettled.
    const fizzing = awake && this.style.fizz > 0 && !this.reducedMotion;
    const stirred = fizzing ? this.sim.peak > CALM_PEAK : this.bubbles.alive > 0 || !this.sim.calm || icy;
    const cheering = !this.reducedMotion && !!this.pet?.busy;
    this.listen(dt);
    const moving = this.level !== this.target || this.surge > 0 || tinting || s.left > 0 || stirred || this.blending || cheering;
    if (!moving && !fizzing) this.sim.reset();
    this.apply();
    return moving;
  }

  debugState() {
    return {
      level: +this.level.toFixed(4),
      target: this.target,
      peak: +this.sim.peak.toFixed(4),
      bubbles: this.bubbles.alive,
    };
  }

  dispose() {
    this.body.geometry.dispose();
    this.body.material.dispose();
    this.surface.geometry.dispose();
    this.surface.material.dispose();
    this.bubbles.dispose();
    this.ice.dispose();
    this.pet?.dispose();
    this.heights.dispose();
    this.profile.dispose();
  }

  /** Water washing against the walls is heard as each new swell builds. */
  private listen(dt: number) {
    const peak = this.sim.peak;
    this.quiet -= dt;
    if (peak > CALM_PEAK && peak > this.lastPeak * 1.02 && this.quiet <= 0) {
      this.quiet = 0.34;
      this.onSound?.("slosh", Math.min(1, peak * 3.2));
    }
    this.lastPeak = peak;
  }

  /** Ease toward the current mood by `k`. Returns whether it's still off. */
  private settleMood(k: number): boolean {
    let off = false;
    for (const [u, to] of [
      [this.uniforms.uDusk, this.mood.dusk],
      [this.uniforms.uGlow, this.mood.glow],
    ] as const) {
      u.value += (to - u.value) * k;
      if (Math.abs(to - u.value) < 0.003) u.value = to;
      else off = true;
    }
    return off;
  }

  /** Move the colours toward the current drink by `k`. Returns whether they're still off. */
  private blend(k: number): boolean {
    const u = this.uniforms;
    const s = this.style;
    let off = 0;
    for (const [c, to] of [
      [u.uAbsorb.value, s.absorb],
      [u.uShallow.value, s.shallow],
      [u.uDeep.value, s.deep],
      [u.uGlint.value, s.glint],
    ] as const) {
      const rgb = c.toArray().map((v, i) => v + (to[i] - v) * k);
      off = Math.max(off, ...rgb.map((v, i) => Math.abs(v - to[i])));
      c.setRGB(rgb[0], rgb[1], rgb[2]);
    }
    u.uMurk.value += (s.murk - u.uMurk.value) * k;
    return Math.max(off, Math.abs(s.murk - u.uMurk.value)) > 0.004;
  }

  /** Water arriving: it lands off centre, carries air down and splashes. */
  private pour(dt: number) {
    if (this.reducedMotion || this.levelVel < 0.03 || this.level < 0.01) return;
    this.spawn += dt * 45 * Math.min(1, this.levelVel * 2);
    while (this.spawn > 1) {
      this.spawn--;
      const x = 0.18 + (Math.random() - 0.5) * 0.3;
      const z = (Math.random() - 0.5) * 0.3;
      this.sim.poke(x, z, 0.16, 0.035);
      this.bubbles.bubble(1, this.vessel);
      const r = this.uniforms.uRadius.value;
      if (Math.random() < 0.3) this.bubbles.splash(1, x * r, z * r, 0.4, this.vessel);
    }
  }

  private apply() {
    const f = Math.max(0, this.level);
    const visible = f > 0.002;
    // The companion stays when the water is gone.
    this.body.visible = this.surface.visible = visible;
    const u = this.uniforms;
    const h = (this.height = heightForFraction(this.cavity, f));
    const r = Math.max(0.0005, radiusAt(this.cavity, h));
    // Near the very top or bottom the waves must not leave the cavity.
    const room = Math.min(h - this.vessel.base, this.vessel.top - h);
    u.uLevel.value = h;
    u.uRadius.value = r;
    u.uScale.value = Math.min(1, room / (r * 0.42));

    const d = this.heights.image.data as Uint16Array;
    const outside = this.sim.write((k, a, b, c, e) => {
      d[k * 4] = half(a);
      d[k * 4 + 1] = half(b);
      d[k * 4 + 2] = half(c);
      d[k * 4 + 3] = half(e);
    });
    for (let i = 0; i < outside.length; i += 2) d.copyWithin(outside[i] * 4, outside[i + 1] * 4, outside[i + 1] * 4 + 4);
    this.heights.needsUpdate = true;
  }

  private writeProfile() {
    const c = this.cavity;
    const y0 = bottom(c);
    const y1 = top(c);
    const u = this.uniforms;
    u.uBase.value = y0;
    u.uTop.value = y1;
    u.uMaxRadius.value = maxRadius(c);
    const d = this.profile.image.data as Uint16Array;
    const step = (y1 - y0) / PROFILE_SAMPLES;
    // Slopes are taken over a wider span, or refractions show the profile's facets.
    const bend = step * 4;
    for (let i = 0; i < PROFILE_SAMPLES; i++) {
      const y = y0 + (i + 0.5) * step;
      d[i * 4] = half(radiusAt(c, y));
      d[i * 4 + 1] = half((radiusAt(c, y + bend) - radiusAt(c, y - bend)) / (2 * bend));
    }
    this.profile.needsUpdate = true;
  }
}

function halfTexture(w: number, h: number): DataTexture {
  const t = new DataTexture(new Uint16Array(w * h * 4), w, h, RGBAFormat, HalfFloatType);
  t.minFilter = t.magFilter = LinearFilter;
  t.wrapS = t.wrapT = ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}
