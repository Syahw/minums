// A design's look: part colours, finishes and stickers. Pure data and rules
// (no three.js), shared by the Studio, the scene and storage. The limits and
// tidying mirror `Look::sanitized` in `model.rs`, so what the preview shows is
// what the app keeps.

import type { Look, PartLook, StickerPlacement } from "../lib/types";

export type { Look, PartLook, StickerPlacement };

export const EMPTY_LOOK: Look = { parts: [], stickers: [] };
export const MAX_STICKERS = 12;
export const MAX_PART_LOOKS = 8;
export const STICKER_SIZE = [0.4, 2.5] as const;
/** The size slider's range (the stored range is wider, for future use). */
export const STICKER_SIZE_UI = [0.5, 2] as const;

const TAU = Math.PI * 2;
const SLUG = /^[A-Za-z0-9_-]{1,40}$/;
const HEX = /^#[0-9a-fA-F]{6}$/;

export const isHex = (s: unknown): s is string => typeof s === "string" && HEX.test(s);
const wrap = (a: number) => ((a % TAU) + TAU) % TAU;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** A look from anything (old designs have none): malformed entries dropped, numbers clamped. */
export function tidyLook(raw: Partial<Look> | null | undefined): Look {
  const parts: PartLook[] = [];
  for (const p of raw?.parts ?? []) {
    if (!p || !SLUG.test(p.part) || parts.some((q) => q.part === p.part)) continue;
    const color = isHex(p.color) ? p.color.toLowerCase() : null;
    const finish = typeof p.finish === "string" && SLUG.test(p.finish) ? p.finish : null;
    if (!color && !finish) continue;
    parts.push({ part: p.part, ...(color ? { color } : {}), ...(finish ? { finish } : {}) });
    if (parts.length === MAX_PART_LOOKS) break;
  }
  const stickers: StickerPlacement[] = [];
  for (const s of raw?.stickers ?? []) {
    if (!s || !SLUG.test(s.key) || !SLUG.test(s.stickerId) || stickers.some((q) => q.key === s.key)) continue;
    const nums = [s.angle, s.y, s.rotation, s.size];
    if (!nums.every((v) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 100)) continue;
    stickers.push({
      key: s.key,
      stickerId: s.stickerId,
      angle: wrap(s.angle),
      y: clamp(s.y, 0, 1),
      rotation: wrap(s.rotation),
      size: clamp(s.size, STICKER_SIZE[0], STICKER_SIZE[1]),
    });
    if (stickers.length === MAX_STICKERS) break;
  }
  return { parts, stickers };
}

/** Same look? (Order of parts and stickers doesn't matter.) */
export function sameLook(a: Look | undefined, b: Look | undefined): boolean {
  const norm = (l: Look | undefined) => {
    const t = tidyLook(l);
    return JSON.stringify({
      p: [...t.parts].sort((x, y) => x.part.localeCompare(y.part)),
      s: [...t.stickers].sort((x, y) => x.key.localeCompare(y.key)),
    });
  };
  return norm(a) === norm(b);
}

export const isPlainLook = (l: Look | undefined) => !l || (l.parts.length === 0 && l.stickers.length === 0);

export const partLook = (l: Look, part: string): PartLook | undefined => l.parts.find((p) => p.part === part);

/** Change one part's colour and/or finish; `null` puts that back to the part's own. */
export function withPart(l: Look, part: string, patch: { color?: string | null; finish?: string | null }): Look {
  const cur = partLook(l, part) ?? { part };
  const next: PartLook = { ...cur, ...patch };
  const rest = l.parts.filter((p) => p.part !== part);
  const keep = isHex(next.color) || !!next.finish;
  const tidy: PartLook = { part, ...(isHex(next.color) ? { color: next.color.toLowerCase() } : {}), ...(next.finish ? { finish: next.finish } : {}) };
  return { ...l, parts: keep ? [...rest, tidy] : rest };
}

/** A key for a new sticker, unique on this bottle. */
export function stickerKey(l: Look): string {
  const used = new Set(l.stickers.map((s) => s.key));
  let n = 1;
  while (used.has(`s${n}`)) n++;
  return `s${n}`;
}

/** Put a sticker on facing `angle`, a little apart from stickers already at that spot. */
export function newSticker(l: Look, stickerId: string, angle: number, y = 0.42): StickerPlacement {
  let at = { angle: wrap(angle), y };
  // Step down (then up) the bottle until clear of the others.
  const near = (a: { angle: number; y: number }) =>
    l.stickers.some((s) => Math.abs(s.y - a.y) < 0.15 && Math.min(Math.abs(s.angle - a.angle), TAU - Math.abs(s.angle - a.angle)) < 0.6);
  // About one standard sticker apart.
  for (const dy of [0, -0.17, 0.17, -0.34, 0.34]) {
    const c = { angle: at.angle, y: clamp(y + dy, 0.06, 0.85) };
    if (!near(c)) {
      at = c;
      break;
    }
  }
  return { key: stickerKey(l), stickerId, angle: at.angle, y: at.y, rotation: 0, size: 1 };
}
