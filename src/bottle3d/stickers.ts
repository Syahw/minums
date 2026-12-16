// Stickers on the bottle surface. Each one is a decal: the bottle's own
// triangles under the sticker, clipped to a small box and re-textured, so it
// wraps the real geometry (curves, waists, a scanned model's bumps) instead
// of floating in front of it. Placements are cylindrical (angle round the
// bottle, height), so a sticker finds the surface again on any model.

import {
  CanvasTexture,
  Group,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Raycaster,
  SRGBColorSpace,
  Sphere,
  Vector3,
  type Ray,
} from "three";
import { DecalGeometry } from "three/examples/jsm/geometries/DecalGeometry.js";
import type { StickerPlacement } from "../look/look";
import { stickerCanvas } from "../look/stickerArt";

/** A size-1 sticker is about this wide on a bottle of known height. */
const STANDARD_CM = 4.5;
/** …and this wide (normalised) when the height isn't known. */
const STANDARD_NORM = 0.17;

interface Item {
  placement: StickerPlacement;
  meshes: Mesh[];
  material: MeshStandardMaterial;
}

/** Textures are shared by every viewer and kept for the session (a few hundred KB at most). */
const textures = new Map<string, Promise<CanvasTexture>>();
function textureFor(id: string): Promise<CanvasTexture> {
  let t = textures.get(id);
  if (!t) {
    t = stickerCanvas(id, 256).then((c) => {
      const tex = new CanvasTexture(c);
      tex.colorSpace = SRGBColorSpace;
      tex.anisotropy = 4;
      return tex;
    });
    textures.set(id, t);
    t.catch(() => textures.delete(id));
  }
  return t;
}

const outward = (angle: number) => new Vector3(Math.sin(angle), 0, Math.cos(angle));

export class StickerLayer {
  readonly group = new Group();
  private bottle: Object3D | null = null;
  private radius = 0.15;
  private heightCm: number | undefined;
  private readonly items = new Map<string, Item>();
  private placements: StickerPlacement[] = [];
  private selected: string | null = null;
  private readonly ray = new Raycaster();
  private disposed = false;

  constructor(private readonly invalidate: () => void) {
    this.group.name = "stickers";
  }

  /** The bottle stickers go on (or none). Rebuilds every sticker. */
  setBottle(root: Object3D | null, radius = 0.15, heightCm?: number) {
    this.bottle = root;
    this.radius = radius;
    this.heightCm = heightCm;
    for (const key of [...this.items.keys()]) this.drop(key);
    this.set(this.placements);
  }

  /** Show exactly these stickers. Unchanged ones are kept as they are. */
  set(placements: StickerPlacement[]) {
    this.placements = placements;
    const want = new Map(placements.map((p) => [p.key, p]));
    for (const key of [...this.items.keys()]) if (!want.has(key)) this.drop(key);
    for (const p of placements) {
      const it = this.items.get(p.key);
      if (it && same(it.placement, p)) continue;
      this.build(p);
    }
    this.highlight();
    this.invalidate();
  }

  /** Move a sticker while it's dragged (the owner commits the move). */
  moveLive(key: string, angle: number, y: number) {
    const it = this.items.get(key);
    if (!it) return;
    this.build({ ...it.placement, angle, y });
    this.invalidate();
  }

  select(key: string | null) {
    this.selected = key;
    this.highlight();
    this.invalidate();
  }

  /** The sticker an object belongs to. */
  keyOf(o: Object3D): string | null {
    for (const [key, it] of this.items) if (it.meshes.includes(o as Mesh)) return key;
    return null;
  }

  placementOf(key: string): StickerPlacement | undefined {
    return this.items.get(key)?.placement;
  }

  /** Where a ray meets the bottle, as sticker coordinates, and how far along the ray. */
  surfaceAt(ray: Ray): { angle: number; y: number; distance: number } | null {
    if (!this.bottle) return null;
    this.ray.set(ray.origin, ray.direction);
    const hit = this.ray.intersectObject(this.bottle, true).find((h) => h.object instanceof Mesh && h.object.visible);
    if (!hit) return null;
    const p = hit.point;
    return { angle: Math.atan2(p.x, p.z), y: p.y, distance: hit.distance };
  }

  dispose() {
    this.disposed = true;
    for (const key of [...this.items.keys()]) this.drop(key);
  }

  // ── building decals ─────────────────────────────────────────────────

  private build(p: StickerPlacement) {
    const old = this.items.get(p.key);
    const material = old && old.placement.stickerId === p.stickerId ? old.material : this.material(p.stickerId);
    if (old) {
      old.meshes.forEach((m) => {
        m.geometry.dispose();
        this.group.remove(m);
      });
      if (old.material !== material) old.material.dispose();
    }
    const item: Item = { placement: p, meshes: [], material };
    this.items.set(p.key, item);
    if (!this.bottle) return;

    // Find the surface: from outside the bottle, straight in towards the axis.
    this.bottle.updateMatrixWorld(true);
    const out = outward(p.angle);
    const origin = out.clone().multiplyScalar(this.radius * 3 + 0.2).setY(p.y);
    this.ray.set(origin, out.clone().negate());
    const hit = this.ray.intersectObject(this.bottle, true).find((h) => h.object instanceof Mesh && h.object.visible);
    if (!hit) return;
    const at = hit.point.clone();
    const normal = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : out;
    // Upright on the surface, then turned by the sticker's own rotation.
    const aim = new Object3D();
    aim.position.copy(at);
    aim.lookAt(at.clone().add(normal));
    aim.rotateZ(-p.rotation);

    const local = Math.max(0.01, Math.hypot(at.x, at.z));
    const base = this.heightCm ? STANDARD_CM / this.heightCm : STANDARD_NORM;
    // Much wider than the bottle and a planar projection smears at the sides.
    const w = Math.min(base * p.size, local * 1.7);
    const depth = Math.min(Math.max(w, 0.02), local * 1.2);
    const reach = new Sphere(at, Math.hypot(w / 2, w / 2, depth / 2));
    const size = new Vector3(w, w, depth);

    const targets: Mesh[] = [];
    this.bottle.traverse((o) => {
      if (!(o instanceof Mesh) || !o.visible) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      const s = o.geometry.boundingSphere!.clone().applyMatrix4(o.matrixWorld);
      if (s.intersectsSphere(reach)) targets.push(o);
    });
    for (const target of targets) {
      const geo = new DecalGeometry(target, at, aim.rotation, size);
      if (!geo.getAttribute("position")?.count) {
        geo.dispose();
        continue;
      }
      const mesh = new Mesh(geo, material);
      // After the bottle shell (2), so it sits on clear plastic too.
      mesh.renderOrder = 3;
      item.meshes.push(mesh);
      this.group.add(mesh);
    }
  }

  private material(stickerId: string): MeshStandardMaterial {
    const m = new MeshStandardMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      roughness: 0.42,
      metalness: 0,
      emissive: 0x55ddf2,
      emissiveIntensity: 0,
    });
    // Hidden until its art is drawn.
    m.visible = false;
    textureFor(stickerId)
      .then((tex) => {
        if (this.disposed) return;
        m.map = tex;
        m.emissiveMap = tex;
        m.visible = true;
        m.needsUpdate = true;
        this.invalidate();
      })
      .catch((e) => console.warn("[minums] sticker art failed", stickerId, e));
    return m;
  }

  private highlight() {
    for (const [key, it] of this.items) it.material.emissiveIntensity = key === this.selected ? 0.35 : 0;
  }

  private drop(key: string) {
    const it = this.items.get(key);
    if (!it) return;
    it.meshes.forEach((m) => {
      m.geometry.dispose();
      this.group.remove(m);
    });
    // Textures are shared (see `textures`); only the material is this sticker's.
    it.material.dispose();
    this.items.delete(key);
  }
}

const same = (a: StickerPlacement, b: StickerPlacement) =>
  a.stickerId === b.stickerId && a.angle === b.angle && a.y === b.y && a.rotation === b.rotation && a.size === b.size;
