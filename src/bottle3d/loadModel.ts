import { Box3, Group, type Material, Mesh, type Object3D, Quaternion, type Texture, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { buildSample } from "./buildSample";
import { GlbError, inspectGlb, type GlbInfo } from "./glb";
import { disposeMaterial } from "./materials";
import type { BottleModel, ModelSource } from "./model";
import { autoUpright, IDENTITY, type Quat } from "./orient";
import { insetProfile, maxRadius, neckHeight, profileFromVertices } from "./profile";
import { sampleById } from "./samples";

/** Cap on vertices sampled for the profile estimate (keeps big scans fast). */
const PROFILE_SAMPLE = 60_000;

export interface Loaded {
  model: BottleModel;
  glb?: GlbInfo;
  /** The rotation that was applied (resolved when "auto" was asked for). */
  orientation?: Quat;
}

/**
 * `maxTextureSize` shrinks bigger textures before they reach the GPU: a small
 * viewer (the dashboard's) needs a fraction of a scan's 2048² texture.
 */
export async function loadSource(src: ModelSource, maxAnisotropy = 4, maxTextureSize = 4096): Promise<Loaded> {
  if (src.kind === "sample") {
    const s = sampleById(src.id);
    if (!s) throw new GlbError("Unknown sample bottle.");
    return { model: buildSample(s) };
  }
  let bytes: ArrayBuffer;
  try {
    bytes = typeof src.bytes === "function" ? await src.bytes() : src.bytes;
  } catch (e) {
    console.warn("[minums] model fetch failed", e);
    throw new GlbError("The model file couldn't be read from disk.");
  }
  const glb = inspectGlb(bytes);
  let scene: Object3D;
  try {
    const gltf = await new GLTFLoader().parseAsync(bytes, "");
    scene = gltf.scene;
  } catch (e) {
    console.warn("[minums] GLB parse failed", e);
    throw new GlbError("The model couldn't be read. It may be corrupted or use features Minums doesn't support.");
  }
  shrinkTextures(scene, maxTextureSize);
  const orientation = orient(scene, src.orientation);
  return { model: normaliseScene(scene, maxAnisotropy), glb, orientation };
}

/** Redraw textures larger than `max` (on either side) at a smaller size, freeing the original. */
function shrinkTextures(root: Object3D, max: number) {
  const seen = new Set<Texture>();
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      for (const val of Object.values(m)) {
        if (val && typeof val === "object" && (val as Texture).isTexture) seen.add(val as Texture);
      }
    }
  });
  seen.forEach((t) => {
    const img = t.image as (CanvasImageSource & { width: number; height: number; close?: () => void }) | undefined;
    if (!img?.width || !img.height || Math.max(img.width, img.height) <= max) return;
    const k = max / Math.max(img.width, img.height);
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.width * k));
    c.height = Math.max(1, Math.round(img.height * k));
    const g = c.getContext("2d");
    if (!g) return;
    g.imageSmoothingQuality = "high";
    g.drawImage(img, 0, 0, c.width, c.height);
    img.close?.();
    t.image = c;
    t.needsUpdate = true;
  });
}

/** Rotate the scene as requested; returns the rotation used. */
function orient(scene: Object3D, want: Quat | "auto" | undefined): Quat | undefined {
  if (!want) return undefined;
  let q: Quat = IDENTITY;
  if (want === "auto") {
    scene.updateMatrixWorld(true);
    q = autoUpright(samplePoints(scene));
  } else q = want;
  scene.quaternion.premultiply(new Quaternion(...q));
  scene.updateMatrixWorld(true);
  return q;
}

function samplePoints(root: Object3D): number[] {
  let total = 0;
  root.traverse((o) => {
    if (o instanceof Mesh) total += o.geometry.attributes.position?.count ?? 0;
  });
  const stride = Math.max(1, Math.ceil(total / PROFILE_SAMPLE));
  const pts: number[] = [];
  const v = new Vector3();
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const pos = o.geometry.attributes.position;
    if (!pos) return;
    for (let i = 0; i < pos.count; i += stride) {
      v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      pts.push(v.x, v.y, v.z);
    }
  });
  return pts;
}

/**
 * Put an arbitrary model into bottle space: axis through the origin, base on
 * y = 0, height 1. glTF is +Y up by convention; reconstructions are rotated
 * upright first (see `orient`).
 */
function normaliseScene(scene: Object3D, maxAnisotropy: number): BottleModel {
  scene.updateMatrixWorld(true);
  const box = new Box3().setFromObject(scene);
  if (box.isEmpty()) throw new GlbError("The model has no visible geometry.");
  const size = box.getSize(new Vector3());
  if (!(size.y > 0)) throw new GlbError("The model is flat.");
  const scale = 1 / size.y;

  const root = new Group();
  root.name = "imported";
  const holder = new Group();
  holder.add(scene);
  holder.scale.setScalar(scale);
  holder.position.set(-((box.min.x + box.max.x) / 2) * scale, -box.min.y * scale, -((box.min.z + box.max.z) / 2) * scale);
  root.add(holder);
  root.updateMatrixWorld(true);

  // Gather world-space vertices (strided for huge meshes) and model stats.
  const materials = new Set<Material>();
  const textures = new Set<Texture>();
  let triangles = 0;
  let meshes = 0;
  let total = 0;
  root.traverse((o) => {
    if (o instanceof Mesh) total += o.geometry.attributes.position?.count ?? 0;
  });
  const stride = Math.max(1, Math.ceil(total / PROFILE_SAMPLE));
  const pts: number[] = [];
  const v = new Vector3();
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    meshes++;
    const pos = o.geometry.attributes.position;
    if (!pos) return;
    triangles += o.geometry.index ? o.geometry.index.count / 3 : pos.count / 3;
    for (let i = 0; i < pos.count; i += stride) {
      v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      pts.push(v.x, v.y, v.z);
    }
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      materials.add(m);
      for (const val of Object.values(m)) {
        if (val && typeof val === "object" && (val as Texture).isTexture) {
          const t = val as Texture;
          t.anisotropy = maxAnisotropy;
          // Once the GPU has the pixels, the decoded copy is dead weight (a
          // 2048² scan texture is 16 MB). A lost context isn't restored anyway.
          t.onUpdate = () => {
            (t.image as ImageBitmap | undefined)?.close?.();
            t.onUpdate = null;
          };
          textures.add(t);
        }
      }
    }
    o.renderOrder = 2;
  });

  const outline = profileFromVertices(pts);
  if (outline.length < 3) throw new GlbError("The model's shape couldn't be measured.");
  const rMax = maxRadius(outline);
  // Heuristic cavity: a wall of 5% of the radius, a 3% base, ending at the neck.
  const cavity = insetProfile(outline, rMax * 0.05, 0.03, neckHeight(outline) * 0.97);
  let textureBytes = 0;
  textures.forEach((t) => {
    const img = t.image as { width?: number; height?: number } | undefined;
    if (img?.width && img.height) textureBytes += img.width * img.height * 4 * 1.33;
  });
  const shell = [...materials];

  return {
    root,
    outline,
    cavity,
    radius: rMax,
    opaque: shell.every((m) => !m.transparent),
    shell,
    stats: { triangles: Math.round(triangles), meshes, textures: textures.size, textureBytes },
    dispose() {
      root.traverse((o) => {
        if (o instanceof Mesh) o.geometry.dispose();
      });
      materials.forEach(disposeMaterial);
      textures.forEach((t) => {
        t.dispose();
        (t.image as ImageBitmap | undefined)?.close?.();
      });
    },
  };
}
