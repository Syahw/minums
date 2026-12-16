import type { Material, Object3D } from "three";
import type { AnchorHints } from "../charms/anchors";
import type { Quat } from "./orient";
import type { Profile } from "./profile";

/**
 * What the scene needs from any bottle, whatever produced it (a sample, an
 * imported GLB, later a reconstruction). Everything is in *normalised* space:
 * the base sits at y = 0, the axis is +Y through the origin, height is 1.
 */
export interface BottleModel {
  root: Object3D;
  /** Exterior silhouette (for the 2D fallback and camera framing). */
  outline: Profile;
  /** Where procedural water may go. Never derived from a scanned interior. */
  cavity: Profile;
  /** Largest radius in normalised units. */
  radius: number;
  /** The real bottle hides its contents, so the viewer can turn it see-through. */
  opaque: boolean;
  /** Materials of the bottle shell that see-through mode makes translucent. */
  shell: Material[];
  stats: ModelStats;
  /** Where charms can hang besides the profile-derived anchors (a carry loop). */
  anchorHints?: AnchorHints;
  /** Real height, when known, so charms are life-size. */
  heightCm?: number;
  dispose(): void;
}

export interface ModelStats {
  triangles: number;
  meshes: number;
  textures: number;
  /** Texture memory estimate in bytes (width × height × 4 × 4/3 for mips). */
  textureBytes: number;
}

export type ModelSource =
  | { kind: "sample"; id: string }
  | {
      kind: "glb";
      /** The file, or a loader for it (reconstructed models are fetched on demand). */
      bytes: ArrayBuffer | (() => Promise<ArrayBuffer>);
      name: string;
      /**
       * Rotation applied before normalising. "auto" stands the model up from
       * its shape; omitted means the file's own +Y up (glTF convention).
       */
      orientation?: Quat | "auto";
    };
