import { Group, LatheGeometry, type Material, Mesh, TorusGeometry, Vector2, Vector3 } from "three";
import { CLEAR_MATERIALS, DEFAULT_COLOR, disposeMaterial, makeMaterial } from "./materials";
import type { BottleModel, ModelPart } from "./model";
import { filletProfile, maxRadius, type Profile } from "./profile";
import { cavityOf, outlineOf, type MaterialKey, type SampleBottle, type Segment } from "./samples";

const SEGMENTS = 128;
/** Moulded edges are rounded by this much (cm). */
const EDGE = 0.22;

/** Build a sample bottle as a normalised `BottleModel` (height 1, base at y = 0). */
export function buildSample(b: SampleBottle): BottleModel {
  const s = 1 / b.heightCm;
  const scale = (p: Profile): Profile => p.map(([r, y]) => [r * s, y * s] as const);

  const root = new Group();
  root.name = b.name;
  const materials = new Map<MaterialKey, Material>();
  const mat = (k: MaterialKey) => {
    let m = materials.get(k);
    if (!m) materials.set(k, (m = makeMaterial(k, b.colors[k])));
    return m;
  };

  const parts = new Map<string, ModelPart>();
  const addToPart = (id: string, mesh: Mesh, key: MaterialKey) => {
    let p = parts.get(id);
    if (!p) {
      const def = b.parts.find((d) => d.id === id);
      parts.set(
        id,
        (p = {
          id,
          label: def?.label ?? id,
          wall: !!def?.wall,
          meshes: [],
          base: mesh.material as Material,
          material: key,
          color: b.colors[key] ?? DEFAULT_COLOR[key],
          clear: CLEAR_MATERIALS.has(key),
        }),
      );
    }
    p.meshes.push(mesh);
  };

  let triangles = 0;
  for (const seg of b.segments) {
    const geo = lathe(seg, s);
    triangles += geo.index ? geo.index.count / 3 : 0;
    const mesh = new Mesh(geo, mat(seg.material));
    // Shell after water so translucent walls blend over the liquid.
    mesh.renderOrder = 2;
    root.add(mesh);
    addToPart(seg.part, mesh, seg.material);
  }

  // Clear walls have thickness: an inner face, whose reflections and edge sit
  // just inside the outer ones. It stands a hair outside the water, which
  // fills the same cavity, so the two never fight over depth.
  const wall = b.segments.find((seg) => CLEAR_MATERIALS.has(seg.material));
  if (wall) {
    const geo = new LatheGeometry(
      filletProfile(scale(cavityOf(b)), 0.6 * s).map(([r, y], i, p) => new Vector2(r * 1.015, i < p.length - 1 ? y - 0.05 * s : y)),
      SEGMENTS,
    );
    triangles += geo.index ? geo.index.count / 3 : 0;
    const mesh = new Mesh(geo, mat(wall.material));
    mesh.renderOrder = 2;
    root.add(mesh);
    addToPart(wall.part, mesh, wall.material);
  }

  let handle: [number, number, number] | undefined;
  if (b.extras?.includes("loop-handle")) {
    // A carry loop standing on the cap.
    const capTop = b.heightCm * s;
    // Charms clip on at the top of the loop.
    handle = [0, capTop - 0.25 * s + 1.25 * s, 0];
    const geo = new TorusGeometry(1.25 * s, 0.32 * s, 24, 64, Math.PI);
    const loop = new Mesh(geo, mat("capPlastic"));
    loop.position.y = capTop - 0.25 * s;
    loop.renderOrder = 2;
    root.add(loop);
    addToPart("handle", loop, "capPlastic");
    triangles += geo.index ? geo.index.count / 3 : 0;
  }

  const outline = scale(outlineOf(b));
  const shell = [...materials.entries()].filter(([k]) => k === "steel" || k === "powderCoat").map(([, m]) => m);

  return {
    root,
    outline,
    cavity: scale(cavityOf(b)),
    radius: maxRadius(outline),
    opaque: b.opaque,
    shell,
    anchorHints: handle ? { handle } : {},
    heightCm: b.heightCm,
    // In the order the bottle lists them.
    parts: b.parts.map((d) => parts.get(d.id)).filter((p): p is ModelPart => !!p),
    stats: { triangles, meshes: root.children.length, textures: materials.has("wood") ? 1 : 0, textureBytes: materials.has("wood") ? 1024 * 256 * 4 * 1.33 : 0 },
    dispose() {
      root.traverse((o) => {
        if (o instanceof Mesh) o.geometry.dispose();
      });
      materials.forEach(disposeMaterial);
    },
  };
}

/** A segment as a lathe with rounded edges, and grip ribs if it has them. */
function lathe(seg: Segment, s: number): LatheGeometry {
  let points = filletProfile(seg.points, EDGE);
  const ribs = seg.ribs;
  if (!ribs) return new LatheGeometry(points.map(([r, y]) => new Vector2(r * s, y * s)), SEGMENTS);

  // Extra rings where the ribs fade in and out.
  const { y0, y1 } = ribs;
  const extra = [0, 0.05, 0.1, 0.15, 0.85, 0.9, 0.95, 1].map((t) => y0 + (y1 - y0) * t);
  points = points.flatMap((p, i) => {
    const q = points[i + 1];
    if (!q) return [p];
    const between = extra.filter((y) => y > p[1] && y < q[1]);
    return [p, ...between.map((y) => [p[0] + ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]), y] as const)];
  });
  const around = ribs.count * 8;
  const geo = new LatheGeometry(points.map(([r, y]) => new Vector2(r * s, y * s)), around);
  const pos = geo.attributes.position;
  const rings = points.length;
  for (let i = 0; i <= around; i++) {
    const groove = 0.5 - 0.5 * Math.cos((i / 8) * Math.PI * 2);
    for (let j = 0; j < rings; j++) {
      const t = (points[j][1] - y0) / (y1 - y0);
      const fade = Math.min(1, Math.max(0, Math.min(t, 1 - t) / 0.15));
      const k = 1 - (ribs.depth * groove * fade) / Math.max(0.01, points[j][0]);
      const v = i * rings + j;
      pos.setX(v, pos.getX(v) * k);
      pos.setZ(v, pos.getZ(v) * k);
    }
  }
  geo.computeVertexNormals();
  // The first and last columns are the same edge: share their normals.
  const nor = geo.attributes.normal;
  for (let j = 0; j < rings; j++) {
    const e = around * rings + j;
    const n = new Vector3().fromBufferAttribute(nor, j).add(new Vector3().fromBufferAttribute(nor, e)).normalize();
    nor.setXYZ(j, n.x, n.y, n.z);
    nor.setXYZ(e, n.x, n.y, n.z);
  }
  return geo;
}
