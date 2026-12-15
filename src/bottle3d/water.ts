// Procedural liquid inside a bottle's cavity profile.
//
// - Body: a lathe of the cavity, cut by a clipping plane at the surface.
// - Surface: a polar grid whose vertex shader adds small waves and a slosh
//   tilt. The waves fade to zero at the rim and the clip plane follows the
//   tilt, so body and surface always meet.
// - Fill level is volume-correct (see `heightForFraction`) and animates with a
//   spring; slosh is a damped spring excited by fill changes and taps.
//
// `update()` reports whether anything is still moving, so the scene can stop
// rendering entirely when the water has settled.

import {
  Color,
  DoubleSide,
  Group,
  LatheGeometry,
  Mesh,
  MeshPhysicalMaterial,
  Plane,
  RingGeometry,
  Vector2,
  Vector3,
} from "three";
import { fresnelGlsl } from "./materials";
import { heightForFraction, radiusAt, type Profile } from "./profile";

const BASE_AMP = 0.0016;
const MAX_TILT = 0.16;
/** Slosh spring: ~1.1 Hz, lightly damped like water in a bottle. */
const K = 48;
const C = 2.6;
/** Fill spring. */
const FK = 26;
const FC = 2 * Math.sqrt(FK) * 0.9;

const WAVES_GLSL = /* glsl */ `
uniform float uTime;
uniform float uAmp;
uniform vec2 uTilt;
uniform float uRadius;
float mWave(vec2 p, float rim) {
  float w = sin(p.x * 61.0 + uTime * 2.3) * 0.55
          + sin(p.y * 47.0 - uTime * 1.9) * 0.35
          + sin((p.x + p.y) * 83.0 + uTime * 3.1) * 0.2;
  return w * uAmp * rim;
}
`;

export class WaterVolume {
  readonly group = new Group();
  private readonly body: Mesh<LatheGeometry, MeshPhysicalMaterial>;
  private readonly surface: Mesh<RingGeometry, MeshPhysicalMaterial>;
  private readonly plane = new Plane(new Vector3(0, -1, 0), 0);
  private readonly uniforms = {
    uTime: { value: 0 },
    uAmp: { value: BASE_AMP },
    uTilt: { value: new Vector2() },
    uRadius: { value: 0.1 },
    uLevel: { value: 0 },
    uBase: { value: 0 },
  };
  private level = 0;
  private levelVel = 0;
  private target = 0;
  private tilt = new Vector2();
  private tiltVel = new Vector2();
  private excite = 0;
  private time = 0;

  constructor(
    private readonly cavity: Profile,
    private readonly reducedMotion = false,
  ) {
    const bodyMat = new MeshPhysicalMaterial({
      color: new Color("#ffffff"),
      roughness: 0.08,
      metalness: 0,
      clearcoat: 0.5,
      clearcoatRoughness: 0.05,
      transparent: true,
      opacity: 0.58,
      side: DoubleSide,
      clippingPlanes: [this.plane],
      envMapIntensity: 0.45,
    });
    // Colour by height, deep at the bottom and bright toward the surface (the
    // same palette as the 2D glass), plus a little self-illumination so the
    // liquid stays saturated under bright studio light.
    bodyMat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying float vMY;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvMY = position.y;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\nvarying float vMY;\nuniform float uLevel;\nuniform float uBase;`)
        .replace(
          "#include <color_fragment>",
          /* glsl */ `#include <color_fragment>
          float mT = smoothstep(uBase, max(uBase + 0.001, uLevel), vMY);
          diffuseColor.rgb = mix(vec3(0.010, 0.075, 0.42), vec3(0.05, 0.36, 0.62), mT);`,
        )
        .replace(
          "#include <emissivemap_fragment>",
          "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.6;",
        )
        .replace("#include <opaque_fragment>", fresnelGlsl(0.9, 2.2, 0.04));
    };
    bodyMat.customProgramCacheKey = () => "minums-water-body";
    this.body = new Mesh(
      new LatheGeometry(
        cavity.map(([r, y]) => new Vector2(r, y)),
        64,
      ),
      bodyMat,
    );
    this.body.renderOrder = 1;

    const surfaceMat = new MeshPhysicalMaterial({
      color: new Color("#3cc4f5"),
      roughness: 0.03,
      metalness: 0,
      clearcoat: 1,
      transparent: true,
      opacity: 0.78,
      side: DoubleSide,
      envMapIntensity: 0.8,
      emissive: new Color("#1a8fe0"),
      emissiveIntensity: 0.35,
    });
    surfaceMat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>\n${WAVES_GLSL}`)
        .replace(
          "#include <beginnormal_vertex>",
          /* glsl */ `
          vec2 mP = position.xy * uRadius;
          float mRr = clamp(length(position.xy), 0.0, 1.0);
          float mRim = 1.0 - mRr * mRr;
          float mE = 0.0015;
          float mDx = (mWave(mP + vec2(mE, 0.0), mRim) - mWave(mP - vec2(mE, 0.0), mRim)) / (2.0 * mE) + uTilt.x;
          float mDy = (mWave(mP + vec2(0.0, mE), mRim) - mWave(mP - vec2(0.0, mE), mRim)) / (2.0 * mE) + uTilt.y;
          vec3 objectNormal = normalize(vec3(-mDx, -mDy, 1.0));
          #ifdef USE_TANGENT
            vec3 objectTangent = vec3(tangent.xyz);
          #endif`,
        )
        .replace(
          "#include <begin_vertex>",
          /* glsl */ `
          vec3 transformed = vec3(mP, dot(uTilt, mP) + mWave(mP, mRim));`,
        );
    };
    // The surface is a grid with interior rings so waves have vertices to move.
    this.surface = new Mesh(new RingGeometry(0.0001, 1, 64, 10), surfaceMat);
    this.surface.rotation.x = -Math.PI / 2;
    this.surface.renderOrder = 1;

    this.group.add(this.body, this.surface);
    this.apply();
  }

  /** Target fill (0…1 by volume). */
  setFill(fraction: number, animate = true) {
    const f = Math.min(1, Math.max(0, fraction));
    if (!animate || this.reducedMotion) {
      this.level = this.target = f;
      this.levelVel = 0;
      this.apply();
      return;
    }
    const delta = f - this.target;
    this.target = f;
    // Liquid moving in or out stirs the surface.
    if (Math.abs(delta) > 0.001) this.disturb(Math.min(1, Math.abs(delta) * 6), Math.sign(delta));
  }

  get fill() {
    return this.target;
  }

  /** Stir the liquid: `strength` 0…1, optional direction bias. */
  disturb(strength = 0.6, bias = 1) {
    if (this.reducedMotion) return;
    const a = Math.random() * Math.PI * 2;
    this.tiltVel.x += Math.cos(a) * 0.9 * strength * bias;
    this.tiltVel.y += Math.sin(a) * 0.9 * strength;
    this.excite = Math.min(1, this.excite + strength);
  }

  /** A sideways push in surface-local axes (e.g. from spinning the bottle). */
  push(x: number, y: number) {
    if (this.reducedMotion) return;
    this.tiltVel.x += x;
    this.tiltVel.y += y;
    this.excite = Math.min(1, this.excite + Math.hypot(x, y) * 0.3);
  }

  /** Advance the simulation. Returns true while anything is still moving. */
  update(dt: number): boolean {
    // Fill spring.
    const acc = FK * (this.target - this.level) - FC * this.levelVel;
    this.levelVel += acc * dt;
    this.level += this.levelVel * dt;
    if (Math.abs(this.target - this.level) < 1e-4 && Math.abs(this.levelVel) < 1e-4) {
      this.level = this.target;
      this.levelVel = 0;
    }
    // Slosh spring.
    this.tiltVel.x += (-K * this.tilt.x - C * this.tiltVel.x) * dt;
    this.tiltVel.y += (-K * this.tilt.y - C * this.tiltVel.y) * dt;
    this.tilt.x = Math.max(-MAX_TILT, Math.min(MAX_TILT, this.tilt.x + this.tiltVel.x * dt));
    this.tilt.y = Math.max(-MAX_TILT, Math.min(MAX_TILT, this.tilt.y + this.tiltVel.y * dt));
    this.excite *= Math.exp(-dt * 1.4);
    this.time += dt * (0.6 + this.excite * 1.6);

    const settling =
      this.level !== this.target ||
      this.tilt.lengthSq() + this.tiltVel.lengthSq() * 0.02 > 1e-7 ||
      this.excite > 0.01;
    if (!settling) {
      this.tilt.set(0, 0);
      this.tiltVel.set(0, 0);
      this.excite = 0;
    }
    this.apply();
    return settling;
  }

  debugState() {
    return { level: +this.level.toFixed(4), target: this.target, tilt: this.tilt.toArray().map((v) => +v.toFixed(4)), excite: +this.excite.toFixed(4) };
  }

  private apply() {
    const f = Math.max(0, this.level);
    const visible = f > 0.002;
    this.group.visible = visible;
    if (!visible) return;
    const h = heightForFraction(this.cavity, f);
    // Keep the tilted disc inside narrowing walls: use the smaller nearby radius.
    const r = radiusAt(this.cavity, h);
    const t = this.tilt.length();
    const rr = Math.max(0.0005, Math.min(r, radiusAt(this.cavity, h + t * r), radiusAt(this.cavity, h - t * r)));
    // Near the very top or bottom the surface must not tilt out of the cavity.
    const room = Math.min(h - this.cavity[0][1], this.cavity[this.cavity.length - 1][1] - h);
    const limit = Math.min(1, room / Math.max(1e-4, rr * MAX_TILT));
    const tx = this.tilt.x * limit;
    const ty = this.tilt.y * limit;

    this.surface.position.y = h;
    this.uniforms.uLevel.value = h;
    this.uniforms.uBase.value = this.cavity[0][1];
    this.uniforms.uRadius.value = rr * 0.995;
    this.uniforms.uTilt.value.set(tx, ty);
    this.uniforms.uTime.value = this.time;
    this.uniforms.uAmp.value = BASE_AMP * (1 + this.excite * 3.5) * Math.min(1, room * 40);
    // Surface (world): y = h + tx·x − ty·z (local y maps to −world z).
    // Keep fragments *below* it: normal (tx, −1, −ty), constant h, normalised.
    const n = new Vector3(tx, -1, -ty);
    const len = n.length();
    this.plane.normal.copy(n.divideScalar(len));
    this.plane.constant = h / len;
  }

  dispose() {
    this.body.geometry.dispose();
    this.body.material.dispose();
    this.surface.geometry.dispose();
    this.surface.material.dispose();
  }
}
