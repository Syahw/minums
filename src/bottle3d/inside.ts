// Drawing things that are in the water. The water is ray-traced and writes
// depth, so whatever floats in it is drawn afterwards, placed in the depth
// buffer where its view ray enters the bottle: the shell and anything outside
// it (an opaque finish, a charm) still hide it, the water in front doesn't.
// Under the surface it takes on the water's colour with distance instead.

import type { IUniform, Material } from "three";

export type Uniforms = Record<string, IUniform>;

/** The simulated surface and the cavity's shape, from the water's uniforms. */
export const SURFACE_GLSL = /* glsl */ `
uniform sampler2D uHeights;   // height, slope x, slope z, curvature (in radii)
uniform sampler2D uProfile;   // cavity radius and its slope, by height
uniform float uLevel;
uniform float uRadius;        // surface radius
uniform float uScale;         // limits waves where there is no room for them
uniform float uBase;
uniform float uTop;
vec2 mWall(float y) {
  return texture2D(uProfile, vec2(clamp((y - uBase) / (uTop - uBase), 0.0, 1.0), 0.5)).xy;
}
vec4 mSurf(vec2 xz) {
  vec2 q = xz / uRadius;
  q /= max(1.0, length(q));
  return texture2D(uHeights, q * 0.5 + 0.5) * uScale;
}
`;

/** Vertex helper: `mEnter(p)` is the distance from p back to where its view ray enters. */
export const ENTER_GLSL = /* glsl */ `
float mEnter(vec3 p) {
  vec3 d = normalize(cameraPosition - p);
  float a = max(dot(d.xz, d.xz), 1e-4);
  float b = dot(p.xz, d.xz);
  float t = 0.0;
  // The wall's radius depends on the height the ray meets it at: iterate.
  for (int i = 0; i < 4; i++) {
    float r = mWall(p.y + d.y * t).x * 1.035; // walls are thicker than this
    t = (-b + sqrt(max(0.0, b * b - a * (dot(p.xz, p.xz) - r * r)))) / a;
  }
  return t;
}
// Clip-space z for that point. Things further back end up slightly further,
// so solid objects still hide their own far side.
float mFrontZ(vec3 p, float t, float w) {
  vec4 f = projectionMatrix * viewMatrix * vec4(p + normalize(cameraPosition - p) * t * 0.99, 1.0);
  return f.z / f.w * w;
}
`;

/**
 * Fragment helper: depth for solid things. The entry point is found from the
 * view ray alone, so everything in one pixel shares it exactly and overlapping
 * parts sort by how far behind it they are.
 */
const DEPTH_GLSL = /* glsl */ `
uniform mat4 projectionMatrix;
float mDepth(vec3 p) {
  vec3 d = p - cameraPosition;
  float dist = length(d);
  d /= dist;
  float a = max(dot(d.xz, d.xz), 1e-4);
  float b = dot(cameraPosition.xz, d.xz);
  float c = dot(cameraPosition.xz, cameraPosition.xz);
  float s = -b / a; // where the ray passes the axis
  for (int i = 0; i < 5; i++) {
    float r = mWall(cameraPosition.y + d.y * s).x * 1.035;
    s = (-b - sqrt(max(0.0, b * b - a * (c - r * r)))) / a;
  }
  s += (dist - s) * 0.02;
  vec4 f = projectionMatrix * viewMatrix * vec4(cameraPosition + d * s, 1.0);
  return clamp(f.z / f.w * 0.5 + 0.5, 0.0, 1.0);
}
`;

/** Fragment helper: colour of something at p, seen through `dist` of water. */
export const FOG_GLSL = /* glsl */ `
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform float uMurk;
vec3 mUnder(vec3 c, vec3 p, float dist) {
  float under = smoothstep(-0.002, 0.002, uLevel + uRadius * mSurf(p.xz).x - p.y);
  float h = clamp((p.y - uBase) / max(0.001, uLevel - uBase), 0.0, 1.0);
  // Never lost entirely, even in coffee.
  float fog = min(0.6, 1.0 - exp(-dist * uMurk * 0.55)) * under;
  return mix(c, mix(uDeep, uShallow, h * h) * 1.25, fog);
}
`;

/** Make a built-in material live in the water. `bend` is GLSL run on `transformed`. */
export function insideWater(m: Material, uniforms: Uniforms, bend = "", key = "") {
  m.transparent = true; // drawn with the transparent things, after the water
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${SURFACE_GLSL}${ENTER_GLSL}\nuniform vec2 uSwim;\nvarying vec4 vInside;`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${bend}`)
      .replace(
        "#include <project_vertex>",
        /* glsl */ `#include <project_vertex>
        vec3 mP = (modelMatrix * vec4(transformed, 1.0)).xyz;
        float mT = mEnter(mP);
        vInside = vec4(mP, mT);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${SURFACE_GLSL}${FOG_GLSL}${DEPTH_GLSL}\nvarying vec4 vInside;`)
      .replace("#include <opaque_fragment>", "gl_FragDepth = mDepth(vInside.xyz);\noutgoingLight = mUnder(outgoingLight, vInside.xyz, vInside.w);\n#include <opaque_fragment>");
  };
  m.customProgramCacheKey = () => `inside-water-${key}`;
}
