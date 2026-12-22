// Ice cubes: dropped in, they splash, bob, ride the waves, slide off slopes
// and knock into each other and the walls.

import { Group, Mesh, Quaternion, ShaderMaterial, Vector3 } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Vessel } from "./bubbles";
import { ENTER_GLSL, FOG_GLSL, SURFACE_GLSL, type Uniforms } from "./inside";
import { STUDIO_GLSL } from "./studioLight";

const CUBES = 3;
const GRAVITY = 1.9;
/** Buoyancy spring and its damping: a cube bobs at about 1.6 Hz. */
const BUOY = 100;
const DRAG = 5;

interface Cube {
  mesh: Mesh;
  pos: Vector3;
  vel: Vector3;
  yaw: number;
  spin: number;
  /** How it sits in the water, fixed per cube. */
  rest: Quaternion;
  floating: boolean;
}

const UP = new Vector3(0, 1, 0);

export class IceCubes {
  readonly group = new Group();
  private readonly cubes: Cube[];
  private readonly geometry: RoundedBoxGeometry;
  private readonly material: ShaderMaterial;
  private on = false;

  constructor(
    uniforms: Uniforms,
    private readonly size: number,
    private readonly vessel: Vessel,
    /** Surface slope (x, z) at a point. */
    private readonly slope: (x: number, z: number) => [number, number],
    /** Two cubes knocked together at this speed. */
    private readonly onKnock?: (speed: number) => void,
  ) {
    this.geometry = new RoundedBoxGeometry(size, size * 0.86, size, 5, size * 0.17);
    this.material = new ShaderMaterial({
      uniforms: { ...uniforms, uHalf: { value: size / 2 } },
      transparent: true,
      depthWrite: false,
      premultipliedAlpha: true,
      vertexShader: /* glsl */ `${SURFACE_GLSL}${ENTER_GLSL}
        varying vec3 vP; varying vec3 vN; varying vec3 vL; varying float vT;
        void main() {
          vL = position;
          vN = mat3(modelMatrix) * normal;
          vP = (modelMatrix * vec4(position, 1.0)).xyz;
          vT = mEnter(vP);
          gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
          gl_Position.z = mFrontZ(vP, vT, gl_Position.w);
        }`,
      fragmentShader: /* glsl */ `${SURFACE_GLSL}${FOG_GLSL}${STUDIO_GLSL}
        uniform float uAzimuth; uniform float uHalf;
        varying vec3 vP; varying vec3 vN; varying vec3 vL; varying float vT;
        vec3 env(vec3 d) {
          float c = cos(uAzimuth), s = sin(uAzimuth);
          return mStudio(vec3(d.x * c - d.z * s, d.y, d.x * s + d.z * c));
        }
        void main() {
          vec3 n = normalize(vN);
          vec3 v = normalize(vP - cameraPosition);
          float ndv = clamp(-dot(v, n), 0.0, 1.0);
          float under = smoothstep(-0.003, 0.003, uLevel + uRadius * mSurf(vP.xz).x - vP.y);
          // Ice in water barely reflects; above it, it shines.
          float fr = (0.04 + 0.96 * pow(1.0 - ndv, 4.0)) * mix(1.0, 0.25, under);
          // A cloudy heart with a few trapped cracks, and clear, bright edges.
          vec3 l = vL / uHalf;
          float heart = 1.0 - smoothstep(0.2, 1.25, length(l + v * 0.5));
          float crack = smoothstep(0.93, 1.0, sin(l.x * 7.0 + l.y * 4.0 + sin(l.z * 5.0) * 1.7));
          float edge = pow(1.0 - ndv, 2.2);
          vec3 c = vec3(0.80, 0.92, 1.0) * (0.2 + 0.6 * heart + 0.12 * crack + 0.7 * edge) + env(refract(v, n, 0.76)) * 0.28;
          float a = clamp(0.34 + 0.42 * heart + 0.08 * crack + 0.5 * edge, 0.0, 0.9) * mix(1.0, 0.72, under);
          c = mUnder(c, vP, vT * 0.6);
          vec3 r = env(reflect(v, n)) * fr;
          gl_FragColor = vec4(c + r / max(a, 0.2), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a, a);
        }`,
    });
    this.cubes = Array.from({ length: CUBES }, (_, i) => {
      const mesh = new Mesh(this.geometry, this.material);
      mesh.renderOrder = 1.6;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      const lean = new Vector3(Math.cos(i * 2.4), 0, Math.sin(i * 2.4));
      return {
        mesh,
        pos: new Vector3(),
        vel: new Vector3(),
        yaw: i * 1.3,
        spin: 0,
        rest: new Quaternion().setFromAxisAngle(lean, 0.22 + i * 0.13),
        floating: false,
      };
    });
    this.group.visible = false;
  }

  /** Drop ice in, or take it out. */
  set(on: boolean, animate: boolean) {
    if (on === this.on) return;
    this.on = this.group.visible = on;
    if (!on) return;
    const { surface, radius, top } = this.vessel;
    this.cubes.forEach((c, i) => {
      const a = i * 2.1 + 0.4;
      const y0 = surface(0, 0);
      const r = Math.max(0, radius(y0) - this.size * 0.7) * 0.7;
      c.pos.set(Math.cos(a) * r, y0, Math.sin(a) * r);
      c.vel.set(0, 0, 0);
      c.floating = !animate;
      // One after another, from the top of the bottle.
      if (animate) c.pos.y = top + this.size * (0.5 + i * 1.6);
    });
    this.place();
  }

  /** Returns whether any cube is still moving. */
  update(dt: number): boolean {
    if (!this.on) return false;
    // Small steps keep the buoyancy spring stable on slow frames.
    const n = Math.max(1, Math.ceil(dt / 0.012));
    for (let i = 0; i < n; i++) this.step(dt / n);
    this.place();
    return this.cubes.some((c) => !c.floating || c.vel.lengthSq() > 2e-6 || Math.abs(c.spin) > 0.01);
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }

  private step(dt: number) {
    const v = this.vessel;
    const reach = this.size * 0.62;
    for (const c of this.cubes) {
      const s = v.surface(c.pos.x, c.pos.z);
      if (!c.floating) {
        c.vel.y -= GRAVITY * dt;
        if (c.pos.y < s + this.size * 0.4) {
          c.floating = true;
          v.hit(c.pos.x, c.pos.z, 0.02, true);
          c.spin = (Math.random() - 0.5) * 5;
        }
      } else {
        // Nine tenths of ice is under water; let a little more show.
        c.vel.y += ((s - this.size * 0.2 - c.pos.y) * BUOY - c.vel.y * DRAG) * dt;
        const [sx, sz] = this.slope(c.pos.x, c.pos.z);
        const drag = Math.exp(-dt * 1.6);
        c.vel.x = (c.vel.x - sx * 1.1 * dt) * drag;
        c.vel.z = (c.vel.z - sz * 1.1 * dt) * drag;
        c.spin *= Math.exp(-dt * 1.2);
      }
      c.pos.addScaledVector(c.vel, dt);
      c.yaw += c.spin * dt;
      // Resting on the bottom when there's hardly any water.
      const floor = v.base + this.size * 0.45;
      if (c.pos.y < floor) {
        c.pos.y = floor;
        c.vel.y = Math.max(0, c.vel.y);
      }
      const max = Math.max(0, v.radius(Math.min(c.pos.y, v.top)) - reach);
      const r = Math.hypot(c.pos.x, c.pos.z);
      if (r > max && r > 0) {
        const nx = c.pos.x / r;
        const nz = c.pos.z / r;
        c.pos.x = nx * max;
        c.pos.z = nz * max;
        const out = c.vel.x * nx + c.vel.z * nz;
        if (out > 0) {
          c.vel.x -= nx * out * 1.5;
          c.vel.z -= nz * out * 1.5;
          c.spin += (c.vel.x * nz - c.vel.z * nx) * 12;
        }
      }
    }
    // Knock into each other.
    for (let i = 0; i < CUBES; i++) {
      for (let j = i + 1; j < CUBES; j++) {
        const a = this.cubes[i];
        const b = this.cubes[j];
        if (Math.abs(a.pos.y - b.pos.y) > this.size) continue;
        const dx = b.pos.x - a.pos.x;
        const dz = b.pos.z - a.pos.z;
        const d = Math.hypot(dx, dz) || 1e-5;
        const gap = reach * 2 - d;
        if (gap <= 0) continue;
        const nx = dx / d;
        const nz = dz / d;
        // Ease apart rather than jump: in a narrow neck they simply crowd.
        const push = gap * Math.min(0.5, dt * 6);
        a.pos.x -= nx * push;
        a.pos.z -= nz * push;
        b.pos.x += nx * push;
        b.pos.z += nz * push;
        const closing = (a.vel.x - b.vel.x) * nx + (a.vel.z - b.vel.z) * nz;
        if (closing > 0) {
          if (closing > 0.03) this.onKnock?.(closing);
          a.vel.x -= nx * closing * 0.7;
          a.vel.z -= nz * closing * 0.7;
          b.vel.x += nx * closing * 0.7;
          b.vel.z += nz * closing * 0.7;
        }
      }
    }
  }

  private place() {
    const n = new Vector3();
    const q = new Quaternion();
    for (const c of this.cubes) {
      const [sx, sz] = c.floating ? this.slope(c.pos.x, c.pos.z) : [0, 0];
      n.set(-sx * 0.8, 1, -sz * 0.8).normalize();
      c.mesh.position.copy(c.pos);
      c.mesh.quaternion.setFromUnitVectors(UP, n).multiply(q.setFromAxisAngle(UP, c.yaw)).multiply(c.rest);
      // Still above the bottle's opening: not in it yet.
      c.mesh.visible = c.pos.y < this.vessel.top;
    }
  }
}
