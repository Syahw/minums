// Sky Friends charms earned through challenges: Little Sun and Starry, and
// Rainbow, the reward for completing the collection.

import { Group, Mesh, SphereGeometry, TorusGeometry } from "three";
import { enamel, face, hardware, topLoop, type CharmArt } from "./kit";
import { puffy, starShape } from "./moonlight";

/** Little Sun: a round, smiling sun with soft rounded rays. */
export function littleSun(): CharmArt {
  const root = new Group();
  const hw = hardware();
  root.add(hw.group);
  const top = hw.bottom - 0.1;
  const rayLen = 0.42;
  const R = 1.0;
  const cy = top - rayLen - R + 0.06;

  const gold = enamel("#FFC94D", { roughness: 0.26, emissive: "#ff9f1a", emissiveIntensity: 0.18 });
  const ray = enamel("#FFB020", { roughness: 0.3, emissive: "#ff8a00", emissiveIntensity: 0.12 });
  const disc = new Mesh(new SphereGeometry(R, 44, 32), gold);
  disc.scale.set(1, 1, 0.62);
  disc.position.y = cy;
  root.add(disc);
  // Rounded rays: little teardrops round the rim (pebbles), the top one left out for the loop.
  for (let i = 1; i < 12; i++) {
    const a = Math.PI / 2 + (i * Math.PI * 2) / 12;
    const r = new Mesh(new SphereGeometry(0.2, 18, 12), ray);
    r.scale.set(0.8, 1.6, 0.6);
    r.position.set(Math.cos(a) * (R + 0.2), cy + Math.sin(a) * (R + 0.2), 0);
    r.rotation.z = a - Math.PI / 2;
    root.add(r);
  }
  root.add(topLoop(gold, top - 0.02));
  disc.updateMatrixWorld(true);
  root.add(face(disc, { y: cy + 0.05, spread: 0.72, eye: 0.14, blush: "#ff8a7a", smile: 0.17 }));
  return { root, length: -(cy - R - rayLen), bodyRadius: 1.35 };
}

/** Starry: a plump five-pointed star with a sparkle. */
export function starry(): CharmArt {
  const root = new Group();
  const hw = hardware();
  root.add(hw.group);
  const top = hw.bottom - 0.08;
  const outer = 1.45;
  const cy = top - outer + 0.08;
  const mat = enamel("#FFD84D", { roughness: 0.2, emissive: "#ffb800", emissiveIntensity: 0.16 });
  // Rounded points: a star outline with a generous bevel reads as a soft, puffy star.
  const body = new Mesh(puffy(starShape(outer - 0.25, 0.68), 0.36, 0.24), mat);
  body.position.y = cy;
  root.add(body);
  // A small sparkle off one shoulder.
  const sparkle = new Mesh(puffy(starShape(0.32, 0.12), 0.05, 0.04), enamel("#ffffff", { roughness: 0.15, emissive: "#fff4c2", emissiveIntensity: 0.4 }));
  sparkle.position.set(0.95, cy + 0.85, 0.3);
  root.add(sparkle);
  root.add(topLoop(mat, top - 0.02));
  body.updateMatrixWorld(true);
  root.add(face(body, { y: cy - 0.08, spread: 0.6, eye: 0.13, blush: "#ff9f6b", smile: 0.14 }));
  return { root, length: -(cy - outer), bodyRadius: 1.4 };
}

/** Rainbow: five puffy arcs resting on two little clouds. */
export function rainbow(): CharmArt {
  const root = new Group();
  const hw = hardware();
  root.add(hw.group);
  const top = hw.bottom - 0.06;
  const colours = ["#FF6B6B", "#FFB347", "#FFE066", "#7BD36B", "#6FB7FF"];
  const outer = 1.7;
  const band = 0.24;
  const base = top - outer - 0.08;
  colours.forEach((c, i) => {
    const r = outer - band * (i + 0.5);
    const arc = new Mesh(new TorusGeometry(r, band * 0.55, 16, 48, Math.PI), enamel(c, { roughness: 0.28 }));
    arc.scale.set(1, 1, 0.75);
    arc.position.y = base;
    root.add(arc);
  });
  // Clouds at the feet (merged puffs), each with a sleepy face.
  const cloud = enamel("#ffffff", { roughness: 0.5, clearcoat: 0.3 });
  for (const side of [-1, 1]) {
    const g = new Group();
    const puffs: [number, number, number][] = [
      [0, 0, 0.42],
      [-0.36, -0.08, 0.3],
      [0.36, -0.08, 0.32],
    ];
    for (const [x, y, r] of puffs) {
      const m = new Mesh(new SphereGeometry(r, 26, 18), cloud);
      m.scale.set(1, 0.9, 0.7);
      m.position.set(x, y, 0.08);
      g.add(m);
    }
    g.position.set(side * (outer - band * 2.5), base - 0.12, 0);
    root.add(g);
  }
  // The keyring holds the top of the outer arc.
  root.add(topLoop(enamel(colours[0]), top - 0.04));
  return { root, length: -(base - 0.55), bodyRadius: 1.75 };
}
