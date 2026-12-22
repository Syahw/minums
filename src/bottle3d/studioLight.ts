// The photo studio around the bottle: softboxes, a glowing backdrop and a dark
// floor, written once as a GLSL function of direction. It is baked into the
// environment map that lights every PBR material, and the water shader calls
// it directly so its refractions stay crisp.
//
// Directions are in *studio space*: +z toward the camera, +x to its right.
// The studio follows the camera round the bottle, so dragging looks like
// turning the bottle under fixed lights, as on a photographer's turntable.

import { BackSide, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, type Texture, type WebGLRenderer } from "three";

export const STUDIO_GLSL = /* glsl */ `
float mBox(float v, float centre, float halfSize, float soft) {
  return 1.0 - smoothstep(halfSize - soft, halfSize + soft, abs(v - centre));
}
vec3 mStudio(vec3 d) {
  float az = atan(d.x, d.z);
  float el = asin(clamp(d.y, -1.0, 1.0));
  // Room: dark floor, dim walls, a little brighter overhead.
  vec3 c = mix(vec3(0.07, 0.08, 0.10), vec3(0.26, 0.29, 0.34), smoothstep(-0.5, 0.9, d.y));
  // Backdrop glow behind the bottle.
  float back = smoothstep(0.15, 1.0, -d.z);
  c += vec3(0.34, 0.50, 0.64) * back * (0.2 + 0.8 * smoothstep(-0.75, 0.35, d.y));
  // Key: a tall softbox to the left, brighter in its middle.
  c += vec3(1.0, 0.985, 0.96) * 5.5 * mBox(az, -1.25, 0.15, 0.03) * mBox(el, 0.05, 0.88, 0.16);
  // Fill: a slim strip to the right.
  c += vec3(0.86, 0.94, 1.0) * 3.0 * mBox(az, 1.5, 0.06, 0.025) * mBox(el, 0.05, 0.9, 0.16);
  // Two rim panels behind, which draw the silhouette.
  c += vec3(0.75, 0.90, 1.0) * 1.3 * mBox(abs(az), 2.35, 0.14, 0.08) * mBox(el, 0.1, 0.8, 0.15);
  // Overhead bank.
  c += vec3(1.0) * 2.4 * smoothstep(0.62, 0.95, d.y);
  return c;
}
`;

/** Bake the studio into a prefiltered environment map. */
export function studioEnvironment(renderer: WebGLRenderer): Texture {
  const scene = new Scene();
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    toneMapped: false,
    vertexShader: "varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `${STUDIO_GLSL}\nvarying vec3 vDir; void main() { gl_FragColor = vec4(mStudio(normalize(vDir)), 1.0); }`,
  });
  const dome = new Mesh(new SphereGeometry(10, 48, 32), material);
  scene.add(dome);
  const pmrem = new PMREMGenerator(renderer);
  const texture = pmrem.fromScene(scene, 0).texture;
  pmrem.dispose();
  dome.geometry.dispose();
  material.dispose();
  return texture;
}
