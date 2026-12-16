import { CapsuleGeometry, Group, Mesh, SphereGeometry } from "three";
import { enamel, face, hardware, plush, topLoop, type CharmArt } from "./kit";

/** Teddy: a small seated plush bear with a stitched-felt muzzle and a bow. */
export function teddy(): CharmArt {
  const root = new Group();
  const hw = hardware();
  root.add(hw.group);

  const fur = plush("#C8955E", "#f3d2a8");
  const light = plush("#F1DCBF", "#fff4e4");
  const nose = enamel("#3b2a22", { roughness: 0.25 });

  const top = hw.bottom - 0.12;
  const bear = new Group();
  root.add(bear);

  // Head.
  const headR = 0.95;
  const hy = top - headR + 0.02;
  const head = new Mesh(new SphereGeometry(headR, 44, 32), fur);
  head.scale.set(1.06, 0.96, 0.94);
  head.position.y = hy;
  bear.add(head);
  for (const s of [-1, 1]) {
    const ear = new Mesh(new SphereGeometry(0.36, 24, 18), fur);
    ear.scale.set(1, 1, 0.62);
    ear.position.set(s * 0.74, hy + 0.66, -0.06);
    bear.add(ear);
    const inner = new Mesh(new SphereGeometry(0.22, 20, 14), light);
    inner.scale.set(1, 1, 0.4);
    inner.position.set(s * 0.74, hy + 0.64, 0.14);
    bear.add(inner);
  }
  // Muzzle and nose.
  const muzzle = new Mesh(new SphereGeometry(0.4, 28, 20), light);
  muzzle.scale.set(1.12, 0.82, 0.62);
  muzzle.position.set(0, hy - 0.3, 0.74);
  bear.add(muzzle);
  const n = new Mesh(new SphereGeometry(0.13, 18, 12), nose);
  n.scale.set(1.3, 0.9, 0.8);
  n.position.set(0, hy - 0.18, 0.98);
  bear.add(n);

  // Body, sitting, with a lighter belly.
  const by = hy - headR - 0.62;
  const body = new Mesh(new SphereGeometry(0.78, 36, 26), fur);
  body.scale.set(1, 1.02, 0.9);
  body.position.y = by;
  bear.add(body);
  const belly = new Mesh(new SphereGeometry(0.48, 28, 20), light);
  belly.scale.set(1, 1.05, 0.5);
  belly.position.set(0, by - 0.06, 0.5);
  bear.add(belly);
  // Arms resting forward, legs sticking out in front.
  for (const s of [-1, 1]) {
    const arm = new Mesh(new CapsuleGeometry(0.2, 0.42, 6, 14), fur);
    arm.position.set(s * 0.68, by + 0.05, 0.22);
    arm.rotation.set(0.5, 0, s * 0.55);
    bear.add(arm);
    const leg = new Mesh(new CapsuleGeometry(0.24, 0.32, 6, 14), fur);
    leg.position.set(s * 0.4, by - 0.62, 0.42);
    leg.rotation.x = Math.PI / 2 - 0.3;
    bear.add(leg);
    const pad = new Mesh(new SphereGeometry(0.17, 18, 12), light);
    pad.scale.set(1, 1, 0.35);
    pad.position.set(s * 0.4, by - 0.74, 0.74);
    bear.add(pad);
  }
  // A little aqua bow at the neck: the Minums touch.
  const bowMat = enamel("#55DDF2", { roughness: 0.3 });
  for (const s of [-1, 1]) {
    const wing = new Mesh(new SphereGeometry(0.2, 18, 12), bowMat);
    wing.scale.set(1.3, 0.75, 0.55);
    wing.position.set(s * 0.22, hy - headR + 0.1, 0.68);
    wing.rotation.z = s * 0.25;
    bear.add(wing);
  }
  const knot = new Mesh(new SphereGeometry(0.1, 14, 10), bowMat);
  knot.position.set(0, hy - headR + 0.1, 0.76);
  bear.add(knot);

  root.add(topLoop(fur, top - 0.02));
  head.updateMatrixWorld(true);
  root.add(face(head, { y: hy + 0.08, spread: 0.66, eye: 0.12, blush: "#f29a8a" }));
  return { root, length: -(by - 0.9), bodyRadius: 1.05 };
}
