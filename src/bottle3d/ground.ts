// What the bottle does to the table: a contact shadow and, when it is clear,
// the light its water focuses, which dances with the ripples. One quad and no
// shadow maps. Its axes follow the camera, like the studio's lights.

import { Mesh, PlaneGeometry, ShaderMaterial } from "three";
import type { WaterVolume } from "./water";

export class Ground {
  readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>;

  constructor() {
    const geo = new PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    this.mesh = new Mesh(
      geo,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        premultipliedAlpha: true,
        uniforms: {
          uSize: { value: 1 },
          uFoot: { value: 0.1 },
          uClear: { value: 0 },
          uLevel: { value: 0 },
          uScale: { value: 0 },
          uHeights: { value: null },
          uGlint: { value: null },
          uFade: { value: 1 },
        },
        vertexShader: /* glsl */ `
          uniform float uSize;
          varying vec2 vP;
          void main() { vP = position.xz * uSize; gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x * uSize, 0.0, position.z * uSize, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform float uFoot;
          uniform float uClear;
          uniform float uLevel;
          uniform float uScale;
          uniform float uFade;
          uniform vec3 uGlint;
          uniform sampler2D uHeights;
          varying vec2 vP;
          void main() {
            vec2 p = vP / uFoot;
            float r = length(p);
            // Tight and dark where the bottle touches, then a wide soft falloff
            // stretched away from the key light.
            vec2 q = p - vec2(0.55, 0.05);
            float contact = 1.0 - smoothstep(0.70, 1.30, r);
            float soft = exp(-dot(q * vec2(0.62, 0.85), q * vec2(0.62, 0.85)));
            float shadow = clamp(contact * 0.42 + soft * mix(0.34, 0.2, uClear), 0.0, 0.8);
            // The bottle as a lens: a bright pool beside it, rippling with the surface.
            vec2 l = (p - vec2(1.0, 0.3)) * vec2(0.66, 1.0);
            float pool = exp(-dot(l, l) * 1.5) * smoothstep(0.85, 1.35, r);
            vec4 h = texture2D(uHeights, clamp(l * 0.36, -0.68, 0.68) * 0.5 + 0.5) * uScale;
            float focus = clamp(1.0 - h.w * 0.045, 0.5, 2.6);
            float light = pool * focus * uClear * smoothstep(0.02, 0.3, uLevel) * 0.3;
            vec3 c = uGlint * light;
            float a = clamp(shadow * (1.0 - light), 0.0, 1.0);
            gl_FragColor = vec4(c, clamp(max(a, light), 0.0, 1.0)) * uFade;
          }`,
      }),
    );
    this.mesh.position.y = 0.0005;
    this.mesh.visible = false;
  }

  /** Stand a bottle of this radius on the ground, or none. */
  setBottle(radius: number, water: WaterVolume | null) {
    this.mesh.visible = radius > 0;
    if (!water) return;
    const u = this.mesh.material.uniforms;
    u.uSize.value = radius * 9;
    u.uFoot.value = radius;
    // The same uniform objects as the water's, so they are always in step.
    u.uHeights = water.uniforms.uHeights;
    u.uLevel = water.uniforms.uLevel;
    u.uScale = water.uniforms.uScale;
    u.uGlint = water.uniforms.uGlint;
    this.mesh.material.needsUpdate = true;
  }

  /** Fade out while the bottle is lifted off the table. */
  setFade(f: number) {
    this.mesh.material.uniforms.uFade.value = f;
  }

  setClear(clear: boolean) {
    this.mesh.material.uniforms.uClear.value = clear ? 1 : 0;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
