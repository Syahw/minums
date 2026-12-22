// BottleScene: one WebGL renderer, camera, lights and controls around a
// `BottleModel` plus its procedural water.
//
// Rendering is strictly on demand. A frame is drawn only when something
// changed (input, resize, a new model, a fill change) and the loop keeps going
// only while the controls are damping, the turntable is on, or the water is
// still moving. A settled scene costs no CPU or GPU at all. Hidden documents
// and off-screen canvases never render.

import {
  NeutralToneMapping,
  Group,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  type Material,
  type Texture,
  DirectionalLight,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { type BottleMood, NO_MOOD } from "../lib/mood";
import type { PetState } from "../lib/pet";
import { CharmEditor, type EditorEvents } from "../charms/editor";
import { CharmLibrary } from "../charms/library";
import { CharmManager, type Placement } from "../charms/manager";
import { EMPTY_LOOK, type Look } from "../look/look";
import { Atmosphere } from "./atmosphere";
import { Ground } from "./ground";
import { applyLook, clearLook } from "./look";
import { setSeeThrough } from "./materials";
import type { BottleModel } from "./model";
import { Party } from "./party";
import { radiusAt, top } from "./profile";
import { StickerEditor, type StickerEvents } from "./stickerEditor";
import { StickerLayer } from "./stickers";
import { studioEnvironment } from "./studioLight";
import { WaterVolume, type WaterSound } from "./water";

export interface SceneOptions {
  /** Orbit, zoom and tap-to-swirl. */
  interactive?: boolean;
  /** Allow panning (right drag / two-finger drag). */
  pan?: boolean;
  autoRotate?: boolean;
  reducedMotion?: boolean;
  /** On a scrolling page (the website): wheel and vertical swipes scroll it, so no zoom. */
  embedded?: boolean;
  /** Strength of the shadow on the table (1). Pale pages want less. */
  shadow?: number;
  /** Cap on device pixel ratio (2 is plenty; 1 for tiny widgets). */
  maxPixelRatio?: number;
  /** Draw at exactly this pixel ratio instead (exports). */
  pixelRatio?: number;
  /** Leave room round the bottle: its size (1 fills the view) and how far down it sits (share of the height). */
  framing?: { size: number; down: number };
  /** Told about the water's sounds. */
  onSound?: WaterSound;
  /** Called with the canvas right after every frame. */
  onFrame?: (canvas: HTMLCanvasElement) => void;
}

export function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}

const FOV = 26;
const TARGET_Y = 0.5;
/** How far the bottle tips to pour (rad). */
const TIP = 0.34;
/** A companion or fizz carries on this long after the last interaction, then rests (ms). */
const AWAKE_MS = 60_000;
/** Frame spacing while only that is moving (ms). */
const AMBIENT_MS = 30;

/** What's in the bottle. */
export interface Contents {
  type: string;
  ice: boolean;
}

export class BottleScene {
  readonly canvas: HTMLCanvasElement;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FOV, 1, 0.1, 50);
  private readonly controls: OrbitControls;
  private readonly envTexture: Texture;
  private readonly ground = new Ground();
  private readonly party = new Party();
  private readonly air: Atmosphere;
  private mood: BottleMood = NO_MOOD;
  /** Lights that follow the camera round the bottle, with the environment. */
  private readonly rig = new Group();
  private model: BottleModel | null = null;
  private water: WaterVolume | null = null;
  private seeThrough = true;
  /** The look on the bottle, and what it makes of the shell (see `applyLook`). */
  private look: Look = EMPTY_LOOK;
  private shell: Material[] = [];
  private isOpaque = false;
  readonly stickers: StickerLayer;
  private stickerEditor: StickerEditor | null = null;
  private autoRotate: boolean;
  private contents: Contents = { type: "water", ice: false };
  private pet: PetState | null = null;
  private pouring = false;
  /** Current tip of the bottle (rad) and its speed. */
  private lean = 0;
  private leanVel = 0;
  private activeAt = 0;
  /** The last frame moved only by itself, so the next can wait a little. */
  private ambient = false;
  private raf = 0;
  private last = 0;
  private visible = true;
  private disposed = false;
  private lastAzimuth = 0;
  private lastPolar = 0;
  /** Smoothed camera speeds (rad/s), which the water feels. */
  private turn = 0;
  private tip = 0;
  /** The bottle's spin as seen by its charms (rad/s), from the camera orbit. */
  private spin = 0;
  private readonly charmLib = new CharmLibrary();
  readonly charms: CharmManager;
  private editor: CharmEditor | null = null;
  private fitDistance = 3;
  /** The camera has been placed once; later model swaps keep the user's angle. */
  private framed = false;
  private readonly cleanups: (() => void)[] = [];

  constructor(
    private readonly host: HTMLElement,
    private readonly opts: SceneOptions = {},
  ) {
    this.autoRotate = !!opts.autoRotate;
    this.charms = new CharmManager(this.charmLib, !!opts.reducedMotion, () => this.invalidate());
    this.scene.add(this.charms.group);
    this.stickers = new StickerLayer(() => this.invalidate());
    this.scene.add(this.stickers.group);
    this.air = new Atmosphere(!!opts.reducedMotion);
    this.scene.add(this.party.group, this.air.group);
    // At 2× and above the pixels are already fine enough; 4× multisampled
    // colour and depth buffers would more than double the canvas's GPU memory.
    // A small canvas (the dashboard's) can afford them, and needs them more.
    const dpr = this.pixelRatio();
    const small = host.clientWidth * host.clientHeight < 90_000;
    this.renderer = new WebGLRenderer({ antialias: dpr < 2 || small || !!opts.embedded || !!opts.pixelRatio, alpha: true, powerPreference: "low-power" });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.localClippingEnabled = true;
    this.canvas = this.renderer.domElement;
    this.canvas.style.display = "block";
    this.canvas.style.width = "100%";
    this.canvas.style.height = "100%";
    this.canvas.style.touchAction = "none";
    host.appendChild(this.canvas);

    // Image-based lighting from a procedural photo studio: shaped reflections
    // on steel and glass without shipping an HDR file.
    this.envTexture = studioEnvironment(this.renderer);
    this.scene.environment = this.envTexture;

    const key = new DirectionalLight(0xfffaf2, 1.5);
    key.position.set(-2.8, 3.6, 2.6);
    const rim = new DirectionalLight(0x9fdcff, 1.1);
    rim.position.set(3, 2, -2.5);
    this.rig.add(key, key.target, rim, rim.target);
    this.scene.add(this.rig, this.ground.mesh);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enabled = opts.interactive !== false;
    this.controls.enableDamping = !opts.reducedMotion;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = !!opts.pan;
    this.controls.screenSpacePanning = true;
    this.controls.rotateSpeed = 0.8;
    this.controls.zoomSpeed = 0.8;
    this.controls.minPolarAngle = 0.25;
    this.controls.maxPolarAngle = Math.PI * 0.62;
    this.controls.autoRotateSpeed = 1.6;
    if (opts.embedded) {
      this.controls.enableZoom = false;
      // Set again here because OrbitControls claims every touch gesture.
      this.canvas.style.touchAction = "pan-y";
    }
    this.controls.autoRotate = this.autoRotate && !opts.reducedMotion;
    this.controls.addEventListener("change", this.invalidate);
    this.controls.addEventListener("start", this.invalidate);

    this.listen();
    this.resize();
  }

  // ── public API ──────────────────────────────────────────────────────────

  /** Swap the displayed bottle. The previous model is disposed. */
  setModel(model: BottleModel, fill: number) {
    this.clearModel();
    this.model = model;
    this.scene.add(model.root);
    this.water = new WaterVolume(model.cavity, !!this.opts.reducedMotion);
    this.water.setFill(fill, false);
    this.water.setContents(this.contents.type, this.contents.ice, false);
    this.water.setPet(this.pet);
    this.water.onSound = this.opts.onSound ?? null;
    this.water.setMood(this.mood);
    this.wake();
    this.scene.add(this.water.group);
    this.restyle();
    this.stickers.setBottle(model.root, model.radius, model.heightCm);
    this.charms.setBottle(model.outline, model.anchorHints, model.heightCm);
    this.ground.setBottle(radiusAt(model.outline, 0.03), this.water);
    this.lightGround();
    this.frame(false);
    this.invalidate();
  }

  /** Something happened: things that move by themselves carry on for a while. */
  private wake = () => {
    this.activeAt = performance.now();
    this.ambient = false;
    this.invalidate();
  };

  /** Remove (and dispose) the current bottle, e.g. after a failed load. */
  clear() {
    this.clearModel();
    this.invalidate();
  }

  /** Change what's in the bottle. Kept across model changes. */
  setContents(c: Contents) {
    this.contents = c;
    this.water?.setContents(c.type, c.ice);
    this.wake();
  }

  /** Who lives in the bottle. Kept across model changes. */
  setPet(pet: PetState | null) {
    this.pet = pet;
    this.water?.setPet(pet);
    this.wake();
  }

  /** The companion celebrates: loops `times` times. */
  cheer(times = 1) {
    this.water?.cheer(times);
    this.wake();
  }

  /**
   * The goal is reached: the bottle overflows, with confetti (leave that out
   * where the canvas is too small for it), and its companion celebrates.
   */
  celebrate(confetti = true) {
    this.cheer(3);
    const model = this.model;
    if (!model || !this.water || this.opts.reducedMotion) return;
    this.water.overflow();
    this.party.burst(top(model.cavity), (y) => radiusAt(model.outline, y), this.water.uniforms.uGlint.value, confetti);
  }

  /** What the day makes of the water and the air around it. */
  setMood(mood: BottleMood) {
    this.mood = mood;
    this.water?.setMood(mood);
    this.air.set(mood);
    this.wake();
  }

  /** Tip the bottle while pouring from it. */
  setPouring(on: boolean) {
    this.pouring = on && !this.opts.reducedMotion;
    this.wake();
  }

  setFill(fraction: number, animate = true) {
    this.water?.setFill(fraction, animate, this.pouring);
    this.wake();
  }

  setSeeThrough(on: boolean) {
    this.seeThrough = on;
    if (this.model) setSeeThrough(this.shell, this.isOpaque && on);
    this.lightGround();
    this.invalidate();
  }

  /** Recolour, refinish and sticker the bottle. Kept across model changes. */
  setLook(look: Look) {
    const partsChanged = JSON.stringify(look.parts) !== JSON.stringify(this.look.parts);
    this.look = look;
    if (this.model && partsChanged) this.restyle();
    this.stickers.set(look.stickers);
    this.invalidate();
  }

  /** Whether the bottle (as styled) hides its water, so see-through mode applies. */
  get opaque(): boolean {
    return this.isOpaque;
  }

  /** Turn on sticker editing (select and drag). Calling it again updates the handlers. */
  editStickers(events: StickerEvents) {
    if (this.stickerEditor) this.stickerEditor.setEvents(events);
    else this.stickerEditor = new StickerEditor({ camera: this.camera, canvas: this.canvas, controls: this.controls, stickers: this.stickers }, events);
  }

  stopEditingStickers() {
    this.stickerEditor?.dispose();
    this.stickerEditor = null;
    this.stickers.select(null);
  }

  setAutoRotate(on: boolean) {
    this.autoRotate = on;
    this.controls.autoRotate = on && !this.opts.reducedMotion;
    this.invalidate();
  }

  /** Turn steadily at one turn per `seconds` (null stops), even with reduced motion: only for making a clip. */
  turnFor(seconds: number | null) {
    this.controls.autoRotateSpeed = seconds ? 60 / seconds : 1.6;
    this.controls.autoRotate = seconds ? true : this.autoRotate && !this.opts.reducedMotion;
    this.invalidate();
  }

  /** Show exactly these charms on the bottle. */
  setCharms(placements: Placement[]) {
    this.charms.set(placements);
  }

  /**
   * Turn on charm editing (select, drag, drop, add points). Calling it again
   * just updates the handlers.
   */
  editCharms(events: EditorEvents): CharmEditor {
    if (this.editor) this.editor.setEvents(events);
    else
      this.editor = new CharmEditor(
        {
          camera: this.camera,
          canvas: this.canvas,
          controls: this.controls,
          charms: this.charms,
          bottle: () => this.model?.root ?? null,
          invalidate: this.invalidate,
        },
        events,
      );
    return this.editor;
  }

  stopEditingCharms() {
    this.editor?.dispose();
    this.editor = null;
    this.charms.select(null);
  }

  /** The angle round the bottle that faces the camera. */
  facing(): number {
    return this.controls.getAzimuthalAngle();
  }

  /** Give the water a little swirl (tap feedback). */
  swirl(strength = 0.7) {
    this.water?.disturb(strength);
    this.invalidate();
  }

  /** Frame the bottle again from the default angle. */
  resetView() {
    this.frame(true);
    this.invalidate();
  }

  /** Draw another frame. */
  redraw() {
    this.invalidate();
  }

  /** A PNG data URL of the current view (for thumbnails). */
  capture(): string {
    this.renderer.render(this.scene, this.camera);
    return this.canvas.toDataURL("image/png");
  }

  /** Debug snapshot of camera and liquid state (dev tooling and tests). */
  debugState() {
    return {
      camera: this.camera.position.toArray().map((v) => +v.toFixed(3)),
      target: this.controls.target.toArray(),
      polar: +this.controls.getPolarAngle().toFixed(3),
      azimuth: +this.controls.getAzimuthalAngle().toFixed(3),
      water: this.water?.debugState() ?? null,
      looping: this.raf !== 0,
      lean: +this.lean.toFixed(3),
      children: this.model?.root.children.length ?? 0,
    };
  }

  /** Approximate GPU memory in use, for the info panel. */
  memoryInfo() {
    return { ...this.renderer.info.memory, programs: this.renderer.info.programs?.length ?? 0 };
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.cleanups.forEach((f) => f());
    this.stopEditingCharms();
    this.controls.dispose();
    this.clearModel();
    this.stopEditingStickers();
    this.stickers.dispose();
    this.charms.dispose();
    this.charmLib.dispose();
    this.ground.dispose();
    this.party.dispose();
    this.air.dispose();
    this.envTexture.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }

  // ── internals ───────────────────────────────────────────────────────────

  /** Apply the look's parts to the model and redo see-through for the new shell. */
  private restyle() {
    const model = this.model;
    if (!model) return;
    // Put the current shell back as it was before its materials are swapped.
    setSeeThrough(this.shell, false);
    const r = applyLook(model, this.look);
    this.shell = r.shell;
    this.isOpaque = r.opaque;
    setSeeThrough(this.shell, this.isOpaque && this.seeThrough);
    this.lightGround();
  }

  /**
   * Tip the bottle to pour. The camera rolls instead of the bottle, which looks
   * the same and leaves charms, stickers and picking alone; the water feels
   * gravity turn and stays level on screen.
   */
  private leanBottle(dt: number, az: number): boolean {
    const target = this.pouring ? TIP : 0;
    const w = 7.5; // critically damped
    this.leanVel += (w * w * (target - this.lean) - 2 * w * this.leanVel) * dt;
    this.lean += this.leanVel * dt;
    if (Math.abs(target - this.lean) < 1e-4 && Math.abs(this.leanVel) < 1e-3) {
      this.lean = target;
      this.leanVel = 0;
    }
    this.ground.setFade((1 - this.lean / TIP) * (this.opts.shadow ?? 1));
    if (this.lean === 0) return false;
    // OrbitControls has just aimed the camera afresh, so this doesn't add up.
    this.camera.rotateZ(this.lean);
    const pull = -Math.tan(this.lean);
    this.water?.accelerate(Math.cos(az) * pull, -Math.sin(az) * pull);
    return true;
  }

  /** Light only reaches the table through a bottle that is really clear. */
  private lightGround() {
    this.ground.setClear(!this.isOpaque);
  }

  /**
   * Turning the camera reads as handling the bottle, so the water feels it:
   * inertia throws it sideways as a spin starts and back as it stops.
   */
  private feelMotion(dAz: number, dPolar: number, az: number, dt: number) {
    const k = Math.min(1, dt * 18); // smooths uneven pointer events
    const spin = this.turn + (dAz / dt - this.turn) * k;
    const tip = this.tip + (dPolar / dt - this.tip) * k;
    const clamp = (v: number) => Math.max(-0.3, Math.min(0.3, v));
    const side = clamp(((spin - this.turn) / dt) * 0.011);
    const away = clamp(((tip - this.tip) / dt) * 0.014);
    this.turn = spin;
    this.tip = tip;
    if (Math.abs(side) + Math.abs(away) < 1e-4) return;
    const c = Math.cos(az);
    const s = Math.sin(az);
    this.water?.accelerate(c * side + s * away, -s * side + c * away);
  }

  private clearModel() {
    this.ground.setBottle(0, null);
    if (this.model) {
      setSeeThrough(this.shell, false);
      this.shell = [];
      this.isOpaque = false;
      this.stickers.setBottle(null);
      clearLook(this.model);
      this.scene.remove(this.model.root);
      this.model.dispose();
      this.model = null;
    }
    if (this.water) {
      this.scene.remove(this.water.group);
      this.water.dispose();
      this.water = null;
    }
  }

  /** Fit the camera to the bottle and current aspect ratio. */
  private frame(reset: boolean) {
    const r = this.model?.radius ?? 0.2;
    const aspect = this.camera.aspect || 1;
    const halfV = 0.62;
    const halfH = Math.max(r * 1.6, 0.2);
    const t = Math.tan(((FOV / 2) * Math.PI) / 180);
    this.fitDistance = Math.max(halfV, halfH / aspect) / t / (this.opts.framing?.size ?? 1);
    this.controls.minDistance = this.fitDistance * 0.4;
    this.controls.maxDistance = this.fitDistance * 2.2;
    this.controls.target.set(0, TARGET_Y, 0);
    if (!reset && this.framed) {
      // Keep the user's angle when only the model changes.
      const dir = this.camera.position.clone().sub(this.controls.target);
      this.camera.position.copy(this.controls.target).add(dir.setLength(this.fitDistance));
      this.camera.updateProjectionMatrix();
      this.controls.update();
      this.lastAzimuth = this.controls.getAzimuthalAngle();
    this.lastPolar = this.controls.getPolarAngle();
      return;
    }
    this.framed = true;
    const polar = 1.28;
    const az = 0.55;
    this.camera.position.set(
      Math.sin(polar) * Math.sin(az) * this.fitDistance,
      TARGET_Y + Math.cos(polar) * this.fitDistance,
      Math.sin(polar) * Math.cos(az) * this.fitDistance,
    );
    this.camera.updateProjectionMatrix();
    this.controls.update();
    // Programmatic camera moves must not read as the user spinning the bottle.
    this.lastAzimuth = this.controls.getAzimuthalAngle();
    this.lastPolar = this.controls.getPolarAngle();
  }

  private pixelRatio = () => this.opts.pixelRatio ?? Math.min(window.devicePixelRatio || 1, this.opts.maxPixelRatio ?? 2);

  private resize = () => {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    if (this.opts.framing) this.camera.setViewOffset(w, h, 0, -this.opts.framing.down * h, w, h);
    this.camera.updateProjectionMatrix();
    if (this.framed) this.frame(false);
    this.invalidate();
  };

  private listen() {
    const ro = new ResizeObserver(this.resize);
    ro.observe(this.host);
    this.cleanups.push(() => ro.disconnect());

    const io = new IntersectionObserver(([e]) => {
      this.visible = e.isIntersecting && !document.hidden;
      if (this.visible) this.wake();
    });
    io.observe(this.host);
    this.cleanups.push(() => io.disconnect());

    const onVis = () => {
      this.visible = !document.hidden;
      if (this.visible) this.wake();
      else {
        cancelAnimationFrame(this.raf);
        this.raf = 0;
        this.last = 0;
      }
    };
    document.addEventListener("visibilitychange", onVis);
    this.cleanups.push(() => document.removeEventListener("visibilitychange", onVis));

    // A click without a drag swirls the water.
    let down: { x: number; y: number } | null = null;
    // Moving over the bottle wakes whoever lives in it.
    const pm = () => {
      if (this.water?.alive || this.air.alive) this.wake();
    };
    this.canvas.addEventListener("pointermove", pm);
    this.cleanups.push(() => this.canvas.removeEventListener("pointermove", pm));
    const pd = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY });
    const pu = (e: PointerEvent) => {
      // Not while editing charms: there a click selects.
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 4 && this.controls.enabled && !this.editor) this.swirl(0.55);
      down = null;
    };
    this.canvas.addEventListener("pointerdown", pd);
    this.canvas.addEventListener("pointerup", pu);
    this.cleanups.push(() => {
      this.canvas.removeEventListener("pointerdown", pd);
      this.canvas.removeEventListener("pointerup", pu);
    });

    const lost = (e: Event) => e.preventDefault();
    this.canvas.addEventListener("webglcontextlost", lost);
    this.cleanups.push(() => this.canvas.removeEventListener("webglcontextlost", lost));
  }

  private invalidate = () => {
    if (!this.raf && !this.disposed && this.visible) this.raf = requestAnimationFrame(this.tick);
  };

  private tick = (now: number) => {
    this.raf = 0;
    // Nothing but a companion or fizz: half the frames will do.
    if (this.ambient && this.last && now - this.last < AMBIENT_MS) return this.invalidate();
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 1 / 60;
    this.last = now;

    const moving = this.controls.update(dt);
    const az = this.controls.getAzimuthalAngle();
    let dAz = az - this.lastAzimuth;
    if (dAz > Math.PI) dAz -= Math.PI * 2;
    if (dAz < -Math.PI) dAz += Math.PI * 2;
    this.lastAzimuth = az;
    const polar = this.controls.getPolarAngle();
    if (this.controls.autoRotate) this.turn = this.tip = 0;
    else this.feelMotion(dAz, polar - this.lastPolar, az, dt);
    this.lastPolar = polar;
    // The studio stays with the camera.
    this.rig.rotation.y = az;
    this.scene.environmentRotation.y = az;
    this.ground.mesh.rotation.y = az;
    this.water?.setAzimuth(az);
    const tipping = this.leanBottle(dt, az);
    const awake = (!!this.water?.alive || this.air.alive) && now - this.activeAt < AWAKE_MS;
    const wet = this.water?.update(dt, awake) ?? false;
    // Charms feel the bottle turn the opposite way to the camera's orbit.
    const spin = -dAz / dt;
    const spinAccel = (spin - this.spin) / dt;
    this.spin = spin;
    const swinging = this.charms.update(dt, spin, spinAccel);
    const partying = this.party.update(dt);
    const fading = this.air.update(dt, awake, this.camera);
    this.renderer.render(this.scene, this.camera);
    this.opts.onFrame?.(this.canvas);

    const busy = partying || fading || moving || wet || tipping || swinging || this.controls.autoRotate;
    this.ambient = !busy && awake;
    if (busy || awake) this.invalidate();
    else {
      this.last = 0;
      this.spin = this.turn = this.tip = 0;
    }
  };
}
