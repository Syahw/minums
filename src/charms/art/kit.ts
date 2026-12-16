// Shared parts for charm art: materials, a face that sits on any surface, and
// the keyring hardware every charm hangs from.
//
// Charms are modelled in centimetres, hook at the origin, hanging down −Y and
// facing +Z. The manager scales them into bottle space.

import {
  Color,
  type BufferGeometry,
  CircleGeometry,
  Group,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  type Object3D,
  Quaternion,
  Raycaster,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from "three";

/** What every charm builder returns. */
export interface CharmArt {
  root: Group;
  /** From the hook down to the lowest point (cm). */
  length: number;
  /** Rough radius of the body (cm), for keeping it off the bottle. */
  bodyRadius: number;
}

/** Glossy enamel / resin, the finish of a good keychain charm. */
export function enamel(color: string, opts: { roughness?: number; clearcoat?: number; emissive?: string; emissiveIntensity?: number } = {}) {
  const m = new MeshPhysicalMaterial({
    color: new Color(color),
    roughness: opts.roughness ?? 0.34,
    metalness: 0,
    clearcoat: opts.clearcoat ?? 0.9,
    clearcoatRoughness: 0.12,
  });
  if (opts.emissive) {
    m.emissive = new Color(opts.emissive);
    m.emissiveIntensity = opts.emissiveIntensity ?? 0.1;
  }
  return m;
}

/** Soft plush (felt / short fur). */
export function plush(color: string, sheen: string) {
  return new MeshPhysicalMaterial({
    color: new Color(color),
    roughness: 0.88,
    metalness: 0,
    sheen: 1,
    sheenColor: new Color(sheen),
    sheenRoughness: 0.6,
  });
}

/** Polished keyring metal. */
export function metal() {
  return new MeshPhysicalMaterial({ color: new Color("#d9dde3"), metalness: 1, roughness: 0.22 });
}

const ink = () => new MeshPhysicalMaterial({ color: new Color("#18202c"), roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05 });
const shine = () => new MeshBasicMaterial({ color: 0xffffff });
const blushMat = (color: string) => new MeshBasicMaterial({ color: new Color(color), transparent: true, opacity: 0.5, depthWrite: false });

const ray = new Raycaster();

/**
 * Put `part` on `surface` where a ray along −Z through (x, y) meets it,
 * turned to face out along the surface normal and lifted by `lift`.
 */
export function onSurface(surface: Mesh, part: Object3D, x: number, y: number, lift = 0) {
  surface.updateMatrixWorld(true);
  ray.set(new Vector3(x, y, 50), new Vector3(0, 0, -1));
  const hit = ray.intersectObject(surface, false)[0];
  if (!hit?.face) {
    part.position.set(x, y, 0);
    return part;
  }
  const n = hit.face.normal.clone().transformDirection(surface.matrixWorld);
  part.position.copy(hit.point).addScaledVector(n, lift);
  part.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), n));
  return part;
}

export interface FaceOpts {
  /** Centre of the face, in the surface's local x/y. */
  x?: number;
  y: number;
  /** Distance between the eyes. */
  spread: number;
  eye: number;
  /** "open" round eyes with a highlight, or calm "closed" arcs. */
  eyes?: "open" | "closed";
  blush?: string;
  /** Smile size (0 for none). */
  smile?: number;
}

/** A small, friendly face placed on a surface. */
export function face(surface: Mesh, o: FaceOpts): Group {
  const g = new Group();
  const cx = o.x ?? 0;
  const inkMat = ink();
  for (const side of [-1, 1]) {
    const ex = cx + (side * o.spread) / 2;
    if (o.eyes === "closed") {
      const arc = new Mesh(new TorusGeometry(o.eye * 0.9, o.eye * 0.22, 8, 20, Math.PI), inkMat);
      arc.rotation.z = Math.PI; // ︶ calm, content
      const holder = onSurface(surface, new Group(), ex, o.y, 0.01);
      holder.add(arc);
      g.add(holder);
    } else {
      const eye = new Mesh(new SphereGeometry(o.eye, 20, 14), inkMat);
      eye.scale.set(1, 1.15, 0.55);
      const holder = onSurface(surface, new Group(), ex, o.y, 0);
      holder.add(eye);
      const glint = new Mesh(new SphereGeometry(o.eye * 0.32, 10, 8), shine());
      glint.position.set(-o.eye * 0.3, o.eye * 0.38, o.eye * 0.45);
      holder.add(glint);
      g.add(holder);
    }
    if (o.blush) {
      const b = new Mesh(new CircleGeometry(o.eye * 1.15, 20), blushMat(o.blush));
      b.scale.set(1.25, 0.8, 1);
      g.add(onSurface(surface, b, cx + side * (o.spread / 2 + o.eye * 0.9), o.y - o.eye * 1.7, 0.012));
    }
  }
  if (o.smile) {
    const mouth = new Mesh(new TorusGeometry(o.smile, o.smile * 0.26, 8, 20, Math.PI), inkMat);
    mouth.rotation.z = Math.PI; // ‿
    const holder = onSurface(surface, new Group(), cx, o.y - o.eye * 1.25, 0.01);
    holder.add(mouth);
    g.add(holder);
  }
  return g;
}

/**
 * The keyring: a split ring at the hook (origin), two chain links and a small
 * jump ring. Returns the hardware and the y where the charm's own loop hangs.
 */
export function hardware(): { group: Group; bottom: number } {
  const g = new Group();
  const m = metal();
  // Split ring, seen edge-on from the front so it reads as a ring.
  const ringR = 0.5;
  const ring = new Mesh(new TorusGeometry(ringR, 0.07, 10, 36), m);
  ring.position.y = -ringR;
  ring.rotation.y = Math.PI / 2.6;
  g.add(ring);
  let y = -ringR * 2 + 0.06;
  // Two oval links, alternately turned.
  for (let i = 0; i < 2; i++) {
    const link = new Mesh(new TorusGeometry(0.2, 0.055, 8, 24), m);
    link.scale.set(0.8, 1.45, 1);
    link.position.y = y - 0.26;
    link.rotation.y = i % 2 ? Math.PI / 2 : 0;
    g.add(link);
    y -= 0.46;
  }
  const jump = new Mesh(new TorusGeometry(0.17, 0.05, 8, 20), m);
  jump.position.y = y - 0.12;
  jump.rotation.y = Math.PI / 2;
  g.add(jump);
  return { group: g, bottom: y - 0.26 };
}

/** A small loop on top of a charm body for the jump ring to pass through. */
export function topLoop(material: Material, y: number) {
  const loop = new Mesh(new TorusGeometry(0.16, 0.06, 8, 20), material);
  loop.position.y = y + 0.1;
  return loop;
}

/** Everything a built charm owns, for disposal. */
export function collect(root: Object3D) {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  root.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    geometries.add(m.geometry);
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) materials.add(mat);
  });
  return { geometries, materials };
}
