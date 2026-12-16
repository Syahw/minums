import { BufferAttribute, Color, Group, Mesh, MeshPhysicalMaterial, SphereGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { face, hardware, topLoop, type CharmArt } from "./kit";

/** Cloudy: a puffy cloud (merged lobes), white on top fading to sky blue underneath. */
export function cloudy(): CharmArt {
  const root = new Group();
  const hw = hardware();
  root.add(hw.group);

  // Lobes: [x, y, radius]; the cloud is flattened front to back.
  const lobes: [number, number, number][] = [
    [0, 0, 1.0],
    [-0.98, -0.3, 0.72],
    [0.98, -0.26, 0.76],
    [-0.46, 0.5, 0.68],
    [0.46, 0.46, 0.74],
    [-0.5, -0.45, 0.66],
    [0.52, -0.45, 0.66],
  ];
  const parts = lobes.map(([x, y, r]) => {
    const g = new SphereGeometry(r, 40, 28);
    g.translate(x, y, 0);
    return g;
  });
  const geo = mergeGeometries(parts, false)!;
  parts.forEach((p) => p.dispose());
  geo.scale(1, 1, 0.72);
  // Vertex colours: white on top, a soft sky blue underneath.
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const topC = new Color("#ffffff");
  const lowC = new Color("#bfe0ff");
  const c = new Color();
  for (let i = 0; i < pos.count; i++) {
    const t = Math.min(1, Math.max(0, (pos.getY(i) + 1.0) / 1.9));
    c.copy(lowC).lerp(topC, t ** 0.8);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute("color", new BufferAttribute(colors, 3));
  const mat = new MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.62,
    sheen: 0.6,
    sheenColor: new Color("#e8f4ff"),
    clearcoat: 0.25,
    clearcoatRoughness: 0.4,
  });
  const body = new Mesh(geo, mat);
  const top = hw.bottom - 0.12;
  const cy = top - 1.12; // the top lobes reach ~1.12 above the centre
  body.position.y = cy;
  root.add(body);
  root.add(topLoop(mat, top - 0.04));

  root.add(face(body, { y: cy - 0.05, spread: 0.7, eye: 0.14, eyes: "closed", blush: "#ffb3c4", smile: 0.12 }));
  return { root, length: -(cy - 1.0), bodyRadius: 1.5 };
}
