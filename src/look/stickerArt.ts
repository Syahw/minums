// Draw a catalog sticker as a die-cut image: the SVG on a white border that
// follows its outline, like a real vinyl sticker. Cached per sticker and
// size; shared by the 3D decals and the Studio cards.

import { stickerById } from "./stickers";

const cache = new Map<string, Promise<HTMLCanvasElement>>();

/** The sticker as a square canvas, `px` per side (border included). */
export function stickerCanvas(id: string, px = 256): Promise<HTMLCanvasElement> {
  const key = `${id}@${px}`;
  let p = cache.get(key);
  if (!p) {
    p = draw(id, px);
    cache.set(key, p);
    p.catch(() => cache.delete(key));
  }
  return p;
}

const urls = new Map<string, Promise<string>>();
/** A PNG data URL for cards (drawn once). */
export function stickerUrl(id: string, px = 128): Promise<string> {
  const key = `${id}@${px}`;
  let p = urls.get(key);
  if (!p) urls.set(key, (p = stickerCanvas(id, px).then((c) => c.toDataURL("image/png"))));
  return p;
}

async function draw(id: string, px: number): Promise<HTMLCanvasElement> {
  const def = stickerById(id);
  if (!def) throw new Error(`Unknown sticker ${id}`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${px}" height="${px}">${def.svg}</svg>`;
  const img = new Image();
  img.decoding = "async";
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();

  // The art is drawn a little smaller so the border fits inside the square.
  const pad = Math.round(px * 0.06);
  const inner = px - pad * 2;
  const out = document.createElement("canvas");
  out.width = out.height = px;
  const g = out.getContext("2d")!;

  // Border: the art's silhouette stamped round a circle, filled white.
  const border = Math.max(2, Math.round(px * 0.035));
  const sil = document.createElement("canvas");
  sil.width = sil.height = px;
  const s = sil.getContext("2d")!;
  const steps = 16;
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    s.drawImage(img, pad + Math.cos(a) * border, pad + Math.sin(a) * border, inner, inner);
  }
  s.drawImage(img, pad, pad, inner, inner);
  s.globalCompositeOperation = "source-in";
  s.fillStyle = "#ffffff";
  s.fillRect(0, 0, px, px);

  g.drawImage(sil, 0, 0);
  g.drawImage(img, pad, pad, inner, inner);
  return out;
}
