// The companions, modelled facing +X at about one unit long. Everything that
// swims together is one geometry with vertex colours; the eyes are separate so
// they can blink.

import {
  BufferAttribute,
  type BufferGeometry,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  Euler,
  Matrix4,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { PetKind } from "../lib/types";

type V3 = [number, number, number];
type Paint = string | ((x: number, y: number, z: number) => Color);

export interface PetArt {
  body: BufferGeometry;
  eyes: BufferGeometry;
  /** Height the eyes close toward. */
  eyeY: number;
  /** Where a crown sits. */
  head: V3;
}

/** Place, tint and tidy one part so it can be merged. Colours see the placed position. */
function part(geo: BufferGeometry, paint: Paint, at: V3, scale: V3 = [1, 1, 1], turn: V3 = [0, 0, 0]): BufferGeometry {
  geo.applyMatrix4(new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(...scale)));
  geo.deleteAttribute("uv");
  const p = geo.attributes.position;
  const colors = new Float32Array(p.count * 3);
  const flat = typeof paint === "string" ? new Color(paint) : null;
  for (let i = 0; i < p.count; i++) (flat ?? (paint as Exclude<Paint, string>)(p.getX(i), p.getY(i), p.getZ(i))).toArray(colors, i * 3);
  geo.setAttribute("color", new BufferAttribute(colors, 3));
  return geo;
}

const ball = (w = 28, h = 20) => new SphereGeometry(1, w, h);

function merge(parts: BufferGeometry[]): BufferGeometry {
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return g;
}

function eyesAt(x: number, y: number, z: number, r: number, white: boolean) {
  return merge(
    [-1, 1].flatMap((s) => [
      ...(white ? [part(ball(), "#ffffff", [x - r * 0.18, y, s * (z - r * 0.15)], [r * 1.3, r * 1.35, r * 0.95])] : []),
      part(ball(), "#141a26", [x, y, s * z], [r, r * 1.08, r * 0.85]),
      part(ball(12, 8), "#ffffff", [x + r * 0.38, y + r * 0.42, s * (z + r * 0.62)], [r * 0.32, r * 0.32, r * 0.3]),
    ]),
  );
}

function fish(): PetArt {
  const orange = new Color("#ff7a2e");
  const gold = new Color("#ffb45c");
  const white = new Color("#fff6ea");
  const skin = (x: number, y: number) => {
    // Two soft white bands, and a lighter belly.
    const band = Math.max(1 - Math.abs(x - 0.13) / 0.05, 1 - Math.abs(x + 0.14) / 0.045);
    const c = orange.clone().lerp(gold, Math.min(1, Math.max(0, -y * 5 + 0.1)));
    return c.lerp(white, Math.min(1, Math.max(0, band * 2.4)));
  };
  const fin = "#ff9440";
  return {
    body: merge([
      part(ball(48, 32), skin, [0.08, 0, 0], [0.34, 0.25, 0.19]),
      part(ball(), fin, [-0.36, 0.1, 0], [0.15, 0.085, 0.025], [0, 0, -0.65]),
      part(ball(), fin, [-0.36, -0.1, 0], [0.15, 0.085, 0.025], [0, 0, 0.65]),
      part(ball(), fin, [0.0, 0.24, 0], [0.16, 0.085, 0.022], [0, 0, -0.25]),
      part(ball(), fin, [-0.02, -0.23, 0], [0.09, 0.06, 0.02], [0, 0, 0.4]),
      ...[-1, 1].map((s) => part(ball(), fin, [0.03, -0.08, s * 0.21], [0.1, 0.055, 0.02], [s * 0.7, s * 0.5, 0.35])),
      ...[-1, 1].map((s) => part(ball(16, 12), "#ff8f8f", [0.27, -0.07, s * 0.128], [0.04, 0.026, 0.02])),
      part(new TorusGeometry(0.036, 0.011, 8, 16, Math.PI), "#7a2f16", [0.41, -0.055, 0], [1, 1, 1], [0, Math.PI / 2, Math.PI]),
    ]),
    eyes: eyesAt(0.285, 0.055, 0.125, 0.05, true),
    eyeY: 0.055,
    head: [0.17, 0.235, 0],
  };
}

function axolotl(): PetArt {
  const pink = new Color("#ffb3c7");
  const pale = new Color("#ffe3ea");
  const skin = (_x: number, y: number) => pink.clone().lerp(pale, Math.min(1, Math.max(0, -y * 5)));
  const gill = "#f0587f";
  const gills = [-1, 1].flatMap((s) =>
    [0.95, 0.35, -0.25].map((a, i) =>
      part(new CapsuleGeometry(0.024, 0.15, 6, 12), gill, [0.13 - i * 0.02, 0.08 + a * 0.12, s * 0.25], [1, 1, 1], [s * (1.25 - a * 0.85), 0, 0.45]),
    ),
  );
  const legs = [-1, 1].flatMap((s) =>
    [0.02, -0.22].map((x) => part(new CapsuleGeometry(0.027, 0.07, 6, 12), "#ffa3ba", [x, -0.13, s * 0.12], [1, 1, 1], [s * -0.7, 0, 0.5])),
  );
  return {
    body: merge([
      part(ball(48, 32), skin, [0.25, 0.02, 0], [0.2, 0.17, 0.22]),
      part(ball(40, 24), skin, [-0.08, -0.02, 0], [0.29, 0.115, 0.125]),
      part(ball(36, 20), skin, [-0.36, 0, 0], [0.22, 0.085, 0.032]),
      part(ball(36, 20), "#ffc9d7", [-0.27, 0.06, 0], [0.26, 0.055, 0.014], [0, 0, -0.08]),
      ...gills,
      ...legs,
      ...[-1, 1].map((s) => part(ball(16, 12), "#ff7f9f", [0.385, -0.035, s * 0.13], [0.022, 0.024, 0.036])),
      part(new TorusGeometry(0.052, 0.01, 8, 20, Math.PI), "#8a2f4a", [0.445, 0.0, 0], [1, 1, 1], [0, Math.PI / 2, Math.PI]),
    ]),
    eyes: eyesAt(0.385, 0.05, 0.135, 0.032, false),
    eyeY: 0.05,
    head: [0.23, 0.17, 0],
  };
}

export const petArt = (kind: PetKind): PetArt => (kind === "fish" ? fish() : axolotl());

/** The crown a fully grown companion wears, at the origin. */
export function crown(): BufferGeometry {
  const gold = "#ffb521";
  const points = Array.from({ length: 5 }, (_, i) => {
    const a = (i / 5) * Math.PI * 2;
    return [
      part(new CylinderGeometry(0.004, 0.022, 0.07, 10), gold, [Math.cos(a) * 0.066, 0.055, Math.sin(a) * 0.066]),
      part(ball(12, 8), "#ffffff", [Math.cos(a) * 0.066, 0.094, Math.sin(a) * 0.066], [0.012, 0.012, 0.012]),
    ];
  }).flat();
  return merge([part(new CylinderGeometry(0.08, 0.074, 0.045, 28), gold, [0, 0.012, 0]), ...points]);
}
