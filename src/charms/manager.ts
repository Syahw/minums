// CharmManager: the charms hanging on the bottle in a `BottleScene`.
//
// Each equipped charm is a small scene graph:
//   pivot (at the hook, bottle space)
//     └ facing (turned to face out from the bottle at its angle)
//         └ swing (the pendulum: tilt out, swing sideways)
//             └ pose (the user's twist and tilt) → model (cm → bottle units)
// Placements are in bottle space, so turning the view never moves them, and
// they re-snap to the anchors whenever the bottle (its profile) changes.

import {
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  CanvasTexture,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
  type Object3D,
} from "three";
import type { Profile } from "../bottle3d/profile";
import { anchorsFor, azimuthOf, clearanceTilt, hookOn, snap, type Anchor, type AnchorHints, type AnchorId, type Vec3 } from "./anchors";
import { charmById } from "./catalog";
import type { Placement } from "./design";
import type { CharmLibrary, CharmProto } from "./library";
import { kick, omegaFor, rest, step, type PendulumParams, type Swing } from "./pendulum";

export type { Placement } from "./design";

const DEFAULT_BOTTLE_CM = 24;

interface Item {
  p: Placement;
  pivot: Group;
  facing: Group;
  swingG: Group;
  pose: Group;
  model: Object3D | null;
  proto: CharmProto | null;
  params: PendulumParams;
  state: Swing;
  /** Lengths in bottle units. */
  length: number;
  hookR: number;
  star: Object3D | null;
  /** Seconds into the equip "pop" (null when not popping). */
  popT: number | null;
  /** The cord from a loop or point over the lid's edge to where the charm hangs. */
  tether: Mesh | null;
  /** Where it hangs from (bottle space) and the angle it faces out at, once settled. */
  hook: Vec3;
  theta: number;
  /** Sliding to a new spot: from where it was shown, over `dur` seconds. */
  glide: { from: Vec3; fromTheta: number; t: number; dur: number } | null;
  /** Seconds into being taken off (null while it's on the bottle). */
  outT: number | null;
}

/** How long a removed charm takes to lift off and shrink away. */
const LEAVE_S = 0.3;
const easeOut = (u: number) => 1 - (1 - u) ** 3;
/** Shortest signed turn from angle a to b. */
const turn = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export class CharmManager {
  readonly group = new Group();
  private outline: Profile = [
    [0, 0],
    [0, 1],
  ];
  private anchorList: Anchor[] = [];
  private cm = 1 / DEFAULT_BOTTLE_CM;
  /** Charms stay hidden until the bottle's shape is known (no flash at its base while it loads). */
  private hasBottle = false;
  private readonly items = new Map<string, Item>();
  /** Charms on their way off the bottle (animating out). */
  private leaving: Item[] = [];
  // One cord mesh shape and material for every tether.
  private readonly cordGeo = new CylinderGeometry(1, 1, 1, 8, 1, true).translate(0, 0.5, 0);
  // A satin cord in the brand's soft blue.
  private readonly cordMat = new MeshPhysicalMaterial({ color: new Color("#328FAE"), roughness: 0.55, sheen: 1, sheenColor: new Color("#9fe9f7") });
  /** Cords round the bottle for the ring anchors in use (neck, body strap). */
  private readonly loops = new Map<string, Mesh>();
  private hints: AnchorHints = {};
  /** Editing aids: the snap guides and the selected charm's marker. */
  private readonly guideGroup = new Group();
  private readonly guideMat = new MeshBasicMaterial({ color: new Color("#55DDF2"), transparent: true, opacity: 0.35, depthWrite: false });
  private readonly guideHot = new MeshBasicMaterial({ color: new Color("#55DDF2"), transparent: true, opacity: 0.95, depthWrite: false });
  private guideFor: string | null | undefined = undefined;
  private readonly marker: Sprite;
  private selectedKey: string | null = null;

  constructor(
    private readonly lib: CharmLibrary,
    private readonly reducedMotion: boolean,
    /** Ask the scene for another frame (a model finished loading, a kick). */
    private readonly invalidate: () => void,
  ) {
    this.group.name = "charms";
    this.guideGroup.name = "charm-guides";
    this.group.add(this.guideGroup);
    this.marker = new Sprite(new SpriteMaterial({ map: haloTexture(), transparent: true, depthWrite: false }));
    this.marker.renderOrder = 5;
    this.marker.visible = false;
  }

  get anchors(): readonly Anchor[] {
    return this.anchorList;
  }

  /** The bottle changed: new anchors, and every charm re-snaps onto them. */
  setBottle(outline: Profile, hints: AnchorHints = {}, heightCm = DEFAULT_BOTTLE_CM) {
    this.outline = outline;
    this.hasBottle = outline.length > 1;
    this.cm = 1 / heightCm;
    this.hints = { ...hints, custom: this.hints.custom };
    this.relayout();
  }

  /** The user's own hook points (e.g. on a scan). */
  setCustomPoints(points: NonNullable<AnchorHints["custom"]>) {
    if (JSON.stringify(points) === JSON.stringify(this.hints.custom ?? [])) return;
    this.hints = { ...this.hints, custom: points };
    this.relayout();
  }

  private relayout() {
    this.anchorList = anchorsFor(this.outline, this.hints);
    for (const it of this.items.values()) this.layout(it);
    this.syncLoops(true);
    if (this.guideFor !== undefined) this.showGuides(this.guideFor, true);
    this.invalidate();
  }

  /** Show exactly these placements (adds, updates and removes as needed). */
  set(placements: Placement[]) {
    const keep = new Set(placements.map((p) => p.key));
    for (const [key, it] of this.items) {
      if (!keep.has(key)) this.remove(key, it, true);
    }
    for (const p of placements) {
      const it = this.items.get(p.key);
      if (!it) this.add(p);
      else if (JSON.stringify(it.p) !== JSON.stringify(p)) {
        const charmChanged = it.p.charmId !== p.charmId;
        const moved = it.p.anchorId !== p.anchorId || it.p.position.some((v, i) => Math.abs(v - p.position[i]) > 1e-6);
        // Moved by a control (not dragged there): slide over from where it's shown.
        const from = moved && it.model && !this.reducedMotion ? { at: it.pivot.position.toArray() as Vec3, theta: it.facing.rotation.y } : null;
        it.p = p;
        if (charmChanged) this.attachModel(it);
        else this.layout(it);
        if (from) this.glideFrom(it, from.at, from.theta);
      }
    }
    this.syncLoops(false);
    this.invalidate();
  }

  /** Give one charm (or all) a nudge, e.g. when it's hooked on or tapped. */
  nudge(key?: string, strength = 1) {
    if (this.reducedMotion) return;
    for (const [k, it] of this.items) {
      if (key && k !== key) continue;
      kick(it.state, 1.4 * strength, (Math.random() - 0.5) * 2.4 * strength);
    }
    this.invalidate();
  }

  /** The equip moment: the charm pops in and swings. */
  pop(key: string) {
    const it = this.items.get(key);
    if (!it || this.reducedMotion) return;
    it.popT = 0;
    kick(it.state, 1.6, (Math.random() - 0.5) * 3);
    this.invalidate();
  }

  /** Mark one charm as selected (or none): a halo ring just behind its body. */
  select(key: string | null) {
    this.selectedKey = key;
    this.marker.removeFromParent();
    const it = key ? this.items.get(key) : undefined;
    this.marker.visible = !!it;
    if (it) {
      it.swingG.add(this.marker);
      this.placeMarker(it);
    }
    this.invalidate();
  }

  private placeMarker(it: Item) {
    const s = this.cm * it.p.scale;
    const body = it.proto?.bodyRadius ?? 1;
    const depth = it.proto?.depth ?? 0.6;
    // Round the body, always facing the camera; its centre is clear so it never covers the charm.
    this.marker.position.set(0, -it.length * 0.62, 0);
    this.marker.scale.setScalar(Math.max(body, depth) * 3.1 * s);
  }

  /**
   * Show where charms can hook on while dragging: every anchor faintly, the
   * one it would snap to brightly. `undefined` hides them.
   */
  showGuides(target: string | null | undefined, rebuild = false) {
    if (target === this.guideFor && !rebuild) return;
    this.guideFor = target;
    for (const m of this.guideGroup.children as Mesh[]) m.geometry.dispose();
    this.guideGroup.clear();
    if (target !== undefined) {
      for (const a of this.anchorList) {
        const mat = a.id === target ? this.guideHot : this.guideMat;
        const m =
          a.kind === "ring"
            ? new Mesh(new TorusGeometry(a.r, (a.id === target ? 0.16 : 0.1) * this.cm, 6, 80), mat)
            : new Mesh(new SphereGeometry((a.id === target ? 0.5 : 0.35) * this.cm, 16, 12), mat);
        if (a.kind === "ring") {
          m.rotation.x = Math.PI / 2;
          m.position.y = a.y;
        } else m.position.set(...a.at);
        m.renderOrder = 4;
        this.guideGroup.add(m);
      }
    }
    this.invalidate();
  }

  /** Move a charm while it's being dragged (committed later through `set`). */
  moveLive(key: string, anchorId: AnchorId, position: Vec3) {
    const it = this.items.get(key);
    if (!it) return;
    it.glide = null;
    it.p = { ...it.p, anchorId, position };
    this.layout(it);
    this.syncLoops(false);
    this.invalidate();
  }

  /** The placement as currently shown (after a live move). */
  placementOf(key: string): Placement | undefined {
    return this.items.get(key)?.p;
  }

  /**
   * Advance the hanging motion. `spin` is the bottle's angular velocity about
   * its axis (rad/s) and `spinAccel` its change; turning the bottle swings the
   * charms. Returns true while any charm is still moving.
   */
  update(dt: number, spin: number, spinAccel: number): boolean {
    if (this.reducedMotion) return false;
    let moving = false;
    if (this.leaving.length && this.stepLeaving(dt)) moving = true;
    for (const it of this.items.values()) {
      if (!it.model) continue;
      if (it.glide) {
        it.glide.t += dt;
        this.placePivot(it);
        if (it.glide.t >= it.glide.dur) {
          it.glide = null;
          this.placePivot(it);
        }
        moving = true;
      }
      if (it.popT !== null) {
        it.popT += dt;
        const t = it.popT;
        // A springy overshoot from small to full size.
        const f = t >= 0.9 ? 1 : 1 - 0.55 * Math.exp(-7 * t) * Math.cos(15 * t);
        it.model.scale.setScalar(this.cm * it.p.scale * f);
        if (t >= 0.9) it.popT = null;
        moving = true;
      }
      const g = it.p.swing ?? 1;
      if (g <= 0) continue;
      // The charm sits at this distance from the axis (its hook, or where it drapes).
      const r = it.hookR + Math.sin(it.state.out) * it.length * 0.6;
      const L = Math.max(0.03, it.length);
      // Lagging behind the turn (sideways), flung outward by it (centrifugal).
      const pushSide = (-spinAccel * r * 1.1 * g) / L;
      const pushOut = (spin * spin * r * 0.5 * g) / L;
      if (step(it.state, it.params, dt, pushOut, pushSide)) moving = true;
      this.pose(it, dt);
    }
    return moving;
  }

  /** The charm (placement key) under a pointer ray's first hit, if any. */
  keyOf(object: Object3D | null): string | null {
    let o: Object3D | null = object;
    while (o && o !== this.group) {
      if (o.userData.charmKey) return o.userData.charmKey as string;
      o = o.parent;
    }
    return null;
  }

  dispose() {
    for (const [key, it] of this.items) this.remove(key, it, false);
    for (const it of this.leaving) this.group.remove(it.pivot);
    this.leaving = [];
    for (const m of this.loops.values()) m.geometry.dispose();
    this.loops.clear();
    this.showGuides(undefined);
    this.marker.material.map?.dispose();
    this.marker.material.dispose();
    this.guideMat.dispose();
    this.guideHot.dispose();
    this.cordGeo.dispose();
    this.cordMat.dispose();
  }

  // ── internals ──────────────────────────────────────────────────────────

  private add(p: Placement) {
    const pivot = new Group();
    const facing = new Group();
    const swingG = new Group();
    const pose = new Group();
    pivot.add(facing);
    facing.add(swingG);
    swingG.add(pose);
    pivot.userData.charmKey = p.key;
    pivot.visible = false;
    const it: Item = {
      p,
      pivot,
      facing,
      swingG,
      pose,
      model: null,
      proto: null,
      params: { omega: 6, zeta: 0.14, minOut: 0, maxSide: 0.7 },
      state: { out: 0, side: 0, vOut: 0, vSide: 0 },
      length: 0.1,
      hookR: 0,
      star: null,
      popT: null,
      tether: null,
      hook: [0, 0, 0],
      theta: 0,
      glide: null,
      outT: null,
    };
    this.items.set(p.key, it);
    this.group.add(pivot);
    this.attachModel(it);
  }

  private attachModel(it: Item) {
    const def = charmById(it.p.charmId);
    if (!def) return;
    const want = it.p.charmId;
    const place = (proto: CharmProto) => {
      if (this.items.get(it.p.key) !== it || it.p.charmId !== want) return;
      if (it.model) it.pose.remove(it.model);
      it.proto = proto;
      it.model = this.lib.instance(proto);
      it.star = it.model.getObjectByName("star") ?? null;
      it.pose.add(it.model);
      this.layout(it);
      this.invalidate();
    };
    const ready = this.lib.peek(def.id);
    if (ready) place(ready);
    // A viewer closed while a charm was still loading isn't a failure worth reporting.
    else this.lib.load(def).then(place, (e) => this.lib.isDisposed || console.warn("[minums] charm failed to load", def.id, e));
  }

  /** Position everything from the placement and the current bottle. */
  private layout(it: Item) {
    const anchor = this.anchorList.find((a) => a.id === it.p.anchorId) ?? this.anchorList[0];
    it.pivot.visible = this.hasBottle && !!anchor;
    if (!anchor) return;
    const clip = snap(anchor, it.p.position);
    const theta = anchor.kind === "point" && Math.hypot(clip[0], clip[2]) < 1e-3 ? azimuthOf(it.p.position) : azimuthOf(clip);
    // A point over the lid (a carry loop): the cord runs over the lid's edge
    // and the charm hangs from there, rather than lying on top of the cap.
    const rim = this.anchorList.find((a) => a.id === "lid_anchor");
    const drapes = anchor.kind === "point" && rim?.kind === "ring" && clip[1] > rim.y && Math.hypot(clip[0], clip[2]) < rim.r;
    const hook = drapes && rim ? hookOn(rim, theta) : clip;
    this.setTether(it, drapes ? clip : null, hook);
    it.hook = hook;
    it.theta = theta;
    this.placePivot(it);
    const [rx, twist, rz] = it.p.rotation;
    it.pose.rotation.set(rx, twist, rz);
    const s = this.cm * it.p.scale;
    if (it.model) it.model.scale.setScalar(it.popT === null ? s : s * 0.45);

    const proto = it.proto;
    it.length = (proto?.length ?? 3) * s;
    it.hookR = Math.hypot(hook[0], hook[2]);
    if (this.selectedKey === it.p.key) this.placeMarker(it);
    const minOut = clearanceTilt(this.outline, hook, it.length, (proto?.depth ?? 0.7) * s);
    it.params = { omega: omegaFor(it.length), zeta: 0.11, minOut, maxSide: 0.75 };
    if (it.state.out < minOut) it.state.out = minOut;
    if (this.reducedMotion) it.state = rest(it.params);
    this.pose(it, 0);
  }

  /** Apply the swing angles (and the star's own lagging sway on Moonlight). */
  private pose(it: Item, dt: number) {
    // Rotating −Y (hanging) toward +Z (outward) is a negative turn about X.
    it.swingG.rotation.set(-it.state.out, 0, it.state.side);
    if (it.star && dt > 0) {
      // Secondary motion: the star trails its moon a little.
      const target = -it.state.vSide * 0.12;
      it.star.rotation.z += (target - it.star.rotation.z) * Math.min(1, dt * 10);
    }
  }

  /** A cord round the bottle at each ring anchor something hangs from (not the lid clip). */
  private syncLoops(rebuild: boolean) {
    // A charm on its way off still hangs from its cord until it's gone.
    const used = new Set([...this.items.values(), ...this.leaving].map((it) => it.p.anchorId));
    for (const [id, m] of this.loops) {
      if (rebuild || !used.has(id as AnchorId)) {
        this.group.remove(m);
        m.geometry.dispose();
        this.loops.delete(id);
      }
    }
    for (const a of this.anchorList) {
      if (a.kind !== "ring" || a.id === "lid_anchor" || !used.has(a.id) || this.loops.has(a.id)) continue;
      const m = new Mesh(new TorusGeometry(a.r, 0.09 * this.cm, 6, 72), this.cordMat);
      m.rotation.x = Math.PI / 2;
      m.position.y = a.y;
      this.loops.set(a.id, m);
      this.group.add(m);
    }
  }

  private setTether(it: Item, from: Vec3 | null, to: Vec3) {
    if (!from) {
      if (it.tether) it.pivot.remove(it.tether);
      it.tether = null;
      return;
    }
    if (!it.tether) {
      it.tether = new Mesh(this.cordGeo, this.cordMat);
      it.pivot.add(it.tether);
    }
    // In the pivot's frame (at `to`), from the origin back up to `from`.
    const d = new Vector3(from[0] - to[0], from[1] - to[1], from[2] - to[2]);
    const len = d.length();
    it.tether.scale.set(0.12 * this.cm, len, 0.12 * this.cm);
    it.tether.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), d.normalize());
  }

  /** Put the pivot where the charm hangs, or partway along its glide there. */
  private placePivot(it: Item) {
    const g = it.glide;
    if (!g) {
      it.pivot.position.set(...it.hook);
      it.facing.rotation.y = it.theta;
      return;
    }
    // Round the bottle (not through it): interpolate radius, angle and height.
    const e = easeOut(Math.min(1, g.t / g.dur));
    const r0 = Math.hypot(g.from[0], g.from[2]);
    const r1 = Math.hypot(it.hook[0], it.hook[2]);
    const a0 = r0 > 1e-4 ? Math.atan2(g.from[0], g.from[2]) : it.theta;
    const a1 = r1 > 1e-4 ? Math.atan2(it.hook[0], it.hook[2]) : a0;
    const a = a0 + turn(a0, a1) * e;
    const r = r0 + (r1 - r0) * e;
    it.pivot.position.set(Math.sin(a) * r, g.from[1] + (it.hook[1] - g.from[1]) * e, Math.cos(a) * r);
    it.facing.rotation.y = g.fromTheta + turn(g.fromTheta, it.theta) * e;
  }

  /** Slide from where the charm was shown to its new spot, swinging as it goes. */
  private glideFrom(it: Item, from: Vec3, fromTheta: number) {
    const dAngle = turn(fromTheta, it.theta);
    const dist = Math.hypot(from[0] - it.hook[0], from[1] - it.hook[1], from[2] - it.hook[2]);
    if (dist < 1e-4 && Math.abs(dAngle) < 1e-3) return;
    it.glide = { from, fromTheta, t: 0, dur: Math.min(0.5, 0.2 + dist * 1.5) };
    this.placePivot(it);
    // It lags behind the way it's going (and lifts a little with a jump in height).
    const side = Math.max(-1.6, Math.min(1.6, -Math.sign(dAngle) * (Math.abs(dAngle) * 2 + dist * 6)));
    kick(it.state, Math.min(1.2, dist * 8), side);
    this.invalidate();
  }

  /** Taken off: lift and shrink away, then let go. Returns true while any are leaving. */
  private stepLeaving(dt: number): boolean {
    let gone = false;
    for (const it of this.leaving) {
      it.outT = (it.outT ?? 0) + dt;
      const u = Math.min(1, it.outT / LEAVE_S);
      // A small lift first, then down to nothing.
      const f = u < 0.25 ? 1 + 0.12 * (u / 0.25) : 1.12 * (1 - (u - 0.25) / 0.75) ** 2;
      it.model?.scale.setScalar(this.cm * it.p.scale * Math.max(f, 1e-4));
      step(it.state, it.params, dt);
      this.pose(it, dt);
      if (u >= 1) gone = true;
    }
    if (gone) {
      for (const it of this.leaving.filter((x) => (x.outT ?? 0) >= LEAVE_S)) this.group.remove(it.pivot);
      this.leaving = this.leaving.filter((x) => (x.outT ?? 0) < LEAVE_S);
      this.syncLoops(false);
    }
    return true;
  }

  private remove(key: string, it: Item, animate: boolean) {
    if (this.selectedKey === key) this.select(null);
    this.items.delete(key);
    if (!animate || this.reducedMotion || !it.model) {
      this.group.remove(it.pivot);
      return;
    }
    // Not clickable while it goes, and a little flick as it comes off.
    delete it.pivot.userData.charmKey;
    it.outT = 0;
    it.popT = null;
    it.glide = null;
    kick(it.state, 0.8, (Math.random() - 0.5) * 1.6);
    this.leaving.push(it);
    this.invalidate();
  }
}

/** A soft aqua ring with a clear middle, for the selection halo. */
function haloTexture(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 34, 64, 64, 63);
  grad.addColorStop(0, "rgba(85,221,242,0)");
  grad.addColorStop(0.45, "rgba(85,221,242,0.85)");
  grad.addColorStop(0.62, "rgba(85,221,242,0.35)");
  grad.addColorStop(1, "rgba(85,221,242,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}
