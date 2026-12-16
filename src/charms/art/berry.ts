import {
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  Shape,
  SphereGeometry,
  Vector2,
  Vector3,
} from "three";
import { enamel, face, hardware, topLoop, type CharmArt } from "./kit";

/** Berry: a chubby strawberry with seeds, a leafy calyx and a stem. */
export function berry(): CharmArt {
  const root = new Group();
  const hw = hardware();
  root.add(hw.group);

  const H = 2.75;
  const W = 1.3;
  // Radius along the berry, t = 0 at the top, 1 at the tip: round shoulders,
  // widest a third of the way down, tapering to a soft point.
  const radius = (t: number) => W * Math.sqrt(Math.sin(Math.PI * t)) * (1 - 0.38 * t) * (1 + 0.12 * (1 - t));
  const pts: Vector2[] = [];
  const N = 44;
  for (let i = 0; i <= N; i++) {
    const t = 1 - i / N; // tip first so the lathe faces outward
    pts.push(new Vector2(Math.max(0, radius(t)), -t * H));
  }
  const bodyMat = enamel("#FF5C7A", { roughness: 0.3 });
  const body = new Mesh(new LatheGeometry(pts, 56), bodyMat);
  const top = hw.bottom - 0.66; // room for the stem and leaves
  body.position.y = top;
  root.add(body);

  // Seeds: one instanced mesh, set into the skin on a jittered spiral,
  // leaving the face clear.
  const seedGeo = new SphereGeometry(0.06, 8, 6);
  seedGeo.scale(1, 1.7, 0.7);
  const spots: Matrix4[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  const up = new Vector3(0, 1, 0);
  for (let i = 0; i < 90; i++) {
    const t = 0.18 + 0.74 * (i / 90);
    const a = i * golden;
    const r = radius(t);
    const x = Math.sin(a) * r;
    const z = Math.cos(a) * r;
    const y = top - t * H;
    const inFace = z > 0.55 && Math.abs(x) < 0.85 && t > 0.2 && t < 0.62;
    if (inFace) continue;
    // Face out along the surface (z), long axis running up the berry (y).
    const n = new Vector3(Math.sin(a), 0.3, Math.cos(a)).normalize();
    const along = up.clone().addScaledVector(n, -n.dot(up)).normalize();
    const side = new Vector3().crossVectors(along, n);
    const m = new Matrix4().makeBasis(side, along, n);
    m.setPosition(x * 0.985, y, z * 0.985);
    spots.push(m);
  }
  const seeds = new InstancedMesh(seedGeo, enamel("#FFE39A", { roughness: 0.4, clearcoat: 0.4 }), spots.length);
  spots.forEach((m, i) => seeds.setMatrixAt(i, m));
  root.add(seeds);

  // Calyx: five pointed leaves lying over the top, tips drooping over the shoulders.
  const leaf = new Shape();
  leaf.moveTo(0, 0);
  leaf.bezierCurveTo(0.42, 0.25, 0.44, 0.85, 0, 1.25);
  leaf.bezierCurveTo(-0.44, 0.85, -0.42, 0.25, 0, 0);
  const leafGeo = new ExtrudeGeometry(leaf, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 3, curveSegments: 12 });
  // Bend each leaf down along its length so it follows the dome.
  const lp = leafGeo.attributes.position;
  for (let i = 0; i < lp.count; i++) {
    const along = Math.max(0, lp.getY(i));
    lp.setZ(i, lp.getZ(i) - 0.32 * along * along);
  }
  leafGeo.computeVertexNormals();
  const leafMat = enamel("#43C482", { roughness: 0.38 });
  for (let i = 0; i < 5; i++) {
    const holder = new Group();
    holder.position.y = top - 0.06;
    holder.rotation.y = (i / 5) * Math.PI * 2 + 0.3;
    const l = new Mesh(leafGeo, leafMat);
    // Lay the leaf flat (pointing outward along +Z), then let it droop.
    l.rotation.x = Math.PI / 2 - 0.12;
    l.position.y = 0.12;
    holder.add(l);
    root.add(holder);
  }
  const stem = new Mesh(new CylinderGeometry(0.09, 0.12, 0.55, 12), leafMat);
  stem.position.y = top + 0.3;
  root.add(stem);
  root.add(topLoop(leafMat, top + 0.5));

  root.add(face(body, { y: top - H * 0.4, spread: 0.72, eye: 0.14, blush: "#ffc2cf", smile: 0.14 }));
  return { root, length: -(top - H), bodyRadius: W };
}
