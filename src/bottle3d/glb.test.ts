import { describe, expect, it } from "vitest";
import { GlbError, inspectGlb, MAX_GLB_BYTES, WARN_GLB_BYTES } from "./glb";

function glb(json: object, opts: { version?: number; declared?: number; magic?: number } = {}): ArrayBuffer {
  let text = JSON.stringify(json);
  while (text.length % 4) text += " ";
  const body = new TextEncoder().encode(text);
  const total = 12 + 8 + body.length;
  const buf = new ArrayBuffer(total);
  const dv = new DataView(buf);
  dv.setUint32(0, opts.magic ?? 0x46546c67, true);
  dv.setUint32(4, opts.version ?? 2, true);
  dv.setUint32(8, opts.declared ?? total, true);
  dv.setUint32(12, body.length, true);
  dv.setUint32(16, 0x4e4f534a, true);
  new Uint8Array(buf, 20).set(body);
  return buf;
}

const ok = { asset: { version: "2.0", generator: "test" }, meshes: [{}], images: [{}] };

describe("inspectGlb", () => {
  it("accepts a well-formed GLB", () => {
    const info = inspectGlb(glb(ok));
    expect(info.meshes).toBe(1);
    expect(info.images).toBe(1);
    expect(info.generator).toBe("test");
    expect(info.warnings).toEqual([]);
  });

  const bad = (buf: ArrayBuffer, msg: RegExp) => {
    expect(() => inspectGlb(buf)).toThrow(GlbError);
    expect(() => inspectGlb(buf)).toThrow(msg);
  };

  it("rejects empty, short, foreign and JSON files", () => {
    bad(new ArrayBuffer(0), /empty/);
    bad(new ArrayBuffer(8), /too short/);
    bad(glb(ok, { magic: 0x12345678 }), /isn't a GLB/);
    bad(new TextEncoder().encode('{"asset":{"version":"2.0"}}            ').buffer as ArrayBuffer, /\.gltf/);
  });

  it("rejects wrong versions, truncation and corruption", () => {
    bad(glb(ok, { version: 1 }), /version 1/);
    bad(glb(ok, { declared: 1 << 20 }), /truncated/);
    const corrupt = glb(ok);
    new Uint8Array(corrupt)[22] = 0x7b; // break the JSON
    new Uint8Array(corrupt)[24] = 0x00;
    bad(corrupt, /corrupted/);
  });

  it("rejects models without meshes, with external buffers or compression", () => {
    bad(glb({ asset: { version: "2.0" }, meshes: [] }), /no meshes/);
    bad(glb({ ...ok, buffers: [{ uri: "scene.bin" }] }), /external files/);
    bad(glb({ ...ok, extensionsRequired: ["KHR_draco_mesh_compression"] }), /Draco/);
    bad(glb({ ...ok, extensionsRequired: ["VENDOR_magic"] }), /VENDOR_magic/);
    expect(inspectGlb(glb({ ...ok, extensionsRequired: ["KHR_texture_transform"] })).meshes).toBe(1);
  });

  it("enforces the size limit and warns about large models", () => {
    bad(new ArrayBuffer(MAX_GLB_BYTES + 1), /up to 50 MB/);
    const large = inspectGlb(glb({ ...ok, extras: { pad: "x".repeat(WARN_GLB_BYTES) } }));
    expect(large.warnings).toEqual([expect.stringMatching(/large/)]);
    expect(inspectGlb(glb(ok)).warnings).toEqual([]);
  });

  it("names each compression that needs a decoder", () => {
    bad(glb({ ...ok, extensionsRequired: ["EXT_meshopt_compression"] }), /meshopt/);
    bad(glb({ ...ok, extensionsRequired: ["KHR_texture_basisu"] }), /KTX2/);
  });
});
