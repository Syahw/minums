// The goal celebration: water spilling over the top, and confetti. Both are
// instanced meshes simulated on the CPU for a few seconds, then gone.

import { Color, DynamicDrawUsage, Group, InstancedMesh, MeshBasicMaterial, Object3D, ShaderMaterial, PlaneGeometry, SphereGeometry, DoubleSide } from "three";

const PAPER = 90;
const DROPS = 110;
const COLORS = ["#55DDF2", "#FF8FA3", "#FFC94D", "#B59CF0", "#7BE0B0", "#FFFFFF", "#FF7A59"];
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

interface Piece {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Seconds until it starts, then its age. */
  wait: number;
  age: number;
  size: number;
  /** Tumbling: angles and speeds. */
  a: number;
  b: number;
  va: number;
  vb: number;
  /** Seconds on the ground. */
  down: number;
  on: boolean;
}

const piece = (): Piece => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, wait: 0, age: 0, size: 0, a: 0, b: 0, va: 0, vb: 0, down: 0, on: false });

export class Party {
  readonly group = new Group();
  private readonly paper: InstancedMesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly drops: InstancedMesh<SphereGeometry, ShaderMaterial>;
  private readonly papers = Array.from({ length: PAPER }, piece);
  private readonly beads = Array.from({ length: DROPS }, piece);
  private radius: (y: number) => number = () => 0;
  private busy = false;

  constructor() {
    this.paper = new InstancedMesh(new PlaneGeometry(1, 0.62), new MeshBasicMaterial({ side: DoubleSide, toneMapped: false }), PAPER);
    for (let i = 0; i < PAPER; i++) this.paper.setColorAt(i, new Color(COLORS[i % COLORS.length]));
    this.drops = new InstancedMesh(
      new SphereGeometry(1, 14, 10),
      // Clear drops: see-through in the middle, bright at the rim, with a glint.
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        premultipliedAlpha: true,
        uniforms: { uColor: { value: new Color() } },
        vertexShader: /* glsl */ `
          varying vec3 vN; varying vec3 vV;
          void main() {
            vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
            vN = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * normal);
            vV = normalize(-p.xyz);
            gl_Position = projectionMatrix * p;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor; varying vec3 vN; varying vec3 vV;
          void main() {
            vec3 n = normalize(vN);
            float rim = pow(1.0 - max(dot(n, normalize(vV)), 0.0), 2.2);
            float glint = smoothstep(0.93, 0.98, dot(n, normalize(vec3(-0.45, 0.6, 0.66))));
            // Light gathers at the bottom, opposite where it came in.
            float pool = smoothstep(0.2, 1.0, dot(n, normalize(vec3(0.4, -0.7, 0.4)))) * 0.5;
            float a = clamp(0.2 + rim * 0.65 + pool * 0.5, 0.0, 1.0);
            gl_FragColor = vec4(uColor * a * (0.75 + rim * 0.5 + pool) + glint, max(a, glint));
          }`,
      }),
      DROPS,
    );
    for (const m of [this.paper, this.drops]) {
      m.instanceMatrix.setUsage(DynamicDrawUsage);
      m.frustumCulled = false;
      m.renderOrder = 5;
      this.group.add(m);
    }
    this.group.visible = false;
  }

  /**
   * Go: water spills from `lip` (the height where the bottle's opening is) in
   * the drink's colour, and confetti (if wanted) shoots up from the top.
   * `radius` is the bottle's outline, which the water runs down.
   */
  burst(lip: number, radius: (y: number) => number, drink: Color, confetti: boolean) {
    this.radius = radius;
    this.drops.material.uniforms.uColor.value.copy(drink);
    const r = Math.max(0.03, radius(lip));
    for (const p of this.beads) {
      const a = Math.random() * Math.PI * 2;
      const out = 0.04 + 0.46 * Math.random() ** 1.6;
      Object.assign(p, {
        ...piece(),
        on: true,
        wait: 0.4 + Math.random() * 0.75,
        x: Math.cos(a) * r,
        y: lip,
        z: Math.sin(a) * r,
        vx: Math.cos(a) * out,
        vy: rnd(0.2, 1.05),
        vz: Math.sin(a) * out,
        size: 0.003 + 0.0085 * Math.random() ** 1.7,
      });
    }
    for (const p of this.papers) {
      const a = Math.random() * Math.PI * 2;
      const out = rnd(0.15, 1.15);
      Object.assign(p, {
        ...piece(),
        on: confetti,
        wait: 0.5 + Math.random() * 0.14,
        x: Math.cos(a) * 0.05,
        y: 1.02,
        z: Math.sin(a) * 0.05,
        vx: Math.cos(a) * out,
        vy: rnd(0.7, 2.1),
        vz: Math.sin(a) * out,
        size: rnd(0.02, 0.036),
        a: rnd(0, 6),
        b: rnd(0, 6),
        va: rnd(-9, 9),
        vb: rnd(-7, 7),
      });
    }
    this.busy = this.group.visible = true;
  }

  /** Returns whether anything is still in the air or fading. */
  update(dt: number): boolean {
    if (!this.busy) return false;
    const o = new Object3D();
    let alive = false;
    this.beads.forEach((p, i) => {
      if (this.advance(p, dt, 3.4, 0.25, 0.12)) alive = true;
      // Slide down the outside of the bottle rather than through it.
      const r = Math.hypot(p.x, p.z);
      const wall = this.radius(p.y) + p.size * 0.6;
      if (p.on && !p.down && r < wall && r > 1e-5) {
        p.x *= wall / r;
        p.z *= wall / r;
      }
      o.position.set(p.x, p.y, p.z);
      o.rotation.set(0, 0, 0);
      const stretch = p.down ? 0.35 : 1 + Math.min(1.3, Math.abs(p.vy) * 0.6);
      const s = p.on && p.wait <= 0 ? p.size * (1 - Math.min(1, p.down / 0.5)) : 0;
      o.scale.set(s, s * stretch, s);
      o.updateMatrix();
      this.drops.setMatrixAt(i, o.matrix);
    });
    this.papers.forEach((p, i) => {
      if (this.advance(p, dt, 1.5, 2.1, 1.6)) alive = true;
      if (!p.down) {
        // Paper flutters: it slips sideways as it turns.
        p.a += p.va * dt;
        p.b += p.vb * dt;
        if (p.vy < 0 && p.wait <= 0) {
          p.x += Math.cos(p.a) * 0.16 * dt;
          p.z += Math.sin(p.b) * 0.16 * dt;
        }
        o.rotation.set(p.a, p.b, p.a * 0.5);
      } else o.rotation.set(-Math.PI / 2, 0, p.b);
      o.position.set(p.x, p.y + 0.002, p.z);
      const s = p.on && p.wait <= 0 ? p.size * Math.min(1, p.age * 12) * (1 - Math.min(1, Math.max(0, p.down - 0.9) / 0.7)) : 0;
      o.scale.setScalar(s);
      o.updateMatrix();
      this.paper.setMatrixAt(i, o.matrix);
    });
    this.paper.instanceMatrix.needsUpdate = this.drops.instanceMatrix.needsUpdate = true;
    this.busy = this.group.visible = alive;
    return alive;
  }

  /** Move one piece; false once it's done. */
  private advance(p: Piece, dt: number, gravity: number, drag: number, linger: number): boolean {
    if (!p.on) return false;
    if (p.wait > 0) {
      p.wait -= dt;
      return true;
    }
    p.age += dt;
    if (p.y <= 0 && p.vy <= 0) {
      p.y = 0;
      p.down += dt;
      if (p.down > linger + 0.5) p.on = false;
      return p.on;
    }
    const k = Math.exp(-dt * drag);
    p.vx *= k;
    p.vz *= k;
    p.vy = (p.vy - gravity * dt) * k;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    return true;
  }

  dispose() {
    for (const m of [this.paper, this.drops]) {
      m.geometry.dispose();
      m.material.dispose();
      m.dispose();
    }
  }
}
