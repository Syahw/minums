// BottleScene: one WebGL renderer, camera, lights and controls around a
// `BottleModel` plus its procedural water.
//
// Rendering is strictly on demand. A frame is drawn only when something
// changed (input, resize, a new model, a fill change) and the loop keeps going
// only while the controls are damping, the turntable is on, or the water is
// still moving. A settled scene costs no CPU or GPU at all. Hidden documents
// and off-screen canvases never render.

import {
  ACESFilmicToneMapping,
  CanvasTexture,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  SRGBColorSpace,
  type Material,
  type Texture,
  DirectionalLight,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { CharmEditor, type EditorEvents } from "../charms/editor";
import { CharmLibrary } from "../charms/library";
import { CharmManager, type Placement } from "../charms/manager";
import { EMPTY_LOOK, type Look } from "../look/look";
import { applyLook, clearLook } from "./look";
import { setSeeThrough } from "./materials";
import type { BottleModel } from "./model";
import { StickerEditor, type StickerEvents } from "./stickerEditor";
import { StickerLayer } from "./stickers";
import { WaterVolume } from "./water";

export interface SceneOptions {
  /** Orbit, zoom and tap-to-swirl. */
  interactive?: boolean;
  /** Allow panning (right drag / two-finger drag). */
  pan?: boolean;
  autoRotate?: boolean;
  reducedMotion?: boolean;
  /** Cap on device pixel ratio (2 is plenty; 1 for tiny widgets). */
  maxPixelRatio?: number;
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

export class BottleScene {
  readonly canvas: HTMLCanvasElement;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FOV, 1, 0.01, 50);
  private readonly controls: OrbitControls;
  private readonly envTexture: Texture;
  private readonly shadow: Mesh<PlaneGeometry, MeshBasicMaterial>;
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
  private raf = 0;
  private last = 0;
  private visible = true;
  private disposed = false;
  private lastAzimuth = 0;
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
    // At 2× and above the pixels are already fine enough; 4× multisampled
    // colour and depth buffers would more than double the canvas's GPU memory.
    const dpr = Math.min(window.devicePixelRatio || 1, opts.maxPixelRatio ?? 2);
    this.renderer = new WebGLRenderer({ antialias: dpr < 2, alpha: true, powerPreference: "low-power" });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.localClippingEnabled = true;
    this.canvas = this.renderer.domElement;
    this.canvas.style.display = "block";
    this.canvas.style.width = "100%";
    this.canvas.style.height = "100%";
    this.canvas.style.touchAction = "none";
    host.appendChild(this.canvas);

    // Image-based lighting from a procedural studio room: realistic reflections
    // on steel and glass without shipping an HDR file.
    const pmrem = new PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.envTexture = pmrem.fromScene(room, 0.04).texture;
    room.traverse((o) => {
      if (o instanceof Mesh) {
        o.geometry.dispose();
        (o.material as MeshBasicMaterial).dispose();
      }
    });
    pmrem.dispose();
    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = 0.9;

    const key = new DirectionalLight(0xffffff, 1.4);
    key.position.set(2.5, 4, 3);
    const rim = new DirectionalLight(0x9fdcff, 0.9);
    rim.position.set(-3, 2, -2.5);
    this.scene.add(key, rim);

    // A soft contact shadow (a blurred disc texture), far cheaper than shadow maps.
    this.shadow = new Mesh(
      new PlaneGeometry(1, 1),
      new MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, opacity: 0.55 }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.001;
    this.scene.add(this.shadow);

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
    this.scene.add(this.water.group);
    this.restyle();
    this.stickers.setBottle(model.root, model.radius, model.heightCm);
    this.charms.setBottle(model.outline, model.anchorHints, model.heightCm);
    const s = model.radius * 3.4;
    this.shadow.scale.set(s, s, 1);
    this.shadow.visible = true;
    this.frame(false);
    this.invalidate();
  }

  /** Remove (and dispose) the current bottle, e.g. after a failed load. */
  clear() {
    this.clearModel();
    this.invalidate();
  }

  setFill(fraction: number, animate = true) {
    this.water?.setFill(fraction, animate);
    this.invalidate();
  }

  setSeeThrough(on: boolean) {
    this.seeThrough = on;
    if (this.model) setSeeThrough(this.shell, this.isOpaque && on);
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
    this.shadow.geometry.dispose();
    this.shadow.material.map?.dispose();
    this.shadow.material.dispose();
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
  }

  private clearModel() {
    this.shadow.visible = false;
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
    this.fitDistance = Math.max(halfV, halfH / aspect) / t;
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
  }

  private resize = () => {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.opts.maxPixelRatio ?? 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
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
      if (this.visible) this.invalidate();
    });
    io.observe(this.host);
    this.cleanups.push(() => io.disconnect());

    const onVis = () => {
      this.visible = !document.hidden;
      if (this.visible) this.invalidate();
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
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 1 / 60;
    this.last = now;

    const moving = this.controls.update(dt);
    // Spinning the bottle nudges the liquid sideways (it lags the walls).
    const az = this.controls.getAzimuthalAngle();
    let dAz = az - this.lastAzimuth;
    if (dAz > Math.PI) dAz -= Math.PI * 2;
    if (dAz < -Math.PI) dAz += Math.PI * 2;
    this.lastAzimuth = az;
    if (Math.abs(dAz) > 0.002 && !this.controls.autoRotate) {
      this.water?.push(Math.cos(az) * dAz * 0.6, -Math.sin(az) * dAz * 0.6);
    }
    const wet = this.water?.update(dt) ?? false;
    // Charms feel the bottle turn the opposite way to the camera's orbit.
    const spin = -dAz / dt;
    const spinAccel = (spin - this.spin) / dt;
    this.spin = spin;
    const swinging = this.charms.update(dt, spin, spinAccel);
    this.renderer.render(this.scene, this.camera);

    if (moving || wet || swinging || this.controls.autoRotate) this.invalidate();
    else {
      this.last = 0;
      this.spin = 0;
    }
  };
}

function shadowTexture(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, "rgba(0,0,0,0.55)");
  grad.addColorStop(0.45, "rgba(0,0,0,0.22)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}
