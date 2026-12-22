// What surrounds the bottle when it's in a mood: falling snow, and a halo
// behind it. The snow is animated in the vertex shader from one clock, so a
// frame costs next to nothing on the CPU.

import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Group, Mesh, PlaneGeometry, Points, ShaderMaterial, type PerspectiveCamera } from "three";
import type { BottleMood } from "../lib/mood";

const FLAKES = 90;

export class Atmosphere {
  readonly group = new Group();
  private readonly snow: Points<BufferGeometry, ShaderMaterial>;
  private readonly halo: Mesh<PlaneGeometry, ShaderMaterial>;
  private wantSnow = false;
  private wantHalo = 0;
  private readonly haloColor = new Color();

  constructor(private readonly still: boolean) {
    const pos = new Float32Array(FLAKES * 3);
    const info = new Float32Array(FLAKES * 3);
    for (let i = 0; i < FLAKES; i++) {
      // Round the bottle, never through it: angle, distance, starting height.
      const a = Math.random() * Math.PI * 2;
      const r = 0.24 + 0.5 * Math.sqrt(Math.random());
      pos.set([Math.cos(a) * r, Math.random(), Math.sin(a) * r], i * 3);
      // Size, speed, phase.
      info.set([0.006 + 0.011 * Math.random() ** 2, 0.045 + 0.05 * Math.random(), Math.random() * 6.28], i * 3);
    }
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(pos, 3));
    geo.setAttribute("aInfo", new BufferAttribute(info, 3));
    this.snow = new Points(
      geo,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        premultipliedAlpha: true,
        uniforms: { uTime: { value: 0 }, uPixels: { value: 1000 }, uFade: { value: 0 } },
        vertexShader: /* glsl */ `
          attribute vec3 aInfo;
          uniform float uTime; uniform float uPixels;
          varying float vA;
          void main() {
            float h = fract(position.y - uTime * aInfo.y);
            vec3 p = vec3(position.x + sin(uTime * 0.7 + aInfo.z) * 0.03, h * 1.3 - 0.02, position.z + cos(uTime * 0.6 + aInfo.z * 2.0) * 0.03);
            // Fades in at the top and settles at the bottom.
            vA = smoothstep(0.0, 0.05, h) * (1.0 - smoothstep(0.9, 1.0, h));
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = max(1.5, aInfo.x * uPixels * projectionMatrix[1][1] / -mv.z);
          }`,
        fragmentShader: /* glsl */ `
          uniform float uFade;
          varying float vA;
          void main() {
            float r = length(gl_PointCoord * 2.0 - 1.0);
            float a = (1.0 - smoothstep(0.25, 1.0, r)) * vA * uFade;
            // A cool edge keeps flakes visible on a pale page.
            vec3 c = mix(vec3(1.0), vec3(0.66, 0.80, 0.94), smoothstep(0.1, 0.8, r));
            gl_FragColor = vec4(c * a, a);
          }`,
      }),
    );
    this.snow.frustumCulled = false;
    this.snow.renderOrder = 6;
    this.snow.onBeforeRender = (renderer) => {
      this.snow.material.uniforms.uPixels.value = renderer.domElement.height;
      this.snow.material.uniformsNeedUpdate = true;
    };

    this.halo = new Mesh(
      new PlaneGeometry(1.7, 1.7),
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        premultipliedAlpha: true,
        uniforms: { uColor: { value: this.haloColor }, uFade: { value: 0 } },
        vertexShader: `varying vec2 vP; void main() { vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor; uniform float uFade; varying vec2 vP;
          void main() {
            float r = length(vP * vec2(1.35, 1.0));
            float a = exp(-r * r * 7.5) * (1.0 - smoothstep(0.75, 1.0, length(vP))) * uFade;
            gl_FragColor = vec4(uColor * a, a * 0.55);
          }`,
      }),
    );
    this.halo.renderOrder = -1;
    this.snow.visible = this.halo.visible = false;
    this.group.add(this.halo, this.snow);
  }

  set(mood: BottleMood) {
    this.wantSnow = mood.snow;
    this.wantHalo = mood.glow * 0.5;
    // The halo takes the evening's colour.
    this.haloColor.setRGB(0.3, 0.8, 1).lerp(new Color(1, 0.55, 0.32), mood.dusk * 0.8);
  }

  /** Snow falls by itself. */
  get alive() {
    return this.wantSnow && !this.still;
  }

  /** Advance; `awake` false lets the snow stop. Returns whether something is still fading. */
  update(dt: number, awake: boolean, camera: PerspectiveCamera): boolean {
    const s = this.snow.material.uniforms;
    const h = this.halo.material.uniforms;
    const snow = this.wantSnow && (awake || this.still) ? 1 : 0;
    const k = this.still ? 1 : Math.min(1, dt * 2.2);
    const near = (u: { value: number }, to: number) => {
      u.value += (to - u.value) * k;
      if (Math.abs(to - u.value) < 0.004) u.value = to;
      return u.value !== to;
    };
    const fading = near(s.uFade, snow);
    const glowing = near(h.uFade, this.wantHalo);
    if (!this.still) s.uTime.value += dt;
    this.snow.visible = s.uFade.value > 0;
    this.halo.visible = h.uFade.value > 0;
    if (this.halo.visible) {
      // Behind the bottle, facing the camera.
      const d = camera.position.clone().setY(0).normalize();
      this.halo.position.set(-d.x * 0.3, 0.5, -d.z * 0.3);
      this.halo.quaternion.copy(camera.quaternion);
    }
    return fading || glowing;
  }

  dispose() {
    for (const m of [this.snow, this.halo]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}
