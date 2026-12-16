// Critters and winter charms earned through challenges: Frog (weekly),
// Penguin and Cocoa (the Winter Sips season).

import { CapsuleGeometry, CylinderGeometry, Group, LatheGeometry, Mesh, SphereGeometry, TorusGeometry, Vector2 } from "three";
import { enamel, face, hardware, plush, topLoop, type CharmArt } from "./kit";

/** Frog: a round green frog with big eyes on top and a pale belly. */
export function frog(): CharmArt {
  const root = new Group();
  const hw = hardware();
  root.add(hw.group);
  const green = enamel("#7BD36B", { roughness: 0.3 });
  const pale = enamel("#D9F5B8", { roughness: 0.35 });
  const ink = enamel("#18202c", { roughness: 0.2 });
  const white = enamel("#ffffff", { roughness: 0.2 });

  const top = hw.bottom - 0.08;
  // Eyes sit on top of the head and carry the loop between them.
  const eyeR = 0.36;
  const eyeY = top - eyeR;
  const headY = eyeY - 0.55;
  const head = new Mesh(new SphereGeometry(1.05, 44, 30), green);
  head.scale.set(1.15, 0.82, 0.9);
  head.position.y = headY;
  root.add(head);
  for (const s of [-1, 1]) {
    const bump = new Mesh(new SphereGeometry(eyeR, 26, 18), green);
    bump.position.set(s * 0.52, eyeY, 0.18);
    root.add(bump);
    const eye = new Mesh(new SphereGeometry(eyeR * 0.72, 22, 16), white);
    eye.scale.set(1, 1, 0.6);
    eye.position.set(s * 0.52, eyeY + 0.02, 0.38);
    root.add(eye);
    const pupil = new Mesh(new SphereGeometry(eyeR * 0.36, 18, 12), ink);
    pupil.scale.set(1, 1.1, 0.5);
    pupil.position.set(s * 0.5, eyeY + 0.0, 0.55);
    root.add(pupil);
    const glint = new Mesh(new SphereGeometry(0.05, 10, 8), white);
    glint.position.set(s * 0.5 - 0.06, eyeY + 0.08, 0.62);
    root.add(glint);
  }
  // A wide smile and pink cheeks.
  const mouth = new Mesh(new TorusGeometry(0.42, 0.045, 8, 28, Math.PI * 0.8), ink);
  mouth.rotation.z = Math.PI + Math.PI * 0.1;
  mouth.position.set(0, headY - 0.02, 0.9);
  root.add(mouth);
  for (const s of [-1, 1]) {
    const cheek = new Mesh(new SphereGeometry(0.14, 14, 10), enamel("#FF9FB0", { roughness: 0.5 }));
    cheek.scale.set(1.3, 0.8, 0.3);
    cheek.position.set(s * 0.68, headY - 0.06, 0.72);
    root.add(cheek);
  }
  // Body with a pale belly, and little feet.
  const bodyY = headY - 1.05;
  const body = new Mesh(new SphereGeometry(0.78, 36, 26), green);
  body.scale.set(1.05, 0.9, 0.85);
  body.position.y = bodyY;
  root.add(body);
  const belly = new Mesh(new SphereGeometry(0.52, 28, 20), pale);
  belly.scale.set(1, 0.95, 0.45);
  belly.position.set(0, bodyY - 0.05, 0.48);
  root.add(belly);
  for (const s of [-1, 1]) {
    const foot = new Mesh(new SphereGeometry(0.24, 18, 12), green);
    foot.scale.set(1.5, 0.55, 1.1);
    foot.position.set(s * 0.48, bodyY - 0.66, 0.3);
    root.add(foot);
  }
  root.add(topLoop(green, top - 0.02));
  return { root, length: -(bodyY - 0.8), bodyRadius: 1.2 };
}

/** Penguin: a plump penguin in an aqua winter scarf. */
export function penguin(): CharmArt {
  const root = new Group();
  const hw = hardware();
  root.add(hw.group);
  const navy = enamel("#24324a", { roughness: 0.3 });
  const white = enamel("#f8fbff", { roughness: 0.35 });
  const beak = enamel("#FFB347", { roughness: 0.3 });
  const scarf = plush("#55DDF2", "#d6fbff");

  const top = hw.bottom - 0.1;
  const H = 1.55;
  const cy = top - H;
  // An egg-shaped body (lathe), wider at the bottom.
  const pts: Vector2[] = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    const y = -H + t * 2 * H;
    // Rounded at both ends (a softened sine), wider at the bottom.
    const r = Math.pow(Math.sin(Math.PI * t), 0.55) * (1.02 - 0.24 * t) + 0.001;
    pts.push(new Vector2(r, y));
  }
  const body = new Mesh(new LatheGeometry(pts, 48), navy);
  body.scale.set(1, 1, 0.86);
  body.position.y = cy;
  root.add(body);
  // White face and tummy.
  const tummy = new Mesh(new SphereGeometry(0.78, 32, 24), white);
  tummy.scale.set(0.95, 1.3, 0.5);
  tummy.position.set(0, cy - 0.35, 0.52);
  root.add(tummy);
  const facePatch = new Mesh(new SphereGeometry(0.62, 30, 22), white);
  facePatch.scale.set(1.15, 0.8, 0.5);
  facePatch.position.set(0, cy + 0.72, 0.46);
  root.add(facePatch);
  const b = new Mesh(new SphereGeometry(0.15, 16, 12), beak);
  b.scale.set(1.3, 0.75, 1.1);
  b.position.set(0, cy + 0.6, 0.78);
  root.add(b);
  // Flippers and feet.
  for (const s of [-1, 1]) {
    const flip = new Mesh(new CapsuleGeometry(0.17, 0.7, 6, 12), navy);
    flip.position.set(s * 0.98, cy - 0.15, 0.05);
    flip.rotation.z = s * 0.35;
    flip.scale.set(1, 1, 0.55);
    root.add(flip);
    const foot = new Mesh(new SphereGeometry(0.2, 16, 10), beak);
    foot.scale.set(1.4, 0.45, 1.2);
    foot.position.set(s * 0.36, cy - H + 0.02, 0.3);
    root.add(foot);
  }
  // Scarf: a soft ring at the neck and a tail hanging down one side.
  const ring = new Mesh(new TorusGeometry(0.8, 0.16, 12, 36), scarf);
  ring.rotation.x = Math.PI / 2;
  ring.scale.set(1, 0.86, 1);
  ring.position.y = cy + 0.25;
  root.add(ring);
  const tail = new Mesh(new CapsuleGeometry(0.14, 0.55, 6, 12), scarf);
  tail.scale.set(1.3, 1, 0.45);
  tail.position.set(0.42, cy - 0.15, 0.72);
  tail.rotation.z = 0.15;
  root.add(tail);
  root.add(topLoop(navy, top - 0.02));
  facePatch.updateMatrixWorld(true);
  root.add(face(facePatch, { y: cy + 0.86, spread: 0.56, eye: 0.11, blush: "#ff9fb8" }));
  return { root, length: -(cy - H - 0.1), bodyRadius: 1.15 };
}

/** Cocoa: a warm mug of cocoa with a marshmallow and a curl of steam. */
export function cocoa(): CharmArt {
  const root = new Group();
  const hw = hardware();
  root.add(hw.group);
  const mug = enamel("#F25F5C", { roughness: 0.28 });
  const cream = enamel("#fff6ec", { roughness: 0.6 });
  const drink = enamel("#7A4A2E", { roughness: 0.4 });

  const top = hw.bottom - 0.08;
  // Steam: a small S-curve of puffs carrying the loop.
  const steamTop = top - 0.12;
  const steam = enamel("#ffffff", { roughness: 0.6 });
  [
    [0, 0, 0.13],
    [0.12, -0.22, 0.12],
    [0.02, -0.44, 0.11],
  ].forEach(([x, y, r]) => {
    const p = new Mesh(new SphereGeometry(r, 14, 10), steam);
    p.position.set(x, steamTop + y, 0);
    root.add(p);
  });
  const rimY = steamTop - 0.75;
  const R = 0.95;
  const H = 1.5;
  // Mug: an open cylinder with a thick rim, and the cocoa inside.
  const wall = new Mesh(new CylinderGeometry(R, R * 0.92, H, 40, 1, true), mug);
  wall.position.y = rimY - H / 2;
  root.add(wall);
  const bottom = new Mesh(new CylinderGeometry(R * 0.92, R * 0.92, 0.08, 40), mug);
  bottom.position.y = rimY - H;
  root.add(bottom);
  const rim = new Mesh(new TorusGeometry(R, 0.07, 10, 40), mug);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = rimY;
  root.add(rim);
  const surface = new Mesh(new CylinderGeometry(R - 0.05, R - 0.05, 0.05, 40), drink);
  surface.position.y = rimY - 0.12;
  root.add(surface);
  const mallow = new Mesh(new CylinderGeometry(0.28, 0.28, 0.3, 20), cream);
  mallow.position.set(-0.22, rimY - 0.02, 0.05);
  mallow.rotation.set(0.3, 0, 0.25);
  root.add(mallow);
  // Handle.
  const handle = new Mesh(new TorusGeometry(0.42, 0.11, 10, 24, Math.PI * 1.2), mug);
  handle.rotation.z = -Math.PI * 0.6;
  handle.position.set(R + 0.05, rimY - H / 2, 0);
  root.add(handle);
  // A heart on the front, and a face.
  wall.updateMatrixWorld(true);
  root.add(face(wall, { y: rimY - H / 2 + 0.05, spread: 0.6, eye: 0.12, eyes: "closed", blush: "#ffb3c4", smile: 0.13 }));
  root.add(topLoop(steam, steamTop + 0.08));
  return { root, length: -(rimY - H - 0.05), bodyRadius: 1.2 };
}
