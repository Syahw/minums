// CharmEditor: pointer interaction with the charms on a `BottleScene` while
// the Studio's Charms mode is open. Click a charm to select it, drag it to
// move it (it snaps to the nearest anchor and walks round rings), drop charms
// dragged in from the collection, and click the bottle to add your own hook
// point. Orbiting still works everywhere else.
//
// The editor only previews moves on the manager; the owner commits them
// (`onMove`) so the saved design stays the single source of truth.

import { Raycaster, Vector2, Vector3, type Object3D, type PerspectiveCamera } from "three";
import type { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { AnchorId, Vec3 } from "./anchors";
import type { CharmManager } from "./manager";
import { snapToPointer, type SnapTarget } from "./snapping";

export interface EditorHost {
  camera: PerspectiveCamera;
  canvas: HTMLCanvasElement;
  controls: OrbitControls;
  charms: CharmManager;
  /** The bottle's meshes (for adding points), if loaded. */
  bottle(): Object3D | null;
  invalidate(): void;
}

export interface EditorEvents {
  onSelect(key: string | null): void;
  onMove(key: string, anchorId: AnchorId, position: Vec3): void;
  onAddPoint?(at: Vec3): void;
}

export interface DropTarget {
  anchorId: AnchorId;
  position: Vec3;
}

/** How close (px) a drop has to be to an anchor to snap onto it. */
const DROP_RADIUS = 110;
const CLICK_SLOP = 4;

export class CharmEditor {
  private readonly ray = new Raycaster();
  private drag: { key: string; startX: number; startY: number; moved: boolean; target: SnapTarget | null } | null = null;
  private down: { x: number; y: number } | null = null;
  private addingPoint = false;
  private readonly cleanups: (() => void)[] = [];

  constructor(
    private readonly host: EditorHost,
    private events: EditorEvents,
  ) {
    const c = host.canvas;
    // Capture phase: runs before OrbitControls sees the press, so grabbing a
    // charm doesn't also orbit the camera.
    const opts = { capture: true } as const;
    c.addEventListener("pointerdown", this.onDown, opts);
    c.addEventListener("pointermove", this.onMoveEvt);
    c.addEventListener("pointerup", this.onUp, opts);
    c.addEventListener("pointercancel", this.onUp, opts);
    this.cleanups.push(() => {
      c.removeEventListener("pointerdown", this.onDown, opts);
      c.removeEventListener("pointermove", this.onMoveEvt);
      c.removeEventListener("pointerup", this.onUp, opts);
      c.removeEventListener("pointercancel", this.onUp, opts);
      c.style.cursor = "";
    });
  }

  setEvents(events: EditorEvents) {
    this.events = events;
  }

  /** The next click on the bottle adds a hook point there. */
  setAddingPoint(on: boolean) {
    this.addingPoint = on;
    this.host.canvas.style.cursor = on ? "crosshair" : "";
  }

  /** A charm from the collection is being dragged over the canvas: show where it would go. */
  dragOver(clientX: number, clientY: number): DropTarget | null {
    const t = this.snapAt(clientX, clientY);
    const ok = t && t.px <= DROP_RADIUS ? t : null;
    this.host.charms.showGuides(ok ? ok.anchor.id : null);
    return ok ? { anchorId: ok.anchor.id, position: ok.hook } : null;
  }

  /** The collection drag ended (dropped or cancelled). */
  dragEnd() {
    this.host.charms.showGuides(undefined);
  }

  dispose() {
    this.cleanups.forEach((f) => f());
    this.host.charms.showGuides(undefined);
    this.host.controls.enabled = true;
  }

  // ── pointer handling ──────────────────────────────────────────────────

  private onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    this.down = { x: e.clientX, y: e.clientY };
    if (this.addingPoint) return;
    const key = this.charmAt(e.clientX, e.clientY);
    if (!key) return;
    // Grab the charm: no orbiting until it's let go.
    this.host.controls.enabled = false;
    this.host.canvas.setPointerCapture(e.pointerId);
    this.drag = { key, startX: e.clientX, startY: e.clientY, moved: false, target: null };
    this.host.canvas.style.cursor = "grabbing";
  };

  private onMoveEvt = (e: PointerEvent) => {
    const d = this.drag;
    if (!d) {
      if (!this.addingPoint && e.buttons === 0) this.host.canvas.style.cursor = this.charmAt(e.clientX, e.clientY) ? "grab" : "";
      return;
    }
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < CLICK_SLOP) return;
    if (!d.moved) {
      d.moved = true;
      this.events.onSelect(d.key);
    }
    const t = this.snapAt(e.clientX, e.clientY);
    if (!t) return;
    d.target = t;
    this.host.charms.showGuides(t.anchor.id);
    this.host.charms.moveLive(d.key, t.anchor.id, t.hook);
  };

  private onUp = (e: PointerEvent) => {
    const d = this.drag;
    const down = this.down;
    this.down = null;
    if (d) {
      this.drag = null;
      if (this.host.canvas.hasPointerCapture(e.pointerId)) this.host.canvas.releasePointerCapture(e.pointerId);
      this.host.charms.showGuides(undefined);
      this.host.canvas.style.cursor = "grab";
      // Re-enable orbiting after OrbitControls has seen this release.
      queueMicrotask(() => (this.host.controls.enabled = true));
      if (d.moved && d.target) {
        this.events.onMove(d.key, d.target.anchor.id, d.target.hook);
        this.host.charms.nudge(d.key, 0.6);
      } else this.events.onSelect(d.key);
      return;
    }
    // A click (not an orbit drag) on empty space or the bottle.
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) >= CLICK_SLOP) return;
    if (this.addingPoint) {
      const at = this.bottlePoint(e.clientX, e.clientY);
      if (at) this.events.onAddPoint?.(at);
      return;
    }
    this.events.onSelect(null);
  };

  // ── picking ───────────────────────────────────────────────────────────

  private setRay(clientX: number, clientY: number) {
    const r = this.host.canvas.getBoundingClientRect();
    const ndc = new Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(ndc, this.host.camera);
  }

  private charmAt(clientX: number, clientY: number): string | null {
    this.setRay(clientX, clientY);
    for (const hit of this.ray.intersectObject(this.host.charms.group, true)) {
      const key = this.host.charms.keyOf(hit.object);
      if (key) return key;
    }
    return null;
  }

  private bottlePoint(clientX: number, clientY: number): Vec3 | null {
    const b = this.host.bottle();
    if (!b) return null;
    this.setRay(clientX, clientY);
    const hit = this.ray.intersectObject(b, true)[0];
    if (!hit) return null;
    // Sit the hook a hair off the surface, along its normal.
    const n = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : new Vector3(hit.point.x, 0, hit.point.z).normalize();
    const p = hit.point.clone().addScaledVector(n, 0.004);
    return [p.x, p.y, p.z];
  }

  private snapAt(clientX: number, clientY: number): SnapTarget | null {
    this.setRay(clientX, clientY);
    const r = this.host.canvas.getBoundingClientRect();
    const { origin, direction } = this.ray.ray;
    const v = new Vector3();
    const project = (p: Vec3): [number, number] => {
      v.set(p[0], p[1], p[2]).project(this.host.camera);
      return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height];
    };
    return snapToPointer(
      this.host.charms.anchors,
      { origin: [origin.x, origin.y, origin.z], dir: [direction.x, direction.y, direction.z] },
      [clientX, clientY],
      project,
    );
  }
}
