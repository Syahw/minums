// Browser-side image plumbing: decode a photo, make the small analysis copy
// and a thumbnail. The full-size bytes are never re-encoded: imported photos
// are stored exactly as they were taken (EXIF and all), which is what
// photogrammetry wants.

import { ANALYSIS_SIZE, measure, toGray, type PhotoMetrics } from "./quality";

export type PhotoKind = "jpeg" | "png" | "heic";

export class ImageError extends Error {}

/** Identify a photo by its leading bytes, not its file name. */
export function sniffImage(head: Uint8Array): PhotoKind | null {
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "jpeg";
  if (head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) return "png";
  // ISO-BMFF: size(4) "ftyp" brand(4)
  if (head[4] === 0x66 && head[5] === 0x74 && head[6] === 0x79 && head[7] === 0x70) {
    const brand = String.fromCharCode(head[8], head[9], head[10], head[11]);
    if (["heic", "heix", "heim", "heis", "hevc", "hevx", "mif1", "msf1"].includes(brand)) return "heic";
  }
  return null;
}

type Drawable = ImageBitmap | HTMLImageElement | HTMLVideoElement | HTMLCanvasElement;

async function decode(blob: Blob): Promise<{ img: Drawable; width: number; height: number; close: () => void }> {
  try {
    const bmp = await createImageBitmap(blob);
    return { img: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
  } catch {
    // Some engines only decode certain formats (HEIC in WebKit) through <img>.
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
    } catch {
      URL.revokeObjectURL(url);
      throw new ImageError("decode");
    }
    return { img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  }
}

function fit(w: number, h: number, long: number) {
  const s = Math.min(1, long / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) };
}

let scratch: HTMLCanvasElement | null = null;
function canvas(w: number, h: number) {
  scratch ??= document.createElement("canvas");
  scratch.width = w;
  scratch.height = h;
  const ctx = scratch.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new ImageError("canvas");
  return { c: scratch, ctx };
}

/** Draw `img` into a small canvas and measure it. */
export function analyse(img: Drawable, width: number, height: number): PhotoMetrics {
  const { w, h } = fit(width, height, ANALYSIS_SIZE);
  const { ctx } = canvas(w, h);
  ctx.imageSmoothingQuality = "medium";
  ctx.drawImage(img, 0, 0, w, h);
  return measure(toGray(ctx.getImageData(0, 0, w, h).data, w, h), width, height);
}

async function thumbnail(img: Drawable, width: number, height: number): Promise<string> {
  const { w, h } = fit(width, height, 360);
  const { c, ctx } = canvas(w, h);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, w, h);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.82));
  if (!blob) throw new ImageError("thumbnail");
  return URL.createObjectURL(blob);
}

export interface DecodedPhoto {
  kind: PhotoKind;
  bytes: Uint8Array;
  width: number;
  height: number;
  metrics: PhotoMetrics;
  /** Object URL of a small JPEG preview. Revoke when the photo is removed. */
  thumbUrl: string;
}

export const MAX_PHOTO_BYTES = 40 * 1024 * 1024;

/** Read, validate and analyse one photo file. Throws ImageError with a user-facing message. */
export async function readPhoto(blob: Blob): Promise<DecodedPhoto> {
  if (blob.size > MAX_PHOTO_BYTES) throw new ImageError("This photo is larger than 40 MB.");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const kind = sniffImage(bytes.subarray(0, 16));
  if (!kind) throw new ImageError("Not a JPEG, PNG or HEIC photo.");
  let d;
  try {
    d = await decode(new Blob([bytes], { type: kind === "heic" ? "image/heic" : `image/${kind}` }));
  } catch {
    throw new ImageError(kind === "heic" ? "This system can't read HEIC photos. Export them as JPEG and try again." : "The photo couldn't be read. It may be damaged.");
  }
  try {
    const metrics = analyse(d.img, d.width, d.height);
    return { kind, bytes, width: d.width, height: d.height, metrics, thumbUrl: await thumbnail(d.img, d.width, d.height) };
  } finally {
    d.close();
  }
}

/** Grab the current video frame at full resolution as a JPEG. */
export async function grabFrame(video: HTMLVideoElement): Promise<DecodedPhoto> {
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height) throw new ImageError("The camera isn't ready yet.");
  const full = document.createElement("canvas");
  full.width = width;
  full.height = height;
  const ctx = full.getContext("2d");
  if (!ctx) throw new ImageError("canvas");
  ctx.drawImage(video, 0, 0, width, height);
  const blob = await new Promise<Blob | null>((r) => full.toBlob(r, "image/jpeg", 0.93));
  if (!blob) throw new ImageError("The frame couldn't be saved.");
  const metrics = analyse(full, width, height);
  const thumbUrl = await thumbnail(full, width, height);
  full.width = full.height = 0; // release the backing store now
  return { kind: "jpeg", bytes: new Uint8Array(await blob.arrayBuffer()), width, height, metrics, thumbUrl };
}
