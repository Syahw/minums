// StickerEditor: pointer interaction with stickers while the Studio's
// Stickers section is open. Click a sticker to select it, drag it to slide it
// over the surface (it stays on the bottle the whole way). Orbiting still
// works everywhere else. Like the charm editor, it only previews moves; the
// owner commits them so the saved design stays the source of truth.

import { Raycaster, Vector2, type PerspectiveCamera } from "three";
import type { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { StickerLayer } from "./stickers";

export interface StickerEditorHost {
  camera: PerspectiveCamera;
  canvas: HTMLCanvasElement;
  controls: OrbitControls;
  stickers: StickerLayer;
}

export interface StickerEvents {
  onSelect(key: string | null): void;
  onMove(key: string, angle: number, y: number): void;
}

const CLICK_SLOP = 4;
/** Keep stickers off the very base and top rims. */
const Y_RANGE = [0.02, 0.98] as const;

export class StickerEditor {
  private readonly ray = new Raycaster();
  private drag: {
    key: string;
    startX: number;
    startY: number;
    moved: boolean;
    /** Sticker centre minus where it was grabbed, so it doesn't jump under the pointer. */
    dAngle: number;
    dY: number;
    at: { angle: number; y: number } | null;
  } | null = null;
  private down: { x: number; y: number } | null = null;
  private readonly cleanups: (() => void)[] = [];

  constructor(
    private readonly host: StickerEditorHost,
    private events: StickerEvents,
  ) {
    const c = host.canvas;
    const opts = { capture: true } as const;
    c.addEventListener("pointerdown", this.onDown, opts);
    c.addEventListener("pointermove", this.onMove);
    c.addEventListener("pointerup", this.onUp, opts);
    c.addEventListener("pointercancel", this.onUp, opts);
    this.cleanups.push(() => {
      c.removeEventListener("pointerdown", this.onDown, opts);
      c.removeEventListener("pointermove", this.onMove);
      c.removeEventListener("pointerup", this.onUp, opts);
      c.removeEventListener("pointercancel", this.onUp, opts);
      c.style.cursor = "";
    });
  }

  setEvents(events: StickerEvents) {
    this.events = events;
  }

  dispose() {
    this.cleanups.forEach((f) => f());
    this.host.controls.enabled = true;
  }

  private onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    this.down = { x: e.clientX, y: e.clientY };
    const key = this.stickerAt(e.clientX, e.clientY);
    if (!key) return;
    const p = this.host.stickers.placementOf(key);
    const s = this.surface(e.clientX, e.clientY);
    if (!p || !s) return;
    this.host.controls.enabled = false;
    try {
      this.host.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Not a live pointer (synthetic events): dragging still works inside the canvas.
    }
    this.drag = { key, startX: e.clientX, startY: e.clientY, moved: false, dAngle: angleDiff(p.angle, s.angle), dY: p.y - s.y, at: null };
    this.host.canvas.style.cursor = "grabbing";
  };

  private onMove = (e: PointerEvent) => {
    const d = this.drag;
    if (!d) {
      if (e.buttons === 0) this.host.canvas.style.cursor = this.stickerAt(e.clientX, e.clientY) ? "grab" : "";
      return;
    }
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < CLICK_SLOP) return;
    if (!d.moved) {
      d.moved = true;
      this.events.onSelect(d.key);
    }
    const s = this.surface(e.clientX, e.clientY);
    if (!s) return;
    d.at = { angle: s.angle + d.dAngle, y: Math.min(Y_RANGE[1], Math.max(Y_RANGE[0], s.y + d.dY)) };
    this.host.stickers.moveLive(d.key, d.at.angle, d.at.y);
  };

  private onUp = (e: PointerEvent) => {
    const d = this.drag;
    const down = this.down;
    this.down = null;
    if (d) {
      this.drag = null;
      if (this.host.canvas.hasPointerCapture(e.pointerId)) this.host.canvas.releasePointerCapture(e.pointerId);
      this.host.canvas.style.cursor = "grab";
      queueMicrotask(() => (this.host.controls.enabled = true));
      if (d.moved && d.at) this.events.onMove(d.key, d.at.angle, d.at.y);
      else this.events.onSelect(d.key);
      return;
    }
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) >= CLICK_SLOP) return;
    this.events.onSelect(null);
  };

  private setRay(clientX: number, clientY: number) {
    const r = this.host.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), this.host.camera);
  }

  private surface(clientX: number, clientY: number) {
    this.setRay(clientX, clientY);
    return this.host.stickers.surfaceAt(this.ray.ray);
  }

  /** The sticker under the pointer, unless it's round the back (hidden by the bottle). */
  private stickerAt(clientX: number, clientY: number): string | null {
    this.setRay(clientX, clientY);
    const hit = this.ray.intersectObject(this.host.stickers.group, true)[0];
    if (!hit) return null;
    const front = this.host.stickers.surfaceAt(this.ray.ray);
    if (front && hit.distance > front.distance + 0.01) return null;
    return this.host.stickers.keyOf(hit.object);
  }
}

/** a − b, wrapped into (−π, π]. */
function angleDiff(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d <= -Math.PI) d += Math.PI * 2;
  return d;
}
