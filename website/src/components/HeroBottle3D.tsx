import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

export type HeroBottleId = "summit" | "trail" | "carafe";
export type HeroFinishId = "soft-touch" | "glossy" | "frosted" | "steel";
export type HeroCharmId = "droplet" | "bow" | "teddy" | "berry" | "beads";

export interface HeroBottle3DProps {
  bottleId: HeroBottleId;
  color: string;
  finish: HeroFinishId;
  showStickers: boolean;
  charms: HeroCharmId[];
  peekWater: boolean;
}

type Pt = [number, number];

function curve(y0: number, y1: number, n: number, f: (t: number) => number): Pt[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    return [f(t), y0 + (y1 - y0) * t] as Pt;
  });
}
const ease = (t: number) => (1 - Math.cos(Math.PI * t)) / 2;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

interface BottleSpec {
  heightCm: number;
  ringY: number;
  ringR: number;
  stickerY: number;
  stickerH: number;
  stickerR: number;
  waterBase: number;
  waterTop: number;
  waterR: number;
  defaultClear: boolean;
  segments: { kind: "body" | "trim" | "lid" | "spout" | "wood"; points: Pt[] }[];
  loopHandle?: boolean;
}

const SPECS: Record<HeroBottleId, BottleSpec> = {
  summit: {
    heightCm: 29,
    ringY: 24.45,
    ringR: 3.16,
    stickerY: 11.4,
    stickerH: 14.5,
    stickerR: 4.24,
    waterBase: 1.2,
    waterTop: 22.8,
    waterR: 3.62,
    defaultClear: false,
    loopHandle: true,
    segments: [
      {
        kind: "trim",
        points: [
          [0, 0],
          [3.85, 0],
          [4.1, 0.18],
          [4.2, 0.62],
          [4.2, 0.95],
        ],
      },
      {
        kind: "body",
        points: [
          [4.2, 0.95],
          [4.2, 21.7],
        ],
      },
      {
        kind: "trim",
        points: [
          [4.2, 21.7],
          ...curve(21.9, 24.5, 12, (t) => lerp(4.2, 3.05, ease(t))),
          [3.05, 25.0],
        ],
      },
      {
        kind: "lid",
        points: [
          [3.05, 25.0],
          [3.26, 25.0],
          [3.32, 25.3],
          [3.32, 28.3],
          [3.12, 28.85],
          [0, 29.0],
        ],
      },
    ],
  },
  trail: {
    heightCm: 25.8,
    ringY: 20.9,
    ringR: 2.38,
    stickerY: 10.8,
    stickerH: 12.2,
    stickerR: 3.63,
    waterBase: 0.6,
    waterTop: 19.6,
    waterR: 3.16,
    defaultClear: true,
    segments: [
      {
        kind: "body",
        points: [
          [0, 0],
          [3.0, 0],
          [3.42, 0.22],
          [3.6, 0.8],
          [3.6, 8.4],
          ...curve(8.6, 13.6, 10, (t) => 3.6 - 0.34 * Math.sin(Math.PI * t)),
          [3.6, 17.4],
          ...curve(17.6, 20.6, 10, (t) => lerp(3.6, 2.25, ease(t))),
          [2.25, 21.2],
        ],
      },
      {
        kind: "lid",
        points: [
          [2.25, 21.2],
          [2.58, 21.2],
          [2.62, 21.5],
          [2.62, 24.1],
          [2.42, 24.6],
          [1.15, 24.85],
        ],
      },
      {
        kind: "spout",
        points: [
          [1.15, 24.85],
          [1.02, 25.5],
          [0.82, 25.8],
          [0, 25.82],
        ],
      },
    ],
  },
  carafe: {
    heightCm: 19.1,
    ringY: 15.5,
    ringR: 1.66,
    stickerY: 6.1,
    stickerH: 7.4,
    stickerR: 3.64,
    waterBase: 0.65,
    waterTop: 13.2,
    waterR: 3.18,
    defaultClear: true,
    segments: [
      {
        kind: "body",
        points: [
          [0, 0],
          [2.7, 0],
          [3.08, 0.14],
          [3.3, 0.6],
          ...curve(0.9, 9.6, 14, (t) => 3.3 + 0.32 * Math.sin(Math.PI * t * 0.9)),
          ...curve(9.9, 14.2, 14, (t) => lerp(3.3 + 0.32 * Math.sin(Math.PI * 0.9), 1.55, ease(t))),
          [1.55, 15.9],
          [1.76, 16.2],
          [1.76, 16.5],
        ],
      },
      {
        kind: "wood",
        points: [
          [1.76, 16.5],
          [1.46, 16.5],
          [1.6, 17.1],
          [1.7, 18.5],
          [1.52, 18.95],
          [0, 19.1],
        ],
      },
    ],
  },
};

function makeStickerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Place centered on the front (+Z) of CylinderGeometry (u = 0.5)
  const cx = 512;

  // 1. Happy Droplet sticker
  ctx.save();
  ctx.translate(cx, 195);
  ctx.beginPath();
  ctx.moveTo(0, -68);
  ctx.bezierCurveTo(22, -26, 56, 4, 56, 36);
  ctx.arc(0, 36, 56, 0, Math.PI, false);
  ctx.bezierCurveTo(-56, 4, -22, -26, 0, -68);
  ctx.closePath();
  ctx.lineWidth = 14;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();
  const grad = ctx.createLinearGradient(0, -65, 0, 90);
  grad.addColorStop(0, "#ddf9ff");
  grad.addColorStop(1, "#7ee5f8");
  ctx.fillStyle = grad;
  ctx.fill();
  // Cute face
  ctx.fillStyle = "#1d2633";
  ctx.beginPath();
  ctx.arc(-16, 36, 5.5, 0, Math.PI * 2);
  ctx.arc(16, 36, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(-14, 34, 2, 0, Math.PI * 2);
  ctx.arc(18, 34, 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255, 143, 177, 0.72)";
  ctx.beginPath();
  ctx.ellipse(-26, 45, 7, 4.2, 0, 0, Math.PI * 2);
  ctx.ellipse(26, 45, 7, 4.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#1d2633";
  ctx.lineWidth = 3.6;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(0, 42, 7.5, 0.2, Math.PI - 0.2);
  ctx.stroke();
  ctx.restore();

  // 2. "stay wavy" pill sticker
  ctx.save();
  ctx.translate(cx, 370);
  const pw = 166;
  const ph = 52;
  ctx.beginPath();
  ctx.roundRect(-pw / 2 - 5, -ph / 2 - 5, pw + 10, ph + 10, 32);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(-pw / 2, -ph / 2, pw, ph, 26);
  ctx.fillStyle = "#16202c";
  ctx.fill();
  ctx.fillStyle = "#eaf9ff";
  ctx.font = '700 26px -apple-system, BlinkMacSystemFont, "SF Pro Rounded", sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("stay wavy", 0, 1);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function buildCharmMesh(id: HeroCharmId): THREE.Group {
  const group = new THREE.Group();

  // Silver jump ring + clasp
  const silver = new THREE.MeshStandardMaterial({
    color: "#e6edf5",
    metalness: 0.88,
    roughness: 0.2,
  });
  const loop = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0045, 10, 24), silver);
  loop.position.y = -0.015;
  group.add(loop);

  const link = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.0038, 8, 18), silver);
  link.rotation.y = Math.PI / 2;
  link.position.y = -0.042;
  group.add(link);

  const addEyes = (parent: THREE.Object3D, y: number, z: number, spread: number) => {
    const eyeMat = new THREE.MeshStandardMaterial({ color: "#1d2430", roughness: 0.2 });
    const cheekMat = new THREE.MeshStandardMaterial({ color: "#ff9ab4", roughness: 0.6 });
    const eyeGeo = new THREE.SphereGeometry(0.009, 12, 12);
    const cheekGeo = new THREE.SphereGeometry(0.011, 10, 10);
    for (const sign of [-1, 1]) {
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.position.set(sign * spread, y, z);
      parent.add(eye);

      const cheek = new THREE.Mesh(cheekGeo, cheekMat);
      cheek.scale.set(1.2, 0.65, 0.5);
      cheek.position.set(sign * (spread + 0.013), y - 0.011, z - 0.004);
      parent.add(cheek);
    }
  };

  if (id === "droplet") {
    const pts = curve(0, 1, 20, (t) => {
      if (t < 0.36) return Math.sin((t / 0.36) * (Math.PI / 2)) * 0.044;
      const u = (t - 0.36) / 0.64;
      return 0.044 * Math.pow(1 - u, 1.45);
    }).map(([r, t]) => new THREE.Vector2(r, t * 0.125));
    const geo = new THREE.LatheGeometry(pts, 28);
    const mat = new THREE.MeshPhysicalMaterial({
      color: "#7ee8fa",
      roughness: 0.12,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
    });
    const drop = new THREE.Mesh(geo, mat);
    drop.position.y = -0.175;
    group.add(drop);
    addEyes(group, -0.132, 0.041, 0.014);
  } else if (id === "bow") {
    const bowMat = new THREE.MeshPhysicalMaterial({
      color: "#ff94b8",
      roughness: 0.3,
      clearcoat: 0.45,
    });
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.016, 16, 16), bowMat);
    knot.position.y = -0.066;
    group.add(knot);
    for (const sign of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0085, 12, 22), bowMat);
      wing.scale.set(1.25, 0.85, 0.55);
      wing.position.set(sign * 0.028, -0.062, 0);
      wing.rotation.z = sign * -0.2;
      group.add(wing);

      const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.0075, 0.04, 8, 12), bowMat);
      tail.position.set(sign * 0.018, -0.105, 0.002);
      tail.rotation.z = sign * 0.3;
      group.add(tail);
    }
  } else if (id === "teddy") {
    const fur = new THREE.MeshStandardMaterial({ color: "#e4b483", roughness: 0.72 });
    const snoutMat = new THREE.MeshStandardMaterial({ color: "#fae5cf", roughness: 0.65 });
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.048, 22, 22), fur);
    head.position.y = -0.106;
    group.add(head);
    for (const sign of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.018, 14, 14), fur);
      ear.position.set(sign * 0.036, -0.066, -0.005);
      group.add(ear);
    }
    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.018, 14, 14), snoutMat);
    snout.scale.set(1.25, 0.9, 0.75);
    snout.position.set(0, -0.116, 0.04);
    group.add(snout);
    addEyes(group, -0.101, 0.043, 0.016);
  } else if (id === "berry") {
    const berryMat = new THREE.MeshPhysicalMaterial({
      color: "#ff5c7c",
      roughness: 0.28,
      clearcoat: 0.7,
    });
    const leafMat = new THREE.MeshStandardMaterial({ color: "#5bc968", roughness: 0.5 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.045, 22, 22), berryMat);
    body.scale.set(0.92, 1.18, 0.92);
    body.position.y = -0.11;
    group.add(body);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.032, 8), leafMat);
      leaf.position.set(Math.cos(a) * 0.016, -0.06, Math.sin(a) * 0.016);
      leaf.rotation.z = -Math.cos(a) * 0.85;
      leaf.rotation.x = Math.sin(a) * 0.85;
      group.add(leaf);
    }
    addEyes(group, -0.108, 0.04, 0.014);
  } else {
    // Bead strand
    const colors = ["#b59cf0", "#ff9ab4", "#ffd972", "#55ddf2"];
    colors.forEach((hex, idx) => {
      const r = idx === colors.length - 1 ? 0.026 : 0.015;
      const bead = new THREE.Mesh(
        new THREE.SphereGeometry(r, 18, 18),
        new THREE.MeshPhysicalMaterial({ color: hex, roughness: 0.14, clearcoat: 1 })
      );
      bead.position.y = -0.062 - idx * 0.032 - (idx === colors.length - 1 ? 0.008 : 0);
      group.add(bead);
    });
  }

  return group;
}

export function HeroBottle3D({
  bottleId,
  color,
  finish,
  showStickers,
  charms,
  peekWater,
}: HeroBottle3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const propsRef = useRef({ bottleId, color, finish, showStickers, charms, peekWater });
  propsRef.current = { bottleId, color, finish, showStickers, charms, peekWater };

  const rebuildRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

    const camera = new THREE.PerspectiveCamera(29, 1, 0.1, 20);
    camera.position.set(0, 0.08, 2.55);
    camera.lookAt(0, 0.01, 0);

    // Soft bright studio lighting
    const hemi = new THREE.HemisphereLight(0xffffff, 0xd9e8f5, 0.95);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(0xfffaf2, 1.4);
    key.position.set(2.4, 3.2, 3.2);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xc2f0ff, 0.85);
    rim.position.set(-2.5, 1.4, -2.0);
    scene.add(rim);

    // Soft floor contact shadow
    const shadowCanvas = document.createElement("canvas");
    shadowCanvas.width = 256;
    shadowCanvas.height = 256;
    const sctx = shadowCanvas.getContext("2d")!;
    const sgrad = sctx.createRadialGradient(128, 128, 8, 128, 128, 120);
    sgrad.addColorStop(0, "rgba(18, 32, 52, 0.24)");
    sgrad.addColorStop(0.55, "rgba(18, 32, 52, 0.08)");
    sgrad.addColorStop(1, "rgba(18, 32, 52, 0)");
    sctx.fillStyle = sgrad;
    sctx.fillRect(0, 0, 256, 256);
    const shadowTex = new THREE.CanvasTexture(shadowCanvas);
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 0.95),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.54;
    scene.add(shadowPlane);

    const turntable = new THREE.Group();
    scene.add(turntable);

    const stickerTex = makeStickerTexture();
    let bottleGroup: THREE.Group | null = null;
    let waterCap: THREE.Mesh | null = null;
    let charmPivots: THREE.Group[] = [];

    const disposeGroup = (grp: THREE.Group) => {
      grp.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => m.dispose());
        }
      });
    };

    const buildSceneBottle = () => {
      if (bottleGroup) {
        turntable.remove(bottleGroup);
        disposeGroup(bottleGroup);
        bottleGroup = null;
      }
      charmPivots = [];
      waterCap = null;

      const { bottleId: bid, color: col, finish: fin, showStickers: st, charms: ch, peekWater: pk } =
        propsRef.current;
      const spec = SPECS[bid];
      const s = 1 / spec.heightCm;
      const grp = new THREE.Group();
      grp.position.y = -0.5;

      const isSeeThrough = spec.defaultClear || fin === "frosted" || pk;

      const makeBodyMat = () => {
        if (pk || (spec.defaultClear && fin !== "steel")) {
          return new THREE.MeshPhysicalMaterial({
            color: col,
            roughness: fin === "frosted" ? 0.34 : 0.1,
            metalness: 0,
            transmission: 0.42,
            transparent: true,
            opacity: pk ? 0.46 : 0.68,
            clearcoat: 0.9,
            depthWrite: false,
          });
        }
        if (fin === "steel") {
          return new THREE.MeshStandardMaterial({
            color: col,
            metalness: 0.78,
            roughness: 0.24,
          });
        }
        if (fin === "glossy") {
          return new THREE.MeshPhysicalMaterial({
            color: col,
            roughness: 0.14,
            metalness: 0.04,
            clearcoat: 1.0,
            clearcoatRoughness: 0.08,
          });
        }
        if (fin === "frosted") {
          return new THREE.MeshPhysicalMaterial({
            color: col,
            roughness: 0.42,
            transparent: true,
            opacity: 0.74,
            depthWrite: false,
          });
        }
        // Soft-touch velvety matte (Minums signature)
        return new THREE.MeshPhysicalMaterial({
          color: col,
          roughness: 0.66,
          metalness: 0.02,
          sheen: 0.35,
          sheenRoughness: 0.75,
        });
      };

      const bodyMat = makeBodyMat();
      const trimMat = new THREE.MeshStandardMaterial({
        color: "#e8eef3",
        metalness: 0.82,
        roughness: 0.24,
      });
      const lidMat = new THREE.MeshStandardMaterial({
        color: "#1a2536",
        roughness: 0.52,
        metalness: 0.06,
      });
      const spoutMat = new THREE.MeshStandardMaterial({
        color: "#55ddf2",
        roughness: 0.42,
      });
      const woodMat = new THREE.MeshStandardMaterial({
        color: "#c69667",
        roughness: 0.68,
      });

      const matFor = (k: BottleSpec["segments"][number]["kind"]) => {
        if (k === "body") return bodyMat;
        if (k === "trim") return trimMat;
        if (k === "lid") return lidMat;
        if (k === "spout") return spoutMat;
        return woodMat;
      };

      for (const seg of spec.segments) {
        const geo = new THREE.LatheGeometry(
          seg.points.map(([r, y]) => new THREE.Vector2(r * s, y * s)),
          64
        );
        const mesh = new THREE.Mesh(geo, matFor(seg.kind));
        mesh.renderOrder = seg.kind === "body" && isSeeThrough ? 3 : 2;
        grp.add(mesh);
      }

      if (spec.loopHandle) {
        const loopGeo = new THREE.TorusGeometry(1.25 * s, 0.32 * s, 14, 36, Math.PI);
        const loop = new THREE.Mesh(loopGeo, lidMat);
        loop.position.y = (spec.heightCm - 0.25) * s;
        grp.add(loop);
      }

      // Procedural water volume inside bottle
      if (isSeeThrough) {
        const fill = 0.68;
        const h = (spec.waterTop - spec.waterBase) * fill * s;
        const r = spec.waterR * s;
        const waterMat = new THREE.MeshPhysicalMaterial({
          color: "#43c9fa",
          roughness: 0.12,
          metalness: 0,
          transparent: true,
          opacity: 0.84,
          clearcoat: 0.8,
        });
        const waterBody = new THREE.Mesh(
          new THREE.CylinderGeometry(r * 0.96, r * 0.94, h, 40, 1, false),
          waterMat
        );
        waterBody.position.y = spec.waterBase * s + h / 2;
        waterBody.renderOrder = 1;
        grp.add(waterBody);

        const capMat = new THREE.MeshPhysicalMaterial({
          color: "#9ef0ff",
          roughness: 0.08,
          transparent: true,
          opacity: 0.92,
        });
        waterCap = new THREE.Mesh(new THREE.CircleGeometry(r * 0.96, 40), capMat);
        waterCap.rotation.x = -Math.PI / 2;
        waterCap.position.y = spec.waterBase * s + h + 0.001;
        waterCap.renderOrder = 1;
        grp.add(waterCap);
      }

      // Wrap-around stickers
      if (st) {
        const stickerGeo = new THREE.CylinderGeometry(
          spec.stickerR * s,
          spec.stickerR * s,
          spec.stickerH * s,
          48,
          1,
          true
        );
        const stickerMat = new THREE.MeshStandardMaterial({
          map: stickerTex,
          transparent: true,
          roughness: 0.35,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
        });
        const stickerMesh = new THREE.Mesh(stickerGeo, stickerMat);
        stickerMesh.position.y = spec.stickerY * s;
        stickerMesh.rotation.y = Math.PI;
        stickerMesh.renderOrder = 4;
        grp.add(stickerMesh);
      }

      // Neck charm ring + hanging 3D charms
      if (ch.length > 0) {
        const ringGeo = new THREE.TorusGeometry(spec.ringR * s, 0.0085, 12, 48);
        const ringMat = new THREE.MeshStandardMaterial({
          color: "#8ce6fa",
          roughness: 0.35,
          metalness: 0.15,
        });
        const neckRing = new THREE.Mesh(ringGeo, ringMat);
        neckRing.rotation.x = Math.PI / 2;
        neckRing.position.y = spec.ringY * s;
        grp.add(neckRing);

        const angles = ch.length === 1 ? [0.18] : [-0.36, 0.42, -0.92, 0.98, 2.2];
        ch.forEach((cid, idx) => {
          const angle = angles[idx % angles.length];
          const pivot = new THREE.Group();
          const rad = (spec.ringR + 0.22) * s;
          pivot.position.set(Math.sin(angle) * rad, spec.ringY * s, Math.cos(angle) * rad);
          pivot.rotation.y = angle;
          // Push charm slightly outside the bottle shoulder so it hangs cleanly in front of the wall
          const charmMesh = buildCharmMesh(cid);
          charmMesh.position.z = Math.max(0.018, (spec.stickerR - spec.ringR + 0.45) * s);
          pivot.add(charmMesh);
          grp.add(pivot);
          charmPivots.push(pivot);
        });
      }

      turntable.add(grp);
      bottleGroup = grp;
    };

    rebuildRef.current = buildSceneBottle;
    buildSceneBottle();

    // Pointer drag with smooth inertia
    let dragging = false;
    let lastX = 0;
    let targetRotY = -0.18;
    let currentRotY = -0.18;
    let velocity = 0;

    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      velocity = 0;
      (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      velocity = dx * 0.011;
      targetRotY += velocity;
    };
    const onUp = () => {
      dragging = false;
    };

    const dom = renderer.domElement;
    dom.style.touchAction = "pan-y";
    dom.style.cursor = "grab";
    dom.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);

    const resize = () => {
      const w = el.clientWidth || 400;
      const h = el.clientHeight || 480;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = `${w}px`;
      renderer.domElement.style.height = `${h}px`;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const clock = new THREE.Clock();

    const tick = () => {
      raf = requestAnimationFrame(tick);
      const t = clock.getElapsedTime();

      if (!dragging) {
        if (!reducedMotion) targetRotY += 0.0024;
        velocity *= 0.92;
        targetRotY += velocity;
      }

      const prevY = currentRotY;
      currentRotY += (targetRotY - currentRotY) * 0.1;
      const spinDelta = currentRotY - prevY;
      turntable.rotation.y = currentRotY;

      // Subtle buoyant float
      turntable.position.y = reducedMotion ? 0 : Math.sin(t * 1.4) * 0.016;
      dom.style.cursor = dragging ? "grabbing" : "grab";

      // Gentle water shimmer
      if (waterCap && !reducedMotion) {
        waterCap.rotation.z = Math.sin(t * 1.8) * 0.04;
      }

      // Charm pendulum sway
      charmPivots.forEach((p, idx) => {
        const sway = reducedMotion ? 0 : Math.sin(t * 2.1 + idx * 1.7) * 0.045;
        const targetZ = THREE.MathUtils.clamp(-spinDelta * 6.5 + sway, -0.35, 0.35);
        p.rotation.z += (targetZ - p.rotation.z) * 0.15;
      });

      renderer.render(scene, camera);
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      dom.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      if (bottleGroup) disposeGroup(bottleGroup);
      stickerTex.dispose();
      shadowTex.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (dom.parentNode === el) el.removeChild(dom);
    };
  }, []);

  useEffect(() => {
    rebuildRef.current?.();
  }, [bottleId, color, finish, showStickers, charms, peekWater]);

  if (webglFailed) {
    return (
      <div className="flex h-full w-full items-center justify-center">
        <img
          src="/images/screenshots/studio-style.webp"
          alt="Minums 3D Bottle Studio preview"
          className="max-h-[420px] w-auto rounded-2xl shadow-xl"
        />
      </div>
    );
  }

  return <div ref={mountRef} className="h-full w-full select-none" aria-label="Interactive 3D Minums bottle — drag to rotate" />;
}
