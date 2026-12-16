import { Group, LatheGeometry, type Material, Mesh, TorusGeometry, Vector2 } from "three";
import { CLEAR_MATERIALS, DEFAULT_COLOR, disposeMaterial, makeMaterial } from "./materials";
import type { BottleModel, ModelPart } from "./model";
import { maxRadius, type Profile } from "./profile";
import { cavityOf, outlineOf, type MaterialKey, type SampleBottle } from "./samples";

const SEGMENTS = 72;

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
    const geo = new LatheGeometry(
      scale(seg.points).map(([r, y]) => new Vector2(r, y)),
      SEGMENTS,
    );
    triangles += geo.index ? geo.index.count / 3 : 0;
    const mesh = new Mesh(geo, mat(seg.material));
    // Shell after water so translucent walls blend over the liquid.
    mesh.renderOrder = 2;
    root.add(mesh);
    addToPart(seg.part, mesh, seg.material);
  }

  let handle: [number, number, number] | undefined;
  if (b.extras?.includes("loop-handle")) {
    // A carry loop standing on the cap.
    const capTop = b.heightCm * s;
    // Charms clip on at the top of the loop.
    handle = [0, capTop - 0.25 * s + 1.25 * s, 0];
    const geo = new TorusGeometry(1.25 * s, 0.32 * s, 14, 40, Math.PI);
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
    stats: { triangles, meshes: root.children.length, textures: materials.has("wood") ? 1 : 0, textureBytes: materials.has("wood") ? 256 * 64 * 4 * 1.33 : 0 },
    dispose() {
      root.traverse((o) => {
        if (o instanceof Mesh) o.geometry.dispose();
      });
      materials.forEach(disposeMaterial);
    },
  };
}
