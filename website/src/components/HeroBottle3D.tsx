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
  /** 0..1 water fill ratio shown inside translucent/peek bottles. */
  waterFill?: number;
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
  cavity: { wall: number; base: number; top: number };
  defaultClear: boolean;
  segments: { kind: "body" | "trim" | "lid" | "spout" | "wood"; points: Pt[] }[];
  loopHandle?: boolean;
}

const SPECS: Record<HeroBottleId, BottleSpec> = {
  summit: {
    heightCm: 29,
    ringY: 24.55,
    ringR: 3.12,
    stickerY: 11.4,
    stickerH: 14.5,
    stickerR: 4.24,
    cavity: { wall: 0.42, base: 1.0, top: 23.6 },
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
    ringY: 20.85,
    ringR: 2.33,
    stickerY: 10.8,
    stickerH: 12.2,
    stickerR: 3.63,
    cavity: { wall: 0.18, base: 0.42, top: 20.3 },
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
    ringY: 15.2,
    ringR: 1.62,
    stickerY: 6.1,
    stickerH: 7.4,
    stickerR: 3.64,
    cavity: { wall: 0.2, base: 0.48, top: 14.8 },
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

function buildInsetCavity(normProfile: Pt[], wall: number, base: number, topY: number): Pt[] {
  const out: Pt[] = [[0, base]];
  const steps = 36;
  for (let i = 0; i <= steps; i++) {
    const y = base + (topY - base) * (i / steps);
    const r = Math.max(0.012, profileRadiusAt(normProfile, y) - wall);
    out.push([r, y]);
  }
  out.push([0, topY]);
  return out;
}

function fresnelGlsl(edgeAlpha: number, power: number, glow: number): string {
  return /* glsl */ `
    float mFr = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), ${power.toFixed(2)});
    gl_FragColor = vec4(outgoingLight + mFr * ${glow.toFixed(3)}, mix(diffuseColor.a, ${edgeAlpha.toFixed(3)}, mFr));`;
}

const WATER_WAVES_GLSL = /* glsl */ `
uniform float uTime;
uniform float uAmp;
uniform vec2 uTilt;
uniform float uRadius;
float mWave(vec2 p, float rim) {
  float w = sin(p.x * 58.0 + uTime * 2.4) * 0.52
          + sin(p.y * 46.0 - uTime * 1.95) * 0.34
          + sin((p.x + p.y) * 82.0 + uTime * 3.15) * 0.22;
  return w * uAmp * rim;
}
`;

function profileRadiusAt(pts: Pt[], y: number): number {
  for (let i = 0; i < pts.length - 1; i++) {
    const [r0, y0] = pts[i];
    const [r1, y1] = pts[i + 1];
    if ((y >= y0 && y <= y1) || (y >= y1 && y <= y0)) {
      const span = y1 - y0;
      if (Math.abs(span) < 1e-6) return Math.max(r0, r1);
      const t = (y - y0) / span;
      return r0 + (r1 - r0) * t;
    }
  }
  return 0;
}

/**
 * Computes the outward tilt (radians) a charm attached at `(ringR, ringY)`
 * needs so its lower pendant rests naturally against the bottle's shoulder
 * while its top jump ring stays locked onto the neck cord.
 */
function computeClearanceTilt(
  pts: Pt[],
  ringR: number,
  ringY: number,
  charmLength: number,
  charmDepth: number
): number {
  for (let deg = 0; deg <= 68; deg += 1.5) {
    const a = (deg * Math.PI) / 180;
    let clear = true;
    for (let u = 0.28; u <= 1.001; u += 0.12) {
      const d = charmLength * u;
      const r = ringR + Math.sin(a) * d;
      const y = ringY - Math.cos(a) * d;
      if (y < 0 || y > 1) continue;
      if (r < profileRadiusAt(pts, y) + charmDepth) {
        clear = false;
        break;
      }
    }
    if (clear) return a;
  }
  return (68 * Math.PI) / 180;
}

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

  // Silver jump ring (interlocks directly around the neck cord at y = 0) + clasp link
  const silver = new THREE.MeshStandardMaterial({
    color: "#e6edf5",
    metalness: 0.88,
    roughness: 0.2,
  });
  const loop = new THREE.Mesh(new THREE.TorusGeometry(0.017, 0.0042, 10, 24), silver);
  loop.rotation.y = Math.PI / 2;
  loop.position.y = -0.006;
  group.add(loop);

  const link = new THREE.Mesh(new THREE.TorusGeometry(0.013, 0.0036, 8, 18), silver);
  link.position.y = -0.032;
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
  waterFill = 0.6,
}: HeroBottle3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const propsRef = useRef({ bottleId, color, finish, showStickers, charms, peekWater, waterFill });
  propsRef.current = { bottleId, color, finish, showStickers, charms, peekWater, waterFill };

  const rebuildRef = useRef<(() => void) | null>(null);
  const pulseImpulseRef = useRef<(() => void) | null>(null);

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
    renderer.localClippingEnabled = true;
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
    let charmPivots: THREE.Group[] = [];

    // High-detail procedural water state (conforming cavity + wave shader + slosh spring + bubbles)
    const waterWorldPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
    const waterLocalPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
    const waterUniforms = {
      uTime: { value: 0 },
      uAmp: { value: 0.0022 },
      uTilt: { value: new THREE.Vector2() },
      uRadius: { value: 0.1 },
      uLevel: { value: 0.45 },
      uBase: { value: 0.02 },
    };
    let waterSurface: THREE.Mesh | null = null;
    let waterMeniscus: THREE.Mesh | null = null;
    let waterBubbles: {
      mesh: THREE.InstancedMesh;
      seeds: { angle: number; rFrac: number; phase: number; speed: number; size: number }[];
    } | null = null;
    let cavityProfile: Pt[] = [];
    let cavityRange = { base: 0.02, top: 0.78 };
    let currentFill = THREE.MathUtils.clamp(propsRef.current.waterFill, 0.08, 0.96);
    let fillVel = 0;
    const sloshTilt = new THREE.Vector2();
    const sloshVel = new THREE.Vector2();
    let sloshExcite = 0.25;
    const bubbleDummy = new THREE.Object3D();
    const zAxis = new THREE.Vector3(0, 0, 1);
    const meniscusNormal = new THREE.Vector3(0, 1, 0);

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
      waterSurface = null;
      waterMeniscus = null;
      waterBubbles = null;
      cavityProfile = [];

      const { bottleId: bid, color: col, finish: fin, showStickers: st, charms: ch, peekWater: pk } =
        propsRef.current;
      const spec = SPECS[bid];
      const s = 1 / spec.heightCm;
      const grp = new THREE.Group();
      grp.position.y = -0.5;

      const isSeeThrough = spec.defaultClear || fin === "frosted" || pk;

      const normProfile: Pt[] = spec.segments.flatMap((seg) =>
        seg.points.map(([r, y]) => [r * s, y * s] as Pt)
      );

      const makeBodyMat = () => {
        if (pk || (spec.defaultClear && fin !== "steel")) {
          const isFrosted = fin === "frosted";
          const mat = new THREE.MeshPhysicalMaterial({
            color: col,
            roughness: isFrosted ? 0.34 : 0.06,
            metalness: 0,
            clearcoat: 1,
            clearcoatRoughness: isFrosted ? 0.35 : 0.04,
            transparent: true,
            opacity: pk ? 0.16 : isFrosted ? 0.28 : 0.11,
            side: THREE.DoubleSide,
            depthWrite: false,
            envMapIntensity: 1.5,
          });
          // Fresnel glass/Tritan rim: crystal clear face-on so water pops, bright defined edges
          const edgeAlpha = pk ? 0.56 : isFrosted ? 0.68 : 0.62;
          const power = isFrosted ? 2.0 : 2.5;
          const glow = isFrosted ? 0.08 : 0.13;
          mat.onBeforeCompile = (shader) => {
            shader.fragmentShader = shader.fragmentShader.replace(
              "#include <opaque_fragment>",
              fresnelGlsl(edgeAlpha, power, glow)
            );
          };
          mat.customProgramCacheKey = () => `hero-fresnel-${edgeAlpha}-${power}-${glow}`;
          return mat;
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

      // High-detail procedural water volume conforming to the exact bottle cavity
      if (isSeeThrough) {
        const cBase = spec.cavity.base * s;
        const cTop = spec.cavity.top * s;
        const cWall = spec.cavity.wall * s;
        cavityRange = { base: cBase, top: cTop };
        cavityProfile = buildInsetCavity(normProfile, cWall, cBase, cTop);

        // 1. Conforming lathe liquid body with depth gradient + Fresnel rim + tilted world clip plane
        const bodyMat = new THREE.MeshPhysicalMaterial({
          color: new THREE.Color("#ffffff"),
          roughness: 0.07,
          metalness: 0,
          clearcoat: 0.6,
          clearcoatRoughness: 0.05,
          transparent: true,
          opacity: 0.64,
          side: THREE.DoubleSide,
          clippingPlanes: [waterWorldPlane],
          envMapIntensity: 0.55,
        });
        bodyMat.onBeforeCompile = (shader) => {
          Object.assign(shader.uniforms, waterUniforms);
          shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nvarying float vMY;")
            .replace("#include <begin_vertex>", "#include <begin_vertex>\nvMY = position.y;");
          shader.fragmentShader = shader.fragmentShader
            .replace(
              "#include <common>",
              "#include <common>\nvarying float vMY;\nuniform float uLevel;\nuniform float uBase;"
            )
            .replace(
              "#include <color_fragment>",
              /* glsl */ `#include <color_fragment>
              float mT = smoothstep(uBase, max(uBase + 0.001, uLevel), vMY);
              vec3 deepCol = vec3(0.025, 0.24, 0.68);
              vec3 midCol = vec3(0.08, 0.56, 0.86);
              vec3 topCol = vec3(0.32, 0.82, 0.96);
              vec3 waterGrad = mix(deepCol, midCol, smoothstep(0.0, 0.65, mT));
              diffuseColor.rgb = mix(waterGrad, topCol, smoothstep(0.55, 1.0, mT));`
            )
            .replace(
              "#include <emissivemap_fragment>",
              "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.42;"
            )
            .replace("#include <opaque_fragment>", fresnelGlsl(0.92, 2.2, 0.07));
        };
        bodyMat.customProgramCacheKey = () => "hero-water-body-v2";

        const waterBody = new THREE.Mesh(
          new THREE.LatheGeometry(
            cavityProfile.map(([r, y]) => new THREE.Vector2(r, y)),
            64
          ),
          bodyMat
        );
        waterBody.renderOrder = 1;
        grp.add(waterBody);

        // 2. Subdivided polar wave surface with real-time ripples + slosh normals
        const surfaceMat = new THREE.MeshPhysicalMaterial({
          color: new THREE.Color("#56d6fa"),
          roughness: 0.03,
          metalness: 0,
          clearcoat: 1,
          clearcoatRoughness: 0.03,
          transparent: true,
          opacity: 0.84,
          side: THREE.DoubleSide,
          envMapIntensity: 0.9,
          emissive: new THREE.Color("#1ea4ea"),
          emissiveIntensity: 0.34,
        });
        surfaceMat.onBeforeCompile = (shader) => {
          Object.assign(shader.uniforms, waterUniforms);
          shader.vertexShader = shader.vertexShader
            .replace("#include <common>", `#include <common>\n${WATER_WAVES_GLSL}`)
            .replace(
              "#include <beginnormal_vertex>",
              /* glsl */ `
              vec2 mP = position.xy * uRadius;
              float mRr = clamp(length(position.xy), 0.0, 1.0);
              float mRim = 1.0 - mRr * mRr;
              float mE = 0.0015;
              float mDx = (mWave(mP + vec2(mE, 0.0), mRim) - mWave(mP - vec2(mE, 0.0), mRim)) / (2.0 * mE) + uTilt.x;
              float mDy = (mWave(mP + vec2(0.0, mE), mRim) - mWave(mP - vec2(0.0, mE), mRim)) / (2.0 * mE) + uTilt.y;
              vec3 objectNormal = normalize(vec3(-mDx, -mDy, 1.0));
              #ifdef USE_TANGENT
                vec3 objectTangent = vec3(tangent.xyz);
              #endif`
            )
            .replace(
              "#include <begin_vertex>",
              /* glsl */ `
              vec3 transformed = vec3(mP, dot(uTilt, mP) + mWave(mP, mRim));`
            );
        };
        surfaceMat.customProgramCacheKey = () => "hero-water-surface-v2";

        waterSurface = new THREE.Mesh(new THREE.RingGeometry(0.0001, 1, 64, 12), surfaceMat);
        waterSurface.rotation.x = -Math.PI / 2;
        waterSurface.renderOrder = 2;
        grp.add(waterSurface);

        // 3. Delicate glowing meniscus rim hugging the bottle wall at the waterline
        const meniscusMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color("#d8f8ff"),
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
        });
        waterMeniscus = new THREE.Mesh(new THREE.TorusGeometry(1, 0.022, 10, 64), meniscusMat);
        waterMeniscus.rotation.x = Math.PI / 2;
        waterMeniscus.renderOrder = 2;
        grp.add(waterMeniscus);

        // 4. Subtle rising micro-bubbles suspended inside the water volume
        const bubbleCount = 18;
        const bubbleGeo = new THREE.SphereGeometry(1, 10, 10);
        const bubbleMat = new THREE.MeshPhysicalMaterial({
          color: new THREE.Color("#e8fbff"),
          roughness: 0.05,
          metalness: 0,
          clearcoat: 1,
          transparent: true,
          opacity: 0.52,
          depthWrite: false,
          clippingPlanes: [waterWorldPlane],
        });
        const bubbleMesh = new THREE.InstancedMesh(bubbleGeo, bubbleMat, bubbleCount);
        bubbleMesh.renderOrder = 2;
        const seeds = Array.from({ length: bubbleCount }, (_, i) => ({
          angle: (i * 2.39996) % (Math.PI * 2),
          rFrac: 0.18 + ((i * 37) % 68) / 100,
          phase: ((i * 19) % 100) / 100,
          speed: 0.065 + ((i * 13) % 10) * 0.009,
          size: 0.0045 + ((i * 7) % 5) * 0.0014,
        }));
        grp.add(bubbleMesh);
        waterBubbles = { mesh: bubbleMesh, seeds };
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

      // Neck charm ring + hanging 3D charms anchored directly onto the cord
      if (ch.length > 0) {
        const ringRad = spec.ringR * s;
        const ringY = spec.ringY * s;
        const ringGeo = new THREE.TorusGeometry(ringRad, 0.008, 12, 48);
        const ringMat = new THREE.MeshStandardMaterial({
          color: "#8ce6fa",
          roughness: 0.35,
          metalness: 0.15,
        });
        const neckRing = new THREE.Mesh(ringGeo, ringMat);
        neckRing.rotation.x = Math.PI / 2;
        neckRing.position.y = ringY;
        grp.add(neckRing);

        const charmScale = bid === "carafe" ? 0.92 : 1;

        const angles = ch.length === 1 ? [0.22] : [-0.36, 0.42, -0.92, 0.98, 2.2];
        ch.forEach((cid, idx) => {
          const angle = angles[idx % angles.length];
          // Outer anchor sits right on the neck cord so the jump ring interlocks cleanly
          const anchor = new THREE.Group();
          anchor.position.set(Math.sin(angle) * ringRad, ringY, Math.cos(angle) * ringRad);
          anchor.rotation.y = angle;

          const charmLength = (cid === "beads" ? 0.19 : 0.165) * charmScale;
          const charmDepth = (cid === "bow" ? 0.024 : 0.044) * charmScale;
          const tilt = computeClearanceTilt(normProfile, ringRad, ringY, charmLength, charmDepth);

          // Tilt outward along the shoulder while keeping the top ring locked at (0, 0, 0)
          const tiltGroup = new THREE.Group();
          tiltGroup.rotation.x = -tilt;

          const swingPivot = new THREE.Group();
          const charmMesh = buildCharmMesh(cid);
          charmMesh.scale.setScalar(charmScale);
          swingPivot.add(charmMesh);

          tiltGroup.add(swingPivot);
          anchor.add(tiltGroup);
          grp.add(anchor);
          charmPivots.push(swingPivot);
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

    pulseImpulseRef.current = () => {
      if (!dragging) {
        velocity += 0.045;
      }
      // Stir the water surface with a lively slosh when a drink is logged
      const a = Math.random() * Math.PI * 2;
      sloshVel.x += Math.cos(a) * 0.72;
      sloshVel.y += Math.sin(a) * 0.72;
      sloshExcite = Math.min(1, sloshExcite + 0.85);
    };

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
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;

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

      // Spring-driven fill + damped slosh physics + world-synced clipping plane
      const targetFill = THREE.MathUtils.clamp(propsRef.current.waterFill, 0.08, 0.96);
      if (reducedMotion) {
        currentFill = targetFill;
        fillVel = 0;
        sloshTilt.set(0, 0);
        sloshVel.set(0, 0);
        sloshExcite = 0;
      } else {
        const fk = 24;
        const fc = 2 * Math.sqrt(fk) * 0.86;
        fillVel += (fk * (targetFill - currentFill) - fc * fillVel) * dt;
        currentFill = THREE.MathUtils.clamp(currentFill + fillVel * dt, 0.06, 0.98);

        // Excite slosh gently when spinning the bottle
        if (Math.abs(spinDelta) > 0.004) {
          sloshVel.x += THREE.MathUtils.clamp(spinDelta * 5.2, -0.5, 0.5);
          sloshVel.y += THREE.MathUtils.clamp(-spinDelta * 3.1, -0.35, 0.35);
          sloshExcite = Math.min(1, sloshExcite + Math.abs(spinDelta) * 2.8);
        }
        const k = 44;
        const c = 2.5;
        sloshVel.x += (-k * sloshTilt.x - c * sloshVel.x) * dt;
        sloshVel.y += (-k * sloshTilt.y - c * sloshVel.y) * dt;
        const maxTilt = 0.15;
        sloshTilt.x = THREE.MathUtils.clamp(sloshTilt.x + sloshVel.x * dt, -maxTilt, maxTilt);
        sloshTilt.y = THREE.MathUtils.clamp(sloshTilt.y + sloshVel.y * dt, -maxTilt, maxTilt);
        sloshExcite *= Math.exp(-dt * 1.35);
      }

      if (bottleGroup && waterSurface && cavityProfile.length > 1) {
        const span = cavityRange.top - cavityRange.base;
        const h = cavityRange.base + span * currentFill;
        const r = profileRadiusAt(cavityProfile, h);
        const tiltMag = sloshTilt.length();
        const rr = Math.max(
          0.01,
          Math.min(
            r,
            profileRadiusAt(cavityProfile, Math.min(cavityRange.top, h + tiltMag * r)),
            profileRadiusAt(cavityProfile, Math.max(cavityRange.base, h - tiltMag * r))
          )
        );
        const room = Math.min(h - cavityRange.base, cavityRange.top - h);
        const limit = Math.min(1, room / Math.max(1e-4, rr * 0.16));
        const tx = sloshTilt.x * limit;
        const ty = sloshTilt.y * limit;

        waterSurface.position.y = h;
        waterUniforms.uLevel.value = h;
        waterUniforms.uBase.value = cavityRange.base;
        waterUniforms.uRadius.value = rr * 0.995;
        waterUniforms.uTilt.value.set(tx, ty);
        waterUniforms.uTime.value = reducedMotion ? 0 : t * (0.9 + sloshExcite * 0.8);
        waterUniforms.uAmp.value = 0.0022 * (1 + sloshExcite * 2.8) * Math.min(1, room * 32);

        if (waterMeniscus) {
          waterMeniscus.position.y = h + 0.001;
          waterMeniscus.scale.setScalar(rr * 0.99);
          meniscusNormal.set(-tx, 1, ty).normalize();
          waterMeniscus.quaternion.setFromUnitVectors(zAxis, meniscusNormal);
        }

        // Transform local tilted clipping plane into world space (follows bottle bob & spin!)
        turntable.updateMatrixWorld(true);
        const len = Math.hypot(tx, 1, ty);
        waterLocalPlane.normal.set(tx / len, -1 / len, -ty / len);
        waterLocalPlane.constant = h / len;
        waterWorldPlane.copy(waterLocalPlane).applyMatrix4(bottleGroup.matrixWorld);

        // Animate rising micro-bubbles clipped inside the water cavity
        if (waterBubbles) {
          const usableH = Math.max(0.03, h - cavityRange.base - 0.012);
          waterBubbles.seeds.forEach((seed, idx) => {
            const prog = reducedMotion ? seed.phase : (seed.phase + t * seed.speed) % 1;
            const by = cavityRange.base + 0.008 + prog * usableH;
            const maxR = Math.max(0.008, profileRadiusAt(cavityProfile, by) - 0.012);
            const br = maxR * seed.rFrac;
            const wobble = reducedMotion ? 0 : Math.sin(t * 2.4 + idx) * 0.004;
            const a = seed.angle + wobble * 12;
            const fade = Math.sin(prog * Math.PI);
            const sc = seed.size * (0.65 + 0.45 * fade);
            bubbleDummy.position.set(Math.cos(a) * br, by, Math.sin(a) * br);
            bubbleDummy.scale.setScalar(sc);
            bubbleDummy.updateMatrix();
            waterBubbles!.mesh.setMatrixAt(idx, bubbleDummy.matrix);
          });
          waterBubbles.mesh.instanceMatrix.needsUpdate = true;
        }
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

  const prevFillRef = useRef(waterFill);
  useEffect(() => {
    if (prevFillRef.current !== waterFill) {
      prevFillRef.current = waterFill;
      pulseImpulseRef.current?.();
    }
  }, [waterFill]);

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
