// Air bubbles rising through the water and droplets thrown above it: one pool
// of point sprites, simulated on the CPU. Both stir the surface when they
// reach it.

import { BufferAttribute, BufferGeometry, Points, ShaderMaterial } from "three";
import { ENTER_GLSL, SURFACE_GLSL, type Uniforms } from "./inside";

const POOL = 120;
const GRAVITY = 1.9;

interface Bit {
  kind: 0 | 1 | 2; // unused, bubble, droplet
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  phase: number;
}

/** What the sprites need to know about the water they live in. */
export interface Vessel {
  /** Surface height at (x, z). */
  surface(x: number, z: number): number;
  /** Cavity radius at height y. */
  radius(y: number): number;
  base: number;
  top: number;
  /** Something broke the surface at (x, z). */
  hit(x: number, z: number, size: number, droplet: boolean): void;
}

export class Bubbles {
  readonly points: Points<BufferGeometry, ShaderMaterial>;
  private readonly bits: Bit[] = Array.from({ length: POOL }, () => ({ kind: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0, phase: 0 }));
  private readonly pos = new BufferAttribute(new Float32Array(POOL * 3), 3);
  private readonly info = new BufferAttribute(new Float32Array(POOL * 2), 2);
  alive = 0;

  /** `wall` holds the water's uniforms, for the cavity's shape. */
  constructor(wall: Uniforms) {
    const geo = new BufferGeometry();
    geo.setAttribute("position", this.pos);
    geo.setAttribute("aInfo", this.info);
    const mat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      premultipliedAlpha: true,
      uniforms: { ...wall, uPixels: { value: 1000 } },
      vertexShader: /* glsl */ `
        attribute vec2 aInfo;
        uniform float uPixels;
        ${SURFACE_GLSL}${ENTER_GLSL}
        varying float vKind;
        void main() {
          vKind = aInfo.y;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_Position.z = mFrontZ(position, mEnter(position), gl_Position.w);
          gl_PointSize = aInfo.y < 0.5 ? 0.0 : max(2.0, aInfo.x * uPixels * projectionMatrix[1][1] / -mv.z);
        }`,
      fragmentShader: /* glsl */ `
        varying float vKind;
        void main() {
          if (vKind < 0.5) discard;
          vec2 p = gl_PointCoord * 2.0 - 1.0;
          float r = length(p);
          float cover = 1.0 - smoothstep(0.86, 1.0, r);
          if (cover <= 0.0) discard;
          // A bright rim, a window highlight up-left and its echo below right.
          float rim = smoothstep(0.45, 0.95, r);
          float spot = 1.0 - smoothstep(0.10, 0.26, length(p - vec2(-0.36, -0.40)));
          float echo = (1.0 - smoothstep(0.1, 0.4, length(p - vec2(0.34, 0.38)))) * 0.35;
          float a = (rim * 0.5 + 0.06 + (vKind > 1.5 ? 0.25 : 0.0) + echo * 0.5) * cover;
          vec3 c = mix(vec3(0.45, 0.80, 0.98), vec3(0.88, 0.97, 1.0), rim) * a + vec3(1.0) * spot * 0.9 * cover;
          gl_FragColor = vec4(c, clamp(a + spot * cover, 0.0, 1.0));
          #include <colorspace_fragment>
        }`,
    });
    this.points = new Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.points.renderOrder = 1.5;
    // Point sizes are in framebuffer pixels.
    this.points.onBeforeRender = (renderer) => {
      mat.uniforms.uPixels.value = renderer.domElement.height;
      mat.uniformsNeedUpdate = true;
    };
  }

  /** Release `n` bubbles from low in the bottle, or `fizz`: finer, and from anywhere. */
  bubble(n: number, v: Vessel, fizz = false) {
    for (let i = 0; i < n; i++) {
      const b = this.free();
      if (!b) return;
      const depth = v.surface(0, 0) - v.base;
      const y = v.base + depth * (0.03 + Math.random() * (fizz ? 0.85 : 0.5));
      const a = Math.random() * Math.PI * 2;
      // Fizz forms on the walls as much as in the middle.
      const r = v.radius(y) * (fizz ? 0.93 : 0.72) * Math.sqrt(Math.random());
      const size = fizz ? 0.0018 + 0.0032 * Math.random() ** 2 : 0.0025 + 0.0065 * Math.random() ** 2;
      // Terminal speed grows with the square root of size.
      Object.assign(b, { kind: 1, x: Math.cos(a) * r, y, z: Math.sin(a) * r, vx: 0, vy: 0, vz: 0, size, phase: Math.random() * 6.28 });
    }
  }

  /** Throw `n` droplets off the surface around (x, z). */
  splash(n: number, x: number, z: number, speed: number, v: Vessel) {
    for (let i = 0; i < n; i++) {
      const b = this.free();
      if (!b) return;
      const a = Math.random() * Math.PI * 2;
      const out = speed * (0.1 + 0.25 * Math.random());
      Object.assign(b, {
        kind: 2,
        x,
        y: v.surface(x, z) + 0.004,
        z,
        vx: Math.cos(a) * out,
        vy: speed * (0.55 + 0.45 * Math.random()),
        vz: Math.sin(a) * out,
        size: 0.004 + 0.006 * Math.random(),
        phase: 0,
      });
    }
  }

  update(dt: number, v: Vessel) {
    this.alive = 0;
    this.bits.forEach((b, i) => {
      if (b.kind === 1) {
        b.vy += (0.16 + Math.sqrt(b.size) * 2.6 - b.vy) * Math.min(1, dt * 7);
        b.phase += dt * 13;
        b.x += Math.cos(b.phase) * 0.016 * dt;
        b.z += Math.sin(b.phase * 0.83) * 0.016 * dt;
        b.y += b.vy * dt;
      } else if (b.kind === 2) {
        b.vy -= GRAVITY * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.z += b.vz * dt;
        if (b.y > v.top) b.vy = -Math.abs(b.vy) * 0.2;
      }
      if (b.kind) {
        // Stay inside the walls.
        const max = Math.max(0, v.radius(b.y) - b.size);
        const r = Math.hypot(b.x, b.z);
        if (r > max) {
          b.x *= max / r;
          b.z *= max / r;
          b.vx *= -0.3;
          b.vz *= -0.3;
        }
        const s = v.surface(b.x, b.z);
        if (b.kind === 1 ? b.y > s - b.size * 0.5 : b.vy < 0 && b.y < s) {
          v.hit(b.x, b.z, b.size, b.kind === 2);
          b.kind = 0;
        } else this.alive++;
      }
      this.pos.setXYZ(i, b.x, b.y, b.z);
      this.info.setXY(i, b.size, b.kind);
    });
    this.pos.needsUpdate = this.info.needsUpdate = true;
    this.points.visible = this.alive > 0;
  }

  dispose() {
    this.points.geometry.dispose();
    this.points.material.dispose();
  }

  /** An unused sprite, counted as alive from now on. */
  private free() {
    const b = this.bits.find((b) => b.kind === 0);
    if (b) this.alive++;
    return b;
  }
}
