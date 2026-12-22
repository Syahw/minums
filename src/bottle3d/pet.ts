// The bottle's companion: wanders about, blinks, darts off when the water is
// stirred, loops when a drink is logged and dozes near the bottom when the day
// is behind pace. With too little water to swim in, it waits in a bubble.

import { FrontSide, Group, Mesh, MeshPhysicalMaterial, ShaderMaterial, SphereGeometry, Vector2, Vector3 } from "three";
import type { PetMood, PetState } from "../lib/pet";
import type { Vessel } from "./bubbles";
import { ENTER_GLSL, insideWater, SURFACE_GLSL, type Uniforms } from "./inside";
import { crown, petArt } from "./petArt";

/** Body length by stage, in cavity radii. */
const LENGTH = [0.82, 0.95, 1.08, 1.2];

const MOODS: Record<PetMood, { speed: number; beat: number; low: number; high: number; lids: number }> = {
  sleepy: { speed: 0.025, beat: 2.2, low: 0.08, high: 0.22, lids: 0.42 },
  calm: { speed: 0.07, beat: 4.5, low: 0.25, high: 0.75, lids: 1 },
  lively: { speed: 0.13, beat: 7.5, low: 0.15, high: 0.9, lids: 1 },
  happy: { speed: 0.17, beat: 9, low: 0.2, high: 0.95, lids: 1 },
};

const FLIP = 0.85;

export class Pet {
  readonly group = new Group();
  private readonly figure = new Group();
  private readonly eyes: Mesh;
  private readonly bubble: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly parts: Mesh[] = [];
  private readonly material: MeshPhysicalMaterial;
  /** Tail phase and swing. */
  private readonly swim = { value: new Vector2(0, 0.2) };
  private readonly size: number;
  private readonly pos = new Vector3();
  private readonly target = new Vector3();
  private readonly vel = new Vector3();
  private yaw = 0;
  private pitch = 0;
  private wait = 0;
  private hurry = 0;
  private flips = 0;
  private flip = 0;
  private blink = 2;
  private lids = 1;
  private time = 0;
  private asleep = false;
  private inBubble = false;
  private started = false;

  constructor(
    uniforms: Uniforms,
    private state: PetState,
    private readonly vessel: Vessel,
    maxRadius: number,
    private readonly azimuth: () => number,
  ) {
    this.size = LENGTH[Math.min(LENGTH.length - 1, state.stage)] * maxRadius;
    this.material = new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.25, side: FrontSide });
    // The tail swings most, the head hardly at all.
    insideWater(
      this.material,
      { ...uniforms, uSwim: this.swim },
      "float mTail = 0.42 - position.x; transformed.z += sin(uSwim.x + mTail * 5.0) * uSwim.y * mTail * mTail;",
      "pet",
    );
    const art = petArt(state.kind);
    const add = (geo: Mesh["geometry"]) => {
      const m = new Mesh(geo, this.material);
      m.renderOrder = 1.4;
      m.frustumCulled = false;
      this.parts.push(m);
      this.figure.add(m);
      return m;
    };
    add(art.body);
    this.eyes = add(art.eyes);
    this.eyes.userData.y = art.eyeY;
    if (state.stage >= 3) {
      const c = add(crown());
      c.position.set(...art.head);
      c.rotation.z = -0.12;
    }
    this.figure.scale.setScalar(this.size);

    this.bubble = new Mesh(
      new SphereGeometry(this.size * 0.64, 48, 32),
      new ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        premultipliedAlpha: true,
        vertexShader: /* glsl */ `${SURFACE_GLSL}${ENTER_GLSL}
          varying vec3 vN; varying vec3 vV;
          void main() {
            vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
            vN = normalMatrix * normal;
            vec4 mv = viewMatrix * vec4(p, 1.0);
            vV = -mv.xyz;
            gl_Position = projectionMatrix * mv;
            gl_Position.z = mFrontZ(p, mEnter(p), gl_Position.w);
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uGlint;
          varying vec3 vN; varying vec3 vV;
          void main() {
            vec3 n = normalize(vN);
            float edge = pow(1.0 - abs(dot(n, normalize(vV))), 2.4);
            float spot = smoothstep(0.93, 0.965, dot(n, normalize(vec3(-0.5, 0.62, 0.6))));
            float a = clamp(0.08 + edge * 0.75, 0.0, 0.85);
            gl_FragColor = vec4(mix(uGlint, vec3(1.0), 0.45) * a + spot * 0.85, max(a, spot * 0.85));
          }`,
      }),
    );
    this.bubble.renderOrder = 1.45;
    this.bubble.frustumCulled = false;
    this.group.add(this.figure, this.bubble);
    this.sync();
  }

  /** Whether this figure can show `s` (otherwise it has to be rebuilt). */
  fits(s: PetState) {
    return s.kind === this.state.kind && s.stage === this.state.stage;
  }

  setMood(s: PetState) {
    this.state = s;
  }

  /** Loop the loop. */
  cheer(times = 1) {
    this.flips = Math.min(3, this.flips + times);
    this.asleep = false;
  }

  /** The water was stirred: dash somewhere else. */
  startle() {
    this.hurry = 1;
    this.wait = 0;
  }

  /** Close its eyes and hold still (nothing more needs drawing). */
  doze(asleep: boolean) {
    this.asleep = asleep;
  }

  /** Whether it's in the middle of something that should be seen through. */
  get busy() {
    return this.flips > 0 || this.hurry > 0.05 || (this.asleep && this.lids > 0.1);
  }

  update(dt: number) {
    const m = MOODS[this.state.mood];
    this.time += dt;
    const { base, top } = this.vessel;
    const level = this.vessel.surface(0, 0);
    const half = this.size / 2;

    // Too shallow to swim: wait in a bubble above whatever water there is.
    const need = this.size * 0.85;
    this.inBubble = level - base < (this.inBubble ? need * 1.25 : need);

    if (this.inBubble) {
      const y = Math.min(top - this.size, Math.max(level + this.size * 0.75, base + (top - base) * 0.36));
      this.target.set(0, y + Math.sin(this.time * 1.3) * 0.008, 0);
      const k = 1 - Math.exp(-dt * 3);
      this.pos.lerp(this.target, this.started ? k : 1);
      this.vel.set(0, 0, 0);
    } else if (!this.asleep) {
      this.wander(dt, m, level, half);
    }
    this.started = true;

    // Turn the short way round toward where it's going; in a bubble, face half out.
    const az = this.azimuth();
    const heading = this.inBubble ? az - 0.75 + Math.sin(this.time * 0.5) * 0.25 : Math.atan2(-this.vel.z, this.vel.x);
    if (this.inBubble || Math.hypot(this.vel.x, this.vel.z) > 0.006) {
      const d = Math.atan2(Math.sin(heading - this.yaw), Math.cos(heading - this.yaw));
      this.yaw += d * (1 - Math.exp(-dt * (4 + this.hurry * 8)));
    }
    const climb = this.inBubble ? 0 : Math.atan2(this.vel.y, Math.hypot(this.vel.x, this.vel.z) + 0.03) * 0.6;
    this.pitch += (climb - this.pitch) * (1 - Math.exp(-dt * 4));

    if (this.flips > 0) {
      this.flip += dt / FLIP;
      if (this.flip >= 1) {
        this.flip = 0;
        this.flips--;
      }
    }

    // Blinks, heavy lids, sleep.
    this.blink -= dt;
    if (this.blink < -0.13) this.blink = 1.8 + Math.random() * 3.5;
    const open = this.asleep ? 0.08 : this.blink < 0 ? 0.08 : m.lids;
    this.lids += (open - this.lids) * (1 - Math.exp(-dt * 26));

    const beat = this.asleep ? 0 : m.beat * (1 + this.hurry * 1.8 + (this.flips > 0 ? 0.8 : 0));
    this.swim.value.x += beat * dt;
    this.swim.value.y = 0.2 + Math.min(0.2, beat * 0.012);
    this.hurry *= Math.exp(-dt * 1.7);
    this.sync();
  }

  dispose() {
    this.parts.forEach((p) => p.geometry.dispose());
    this.material.dispose();
    this.bubble.geometry.dispose();
    this.bubble.material.dispose();
  }

  private wander(dt: number, m: (typeof MOODS)[PetMood], level: number, half: number) {
    const { base, radius } = this.vessel;
    const lowest = base + half * 0.55;
    const highest = Math.max(lowest, level - half * 0.7);
    const room = (y: number) => Math.max(0, radius(y) - half * 1.02);
    if (!this.started) {
      this.pos.set(0, lowest + (highest - lowest) * 0.5, 0);
      this.target.copy(this.pos);
    }
    this.wait -= dt;
    const near = this.pos.distanceTo(this.target) < 0.02;
    if (this.wait <= 0 && (near || this.hurry > 0.9 || this.wait < -7)) {
      const az = this.azimuth();
      const y = lowest + (highest - lowest) * (m.low + (m.high - m.low) * Math.random());
      // Mostly across the view, so it's usually seen from the side.
      const x = this.pos.x * Math.cos(az) - this.pos.z * Math.sin(az);
      const across = (x > 0 ? -1 : 1) * room(y) * (0.6 + 0.4 * Math.random());
      const deep = (Math.random() - 0.5) * room(y) * 0.7;
      this.target.set(Math.cos(az) * across + Math.sin(az) * deep, y, -Math.sin(az) * across + Math.cos(az) * deep);
      this.wait = this.state.mood === "sleepy" ? 2.5 + Math.random() * 3 : Math.random() * 1.2;
      if (this.hurry > 0.9) this.hurry = 0.89;
    }
    const to = this.target.clone().sub(this.pos);
    const dist = to.length();
    const speed = Math.min(m.speed * (1 + this.hurry * 2.2), dist * 2);
    if (dist > 1e-5) to.multiplyScalar(speed / dist);
    this.vel.lerp(to, 1 - Math.exp(-dt * 3.5));
    this.pos.addScaledVector(this.vel, dt);
    // Never through the wall or the surface.
    this.pos.y = Math.min(highest, Math.max(lowest, this.pos.y));
    const r = Math.hypot(this.pos.x, this.pos.z);
    const max = room(this.pos.y);
    if (r > max && r > 0) {
      this.pos.x *= max / r;
      this.pos.z *= max / r;
    }
  }

  private sync() {
    const f = this.flip;
    // Ease in and out of the loop.
    const turn = f > 0 ? f * f * (3 - 2 * f) * Math.PI * 2 : 0;
    this.group.position.copy(this.pos);
    this.figure.position.y = this.inBubble ? -this.size * 0.03 : Math.sin(this.time * 1.7) * this.size * 0.03;
    this.figure.rotation.set(0, this.yaw, this.pitch + turn, "YZX");
    const y = this.eyes.userData.y as number;
    this.eyes.scale.y = this.lids;
    this.eyes.position.y = y * (1 - this.lids);
    this.bubble.visible = this.inBubble;
  }
}
