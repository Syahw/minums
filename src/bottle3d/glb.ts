// Structural checks on a GLB (binary glTF 2.0) before handing it to the
// loader, so a corrupted, oversized or unsupported file gets a clear message
// instead of a stack trace. Pure: no DOM, no three.js.

export const MAX_GLB_BYTES = 50 * 1024 * 1024;
export const WARN_GLB_BYTES = 15 * 1024 * 1024;

/** Extensions three's GLTFLoader handles without extra decoders. */
const SUPPORTED_REQUIRED = new Set([
  "KHR_materials_unlit",
  "KHR_materials_emissive_strength",
  "KHR_materials_clearcoat",
  "KHR_materials_ior",
  "KHR_materials_specular",
  "KHR_materials_transmission",
  "KHR_materials_volume",
  "KHR_materials_sheen",
  "KHR_texture_transform",
  "KHR_mesh_quantization",
]);

const NEEDS_DECODER: Record<string, string> = {
  KHR_draco_mesh_compression: "Draco-compressed",
  EXT_meshopt_compression: "meshopt-compressed",
  KHR_texture_basisu: "KTX2 / Basis textures",
};

export interface GlbInfo {
  bytes: number;
  meshes: number;
  images: number;
  generator: string | null;
  warnings: string[];
}

export class GlbError extends Error {}

export function inspectGlb(buf: ArrayBuffer): GlbInfo {
  const bytes = buf.byteLength;
  if (bytes === 0) throw new GlbError("The file is empty.");
  if (bytes > MAX_GLB_BYTES) {
    throw new GlbError(`The model is ${(bytes / 1048576).toFixed(0)} MB. Minums accepts models up to ${MAX_GLB_BYTES / 1048576} MB.`);
  }
  if (bytes < 20) throw new GlbError("This isn't a valid GLB file (it's too short).");
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546c67) {
    // Maybe a JSON .gltf that references external files.
    const head = new TextDecoder().decode(new Uint8Array(buf, 0, Math.min(64, bytes))).trimStart();
    if (head.startsWith("{")) throw new GlbError("This is a .gltf file. Please export a single binary .glb instead.");
    throw new GlbError("This isn't a GLB file.");
  }
  const version = dv.getUint32(4, true);
  if (version !== 2) throw new GlbError(`Unsupported glTF version ${version}. Minums needs glTF 2.0.`);
  const declared = dv.getUint32(8, true);
  if (declared > bytes) throw new GlbError("The file is truncated (it ends before its declared length).");

  const jsonLen = dv.getUint32(12, true);
  const jsonType = dv.getUint32(16, true);
  if (jsonType !== 0x4e4f534a || 20 + jsonLen > bytes) throw new GlbError("The model's header is corrupted.");
  let json: {
    asset?: { version?: string; generator?: string };
    meshes?: unknown[];
    images?: unknown[];
    extensionsRequired?: string[];
    buffers?: { uri?: string }[];
  };
  try {
    json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen)));
  } catch {
    throw new GlbError("The model's description is corrupted.");
  }
  if (!json.asset?.version?.startsWith("2")) throw new GlbError("The model doesn't declare glTF 2.0.");
  if (!json.meshes?.length) throw new GlbError("The file contains no meshes.");
  if (json.buffers?.some((b) => b.uri && !b.uri.startsWith("data:"))) {
    throw new GlbError("The model references external files. Please export a self-contained .glb.");
  }
  for (const ext of json.extensionsRequired ?? []) {
    if (NEEDS_DECODER[ext]) throw new GlbError(`${NEEDS_DECODER[ext]} models aren't supported yet. Please export without compression.`);
    if (!SUPPORTED_REQUIRED.has(ext)) throw new GlbError(`The model requires an unsupported extension (${ext}).`);
  }
  const warnings: string[] = [];
  if (bytes > WARN_GLB_BYTES) warnings.push("This model is large and may load slowly. A version under 15 MB is recommended.");
  return {
    bytes,
    meshes: json.meshes.length,
    images: json.images?.length ?? 0,
    generator: json.asset?.generator ?? null,
    warnings,
  };
}
