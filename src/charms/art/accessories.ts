// Accessories: decorative pieces that hang from the same anchors as charms
// (neck ring, strap, lid, loop, your own points) and swing the same way.
// Modelled like the charms: centimetres, hook at the origin, hanging down −Y,
// facing +Z.

import {
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshPhysicalMaterial,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { enamel, hardware, metal, plush, type CharmArt } from "./kit";

/** Satin ribbon: soft sheen, a little gloss. */
function satin(color: string) {
  return new MeshPhysicalMaterial({
    color: new Color(color),
    roughness: 0.45,
    metalness: 0,
    sheen: 1,
    sheenColor: new Color(color).lerp(new Color("#ffffff"), 0.5),
    sheenRoughness: 0.35,
    side: 2, // DoubleSide: ribbon loops are open
  });
}

/** Bow: a satin ribbon bow tied straight onto the hook, with two forked tails. */
export function bow(): CharmArt {
  const root = new Group();
  const mat = satin("#ff7aa2");
  // A short ribbon from the hook down to the knot.
  const strap = new Mesh(new CylinderGeometry(0.06, 0.06, 0.5, 8), mat);
  strap.position.y = -0.25;
  root.add(strap);

  const knotY = -0.75;
  // Loops: flattened tori leaning out to each side.
  for (const side of [-1, 1]) {
    const loop = new Mesh(new TorusGeometry(0.56, 0.27, 16, 40), mat);
    loop.scale.set(1, 0.7, 0.42);
    loop.position.set(side * 0.68, knotY + 0.08, 0);
    loop.rotation.z = side * 0.22;
    root.add(loop);
  }
  // Tails: tapered tubes with a gentle wave.
  for (const side of [-1, 1]) {
    const curve = new CatmullRomCurve3([
      new Vector3(side * 0.1, knotY, 0.05),
      new Vector3(side * 0.42, knotY - 0.55, 0.12),
      new Vector3(side * 0.55, knotY - 1.15, 0.02),
      new Vector3(side * 0.75, knotY - 1.6, 0.08),
    ]);
    const tail = new Mesh(new TubeGeometry(curve, 24, 0.2, 10, false), mat);
    tail.scale.set(1, 1, 0.45);
    root.add(tail);
  }
  const knot = new Mesh(new SphereGeometry(0.32, 20, 14), mat);
  knot.scale.set(1, 1.1, 0.75);
  knot.position.y = knotY;
  root.add(knot);
  return { root, length: 2.45, bodyRadius: 1.3 };
}

/** Tassel: a domed cap on the keyring with a skirt of soft cord. */
export function tassel(): CharmArt {
  const root = new Group();
  const hw = hardware();
  root.add(hw.group);
  const top = hw.bottom - 0.05;

  const cord = plush("#55ddf2", "#d6fbff");
  // Cap: a lathed dome, glossy enamel.
  const cap = new Mesh(
    new LatheGeometry(
      [
        [0, 0.1],
        [0.18, 0.06],
        [0.34, -0.12],
        [0.42, -0.42],
        [0.44, -0.62],
        [0, -0.62],
      ].map(([x, y]) => new Vector2(x, y)),
      32,
    ),
    enamel("#101c29", { roughness: 0.28 }),
  );
  cap.position.y = top;
  root.add(cap);
  const band = new Mesh(new TorusGeometry(0.44, 0.06, 8, 32), metal());
  band.rotation.x = Math.PI / 2;
  band.position.y = top - 0.62;
  root.add(band);

  // Strands: thin rounded cords in two rings, merged into one mesh.
  const strands = [];
  const len = 2.1;
  for (const [ring, n] of [
    [0.36, 16],
    [0.2, 10],
  ] as const) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + ring;
      const g = new CylinderGeometry(0.055, 0.04, len - ring * 0.6, 6, 1);
      // Fan out slightly towards the ends.
      g.translate(0, -(len - ring * 0.6) / 2, 0);
      g.rotateX(Math.sin(a) * 0.08);
      g.rotateZ(-Math.cos(a) * 0.08);
      g.translate(Math.cos(a) * ring, top - 0.62, Math.sin(a) * ring);
      strands.push(g);
    }
  }
  const skirt = new Mesh(mergeGeometries(strands, false)!, cord);
  strands.forEach((g) => g.dispose());
  root.add(skirt);
  return { root, length: -(top - 0.62 - len), bodyRadius: 0.6 };
}

/** Carabiner: an anodised aluminium clip (a D-shaped tube) with a steel gate. */
export function carabiner(): CharmArt {
  const root = new Group();
  // A D shape: flat spine on the left, round on the right. Hook at the top.
  const w = 0.95;
  const h = 2.3;
  const pts: Vector3[] = [];
  const N = 40;
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * Math.PI * 2;
    // Superellipse, squarer on the spine side.
    const c = Math.cos(t);
    const s = Math.sin(t);
    const x = (c < 0 ? -Math.pow(-c, 0.45) : Math.pow(c, 0.8)) * (w / 2);
    const y = Math.sign(s) * Math.pow(Math.abs(s), 0.8) * (h / 2);
    pts.push(new Vector3(x, y, 0));
  }
  pts.pop();
  const curve = new CatmullRomCurve3(pts, true);
  const anodised = new MeshPhysicalMaterial({ color: new Color("#ff8a3d"), metalness: 0.85, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.2 });
  const body = new Mesh(new TubeGeometry(curve, 80, 0.11, 10, true), anodised);
  body.position.y = -h / 2 - 0.05;
  root.add(body);
  // The gate: a straight steel bar across the open side.
  const gate = new Mesh(new CylinderGeometry(0.065, 0.065, h * 0.62, 10), metal());
  gate.position.set(w / 2 - 0.06, -h / 2 - 0.05, 0.02);
  gate.rotation.z = 0.06;
  root.add(gate);
  return { root, length: h + 0.15, bodyRadius: 0.6 };
}

/** Bead strand: a short string of glossy beads ending in a big aqua bead. */
export function beads(): CharmArt {
  const root = new Group();
  const hw = hardware();
  root.add(hw.group);
  let y = hw.bottom;
  const string = new MeshPhysicalMaterial({ color: new Color("#e9e2d6"), roughness: 0.8 });
  const colours = ["#ffc94d", "#ff8fa3", "#ffffff", "#b59cf0", "#9be37a", "#ffffff"];
  const thread = new Mesh(new CylinderGeometry(0.03, 0.03, 3.0, 6), string);
  thread.position.y = y - 1.5;
  root.add(thread);
  for (const c of colours) {
    const r = 0.2;
    const bead = new Mesh(new SphereGeometry(r, 18, 12), enamel(c, { roughness: 0.18 }));
    y -= r + 0.04;
    bead.position.y = y;
    root.add(bead);
    y -= r;
  }
  const bigR = 0.42;
  const big = new Mesh(new SphereGeometry(bigR, 28, 18), enamel("#55ddf2", { roughness: 0.12, emissive: "#1aa9c7", emissiveIntensity: 0.1 }));
  y -= bigR + 0.04;
  big.position.y = y;
  root.add(big);
  return { root, length: -(y - bigR), bodyRadius: bigR };
}
