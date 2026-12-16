// 3D thumbnails for the charm collection: each charm rendered once, in the
// same studio light as the bottle, to a small transparent PNG. One offscreen
// renderer does them all in turn and is released once the queue is idle, so
// the collection costs no GPU memory while you browse it.

import {
  ACESFilmicToneMapping,
  Box3,
  DirectionalLight,
  Mesh,
  type MeshBasicMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { CharmDef } from "./catalog";
import { CharmLibrary } from "./library";

const SIZE = 224;
const cache = new Map<string, Promise<string>>();

interface Rig {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  lib: CharmLibrary;
  dispose(): void;
}
let rig: Rig | null = null;
let queue: Promise<unknown> = Promise.resolve();
let pending = 0;
let idleTimer = 0;

/** A PNG data URL of the charm, made on first request and cached. */
export function charmThumbnail(def: CharmDef): Promise<string> {
  let p = cache.get(def.id);
  if (!p) {
    pending++;
    window.clearTimeout(idleTimer);
    p = queue.then(() => render(def)).finally(() => {
      if (--pending === 0) idleTimer = window.setTimeout(release, 1500);
    });
    queue = p.catch(() => {});
    p.catch(() => cache.delete(def.id));
    cache.set(def.id, p);
  }
  return p;
}

async function render(def: CharmDef): Promise<string> {
  const r = (rig ??= makeRig());
  const proto = await r.lib.load(def);
  const model = r.lib.instance(proto);
  // Frame the body (hook at the top), seen a little from the side and above.
  model.updateMatrixWorld(true);
  const box = new Box3().setFromObject(model);
  const center = box.getCenter(new Vector3());
  const size = box.getSize(new Vector3());
  // The bounding sphere fits from any angle.
  const radius = size.length() * 0.5;
  const dist = (radius / Math.sin(((r.camera.fov / 2) * Math.PI) / 180)) * 0.92;
  const dir = new Vector3(0.42, 0.22, 1).normalize();
  r.camera.position.copy(center).addScaledVector(dir, dist);
  r.camera.near = dist / 20;
  r.camera.far = dist * 4;
  r.camera.lookAt(center);
  r.camera.updateProjectionMatrix();
  r.scene.add(model);
  r.renderer.render(r.scene, r.camera);
  const url = r.renderer.domElement.toDataURL("image/png");
  r.scene.remove(model);
  return url;
}

function makeRig(): Rig {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: "low-power" });
  renderer.setPixelRatio(1);
  renderer.setSize(SIZE, SIZE, false);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = pmrem.fromScene(room, 0.04).texture;
  room.traverse((o) => {
    if (o instanceof Mesh) {
      o.geometry.dispose();
      (o.material as MeshBasicMaterial).dispose();
    }
  });
  pmrem.dispose();
  scene.environment = env;
  scene.environmentIntensity = 0.9;
  const key = new DirectionalLight(0xffffff, 1.5);
  key.position.set(2.5, 4, 3);
  const rim = new DirectionalLight(0x9fdcff, 0.9);
  rim.position.set(-3, 2, -2.5);
  scene.add(key, rim);
  const camera = new PerspectiveCamera(30, 1, 0.1, 100);
  const lib = new CharmLibrary();
  return {
    renderer,
    scene,
    camera,
    lib,
    dispose() {
      lib.dispose();
      env.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

function release() {
  rig?.dispose();
  rig = null;
}
