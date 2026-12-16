// Builds or loads each charm model once and hands out cheap copies that share
// its geometry and materials. One library per scene; disposing it frees them.

import { Box3, type Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { ART } from "./art";
import { collect } from "./art/kit";
import type { CharmDef } from "./catalog";

export interface CharmProto {
  root: Object3D;
  /** Hook to lowest point (cm). */
  length: number;
  /** Body radius (cm). */
  bodyRadius: number;
  /** Front-to-back half thickness (cm): what must clear the bottle. */
  depth: number;
}

/** Builds wait their turn here (shared by every library: thumbnails and viewers alike). */
let buildQueue: Promise<unknown> = Promise.resolve();
const nextTask = () => new Promise<void>((r) => setTimeout(r, 0));

export class CharmLibrary {
  private readonly protos = new Map<string, Promise<CharmProto>>();
  private readonly ready = new Map<string, CharmProto>();
  private disposed = false;
  get isDisposed() {
    return this.disposed;
  }

  /** The model for a charm, built or loaded on first use. */
  load(def: CharmDef): Promise<CharmProto> {
    let p = this.protos.get(def.id);
    if (!p) {
      p = this.make(def).then((proto) => {
        if (this.disposed) {
          free(proto.root);
          throw new Error("library disposed");
        }
        this.ready.set(def.id, proto);
        return proto;
      });
      this.protos.set(def.id, p);
      // A failed load may be retried later.
      p.catch(() => this.protos.delete(def.id));
    }
    return p;
  }

  /** Already built (synchronously available) prototype, if any. */
  peek(id: string): CharmProto | undefined {
    return this.ready.get(id);
  }

  /** A copy for the scene: shares geometry and materials with the prototype. */
  instance(proto: CharmProto): Object3D {
    return proto.root.clone(true);
  }

  dispose() {
    this.disposed = true;
    this.ready.forEach((p) => free(p.root));
    this.ready.clear();
    this.protos.clear();
  }

  private async make(def: CharmDef): Promise<CharmProto> {
    // One build per task, so several charms loading together never stall a frame.
    const turn = buildQueue.then(nextTask);
    buildQueue = turn.catch(() => undefined);
    await turn;
    if (this.disposed) throw new Error("library disposed");
    if (def.model.kind === "procedural") {
      const build = ART[def.model.id];
      if (!build) throw new Error(`No artwork for charm ${def.id}`);
      const art = build();
      return { root: art.root, length: art.length, bodyRadius: art.bodyRadius, depth: halfDepth(art.root) };
    }
    // A bundled GLB: hook at the origin, hanging down −Y, in centimetres.
    const bytes = await fetch(def.model.path).then((r) => {
      if (!r.ok) throw new Error(`Charm model missing: ${def.model.kind === "glb" ? def.model.path : ""}`);
      return r.arrayBuffer();
    });
    const gltf = await new GLTFLoader().parseAsync(bytes, "");
    gltf.scene.updateMatrixWorld(true);
    const box = new Box3().setFromObject(gltf.scene);
    return {
      root: gltf.scene,
      length: Math.max(0.5, -box.min.y),
      bodyRadius: Math.max(0.3, (box.max.x - box.min.x) / 2, (box.max.z - box.min.z) / 2),
      depth: halfDepth(gltf.scene),
    };
  }
}

function halfDepth(root: Object3D) {
  root.updateMatrixWorld(true);
  const box = new Box3().setFromObject(root);
  return Math.max(0.2, (box.max.z - box.min.z) / 2);
}

function free(root: Object3D) {
  const { geometries, materials } = collect(root);
  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => {
    for (const v of Object.values(m)) {
      if (v && typeof v === "object" && "isTexture" in v) (v as { dispose(): void }).dispose();
    }
    m.dispose();
  });
}
