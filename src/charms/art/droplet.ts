import { Group, LatheGeometry, Mesh, MeshBasicMaterial, SphereGeometry, Vector2 } from "three";
import { enamel, face, hardware, topLoop, type CharmArt } from "./kit";

/** Droplet: the Minums water drop. A true teardrop (lathe), glossy aqua resin. */
export function droplet(): CharmArt {
  const root = new Group();
  const hw = hardware();
  root.add(hw.group);

  const H = 1.6; // half height
  const W = 1.62;
  const pts: Vector2[] = [];
  // Classic teardrop: x = sin(u)·sin(u/2)^m, y = cos(u); u from the round
  // bottom (π) up to the point (0).
  const N = 48;
  for (let i = 0; i <= N; i++) {
    const u = Math.PI * (1 - i / N);
    const x = Math.sin(u) * Math.pow(Math.sin(u / 2), 1.15) * W;
    pts.push(new Vector2(Math.max(0, x), Math.cos(u) * H));
  }
  const bodyMat = enamel("#55DDF2", { roughness: 0.22, emissive: "#1aa9c7", emissiveIntensity: 0.12 });
  const body = new Mesh(new LatheGeometry(pts, 56), bodyMat);
  const top = hw.bottom - 0.2;
  body.position.y = top - H;
  root.add(body);
  root.add(topLoop(bodyMat, top - 0.02));

  // A soft highlight streak, like light on a real drop of water.
  const streak = new Mesh(
    new SphereGeometry(0.22, 16, 10),
    new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false }),
  );
  streak.scale.set(0.55, 1.6, 0.4);
  streak.position.set(-0.55, top - H + 0.15, 0.82);
  streak.rotation.z = -0.45;
  root.add(streak);

  body.updateMatrixWorld(true);
  root.add(
    face(body, {
      y: top - H - 0.45,
      spread: 0.78,
      eye: 0.15,
      blush: "#ff9fb8",
      smile: 0.16,
    }),
  );
  return { root, length: -(top - 2 * H), bodyRadius: 1.1 };
}
