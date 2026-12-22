// The mystery charms: surprises from the weekly mystery challenge.

import { CapsuleGeometry, ConeGeometry, CylinderGeometry, Group, LatheGeometry, Mesh, SphereGeometry, TorusGeometry, Vector2 } from "three";
import { enamel, face, hardware, onSurface, topLoop, type CharmArt } from "./kit";

const ball = (r: number) => new SphereGeometry(r, 40, 28);

/** Whale: a round little whale mid-spout. */
export function whale(): CharmArt {
  const root = new Group();
  const hw = hardware();
  root.add(hw.group);
  const blue = enamel("#5B9BE8", { roughness: 0.28 });
  const pale = enamel("#E9F6FF", { roughness: 0.35 });
  const spray = enamel("#9BE8F7", { roughness: 0.2 });
  const top = hw.bottom - 0.08;

  // The spout carries the loop: a stem and two curling drops.
  const stem = new Mesh(new CapsuleGeometry(0.09, 0.3, 6, 12), spray);
  stem.position.y = top - 0.3;
  root.add(stem);
  for (const s of [-1, 1]) {
    const curl = new Mesh(new TorusGeometry(0.2, 0.085, 10, 22, Math.PI), spray);
    curl.position.set(s * 0.2, top - 0.17, 0);
    root.add(curl);
    const drop = new Mesh(ball(0.1), spray);
    drop.scale.set(1, 1.25, 1);
    drop.position.set(s * 0.4, top - 0.26, 0);
    root.add(drop);
  }
  const cy = top - 1.35;
  const body = new Mesh(ball(1), blue);
  body.scale.set(1.18, 0.88, 0.92);
  body.position.y = cy;
  root.add(body);
  const belly = new Mesh(ball(0.92), pale);
  belly.scale.set(1.12, 0.66, 0.9);
  belly.position.set(0, cy - 0.27, 0.075);
  root.add(belly);
  // Fins, and a tail sweeping up on one side.
  for (const s of [-1, 1]) {
    const fin = new Mesh(ball(0.3), blue);
    fin.scale.set(1.25, 0.42, 0.7);
    fin.position.set(s * 1.05, cy - 0.38, 0.28);
    fin.rotation.z = -s * 0.55;
    root.add(fin);
  }
  const tail = new Mesh(new CapsuleGeometry(0.22, 0.5, 8, 16), blue);
  tail.position.set(1.14, cy + 0.33, -0.2);
  tail.rotation.z = -0.65;
  root.add(tail);
  for (const s of [-1, 1]) {
    const fluke = new Mesh(ball(0.28), blue);
    fluke.scale.set(1.35, 0.5, 0.6);
    fluke.position.set(1.4 + s * 0.24, cy + 0.76, -0.2);
    fluke.rotation.z = s * 0.5;
    root.add(fluke);
  }
  root.add(topLoop(spray, top - 0.02));
  body.updateMatrixWorld(true);
  root.add(face(body, { y: cy + 0.25, spread: 1.0, eye: 0.13, blush: "#FF9FB8", smile: 0.14 }));
  return { root, length: -(cy - 0.92), bodyRadius: 1.3 };
}

/** Mushroom: a red cap with cream spots over a sleepy face. */
export function mushroom(): CharmArt {
  const root = new Group();
  const hw = hardware();
  root.add(hw.group);
  const red = enamel("#EE5253", { roughness: 0.25 });
  const cream = enamel("#FFF4E2", { roughness: 0.5 });
  const top = hw.bottom - 0.08;
  const rim = top - 1.0;

  const pts: Vector2[] = [];
  for (let i = 0; i <= 26; i++) {
    const a = (i / 26) * (Math.PI / 2);
    pts.push(new Vector2(Math.sin(a) * 1.18 + 0.001, rim + Math.cos(a) * 1.0));
  }
  // The rolled rim, then under the cap to the stem.
  pts.push(new Vector2(1.16, rim - 0.12), new Vector2(1.04, rim - 0.2), new Vector2(0.5, rim - 0.1), new Vector2(0.001, rim - 0.08));
  const cap = new Mesh(new LatheGeometry(pts.reverse(), 52), red);
  root.add(cap);
  for (const [x, y, r] of [
    [0.02, 0.55, 0.25],
    [-0.62, 0.36, 0.19],
    [0.62, 0.32, 0.2],
    [-0.26, 0.15, 0.13],
    [0.3, 0.12, 0.1],
  ]) {
    const spot = new Mesh(ball(r), cream);
    spot.scale.z = 0.22;
    root.add(onSurface(cap, spot, x, rim + y, 0));
  }
  const stem = new Mesh(ball(0.68), cream);
  stem.scale.set(1, 1.08, 0.92);
  stem.position.y = rim - 0.55;
  root.add(stem);
  root.add(topLoop(red, top - 0.02));
  stem.updateMatrixWorld(true);
  root.add(face(stem, { y: rim - 0.58, spread: 0.52, eye: 0.09, eyes: "closed", blush: "#FF9FB0", smile: 0.09 }));
  return { root, length: -(rim - 1.3), bodyRadius: 1.2 };
}

/** Donut: pink icing, a bite of sprinkles and a smile. */
export function donut(): CharmArt {
  const root = new Group();
  const hw = hardware();
  root.add(hw.group);
  const dough = enamel("#E3A765", { roughness: 0.55, clearcoat: 0.3 });
  const icing = enamel("#FF9EC4", { roughness: 0.18 });
  const top = hw.bottom - 0.08;
  const R = 0.78;
  const T = 0.47;
  const cy = top - R - T;
  const ring = new Mesh(new TorusGeometry(R, T, 28, 64), dough);
  ring.position.y = cy;
  root.add(ring);
  // Icing: a second, slightly larger skin on the front with a wavy edge.
  const geo = new TorusGeometry(R, T * 1.05, 28, 96);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getY(i), p.getX(i));
    const edge = -0.02 + 0.07 * Math.sin(a * 7) + 0.04 * Math.sin(a * 4 + 1);
    // Behind the edge it tucks inside the dough.
    if (p.getZ(i) < edge) {
      const k = Math.max(0.8, 1 + (p.getZ(i) - edge) * 1.6);
      const r = Math.hypot(p.getX(i), p.getY(i));
      const rr = R + (r - R) * k;
      p.setXYZ(i, (p.getX(i) / r) * rr, (p.getY(i) / r) * rr, p.getZ(i) * k);
    }
  }
  geo.computeVertexNormals();
  const glaze = new Mesh(geo, icing);
  glaze.position.y = cy;
  root.add(glaze);
  const colors = ["#FFD84D", "#55DDF2", "#FFFFFF", "#9BE37A", "#B59CF0"].map((c) => enamel(c, { roughness: 0.3 }));
  for (let i = 0; i < 20; i++) {
    const a = i * 2.399;
    // Leave the lower middle clear for the face.
    if (Math.abs(Math.atan2(Math.sin(a + Math.PI / 2), Math.cos(a + Math.PI / 2))) < 0.62) continue;
    const r = R + ((i % 4) - 1.5) * 0.14;
    const holder = onSurface(glaze, new Group(), Math.cos(a) * r, cy + Math.sin(a) * r, 0.01);
    const s = new Mesh(new CapsuleGeometry(0.035, 0.12, 4, 8), colors[i % colors.length]);
    s.rotation.z = i * 1.3;
    holder.add(s);
    root.add(holder);
  }
  root.add(topLoop(dough, top - 0.02));
  glaze.updateMatrixWorld(true);
  root.add(face(glaze, { y: cy - R + 0.06, spread: 0.52, eye: 0.09, blush: "#FF5F92", smile: 0.08 }));
  return { root, length: -(cy - R - T), bodyRadius: 1.25 };
}

/** Cactus: a pocket cactus in a terracotta pot, in bloom. */
export function cactus(): CharmArt {
  const root = new Group();
  const hw = hardware();
  root.add(hw.group);
  const green = enamel("#58B368", { roughness: 0.4 });
  const pot = enamel("#E08E5B", { roughness: 0.6, clearcoat: 0.25 });
  const petal = enamel("#FF7FA8", { roughness: 0.35 });
  const gold = enamel("#FFD166", { roughness: 0.4 });
  const top = hw.bottom - 0.08;

  // A ribbed, rounded body.
  const geo = new CapsuleGeometry(0.62, 0.8, 16, 72);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const k = 1 + 0.055 * Math.cos(Math.atan2(z, x) * 12) * Math.min(1, Math.hypot(x, z) / 0.4);
    p.setX(i, x * k);
    p.setZ(i, z * k);
  }
  geo.computeVertexNormals();
  const cy = top - 1.12;
  const body = new Mesh(geo, green);
  body.position.y = cy;
  root.add(body);
  for (const s of [-1, 1]) {
    const y = cy + (s > 0 ? 0.12 : -0.12);
    const elbow = new Mesh(new CapsuleGeometry(0.19, 0.32, 8, 18), green);
    elbow.rotation.z = Math.PI / 2;
    elbow.position.set(s * 0.72, y, 0);
    const arm = new Mesh(new CapsuleGeometry(0.19, 0.3, 8, 18), green);
    arm.position.set(s * 0.95, y + 0.2, 0);
    root.add(elbow, arm);
  }
  // A flower beside the loop.
  const flower = new Group();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const leaf = new Mesh(ball(0.12), petal);
    leaf.scale.set(1.25, 0.8, 0.6);
    leaf.position.set(Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0);
    leaf.rotation.z = a;
    flower.add(leaf);
  }
  const heart = new Mesh(ball(0.1), gold);
  heart.position.z = 0.05;
  flower.add(heart);
  flower.position.set(0.32, top - 0.24, 0.4);
  flower.rotation.set(-0.5, 0.35, 0);
  root.add(flower);
  const potTop = cy - 0.72;
  const cup = new Mesh(new CylinderGeometry(0.8, 0.6, 0.72, 44), pot);
  cup.position.y = potTop - 0.4;
  const lip = new Mesh(new TorusGeometry(0.8, 0.12, 14, 48), pot);
  lip.rotation.x = Math.PI / 2;
  lip.position.y = potTop - 0.06;
  root.add(cup, lip, topLoop(green, top - 0.02));
  body.updateMatrixWorld(true);
  root.add(face(body, { y: cy + 0.02, spread: 0.5, eye: 0.09, blush: "#FF9FB0", smile: 0.09 }));
  return { root, length: -(potTop - 0.78), bodyRadius: 1.15 };
}

/** Ghost: a shy, softly glowing little ghost. */
export function ghost(): CharmArt {
  const root = new Group();
  const hw = hardware();
  root.add(hw.group);
  const sheet = enamel("#F4F1FF", { roughness: 0.3, emissive: "#B9A6FF", emissiveIntensity: 0.16 });
  const top = hw.bottom - 0.08;
  const R = 0.98;
  const dome = top - R;
  const hem = dome - 1.05;
  // A dome that falls to a wavy hem.
  const pts: Vector2[] = [];
  for (let i = 0; i <= 20; i++) {
    const a = (i / 20) * (Math.PI / 2);
    pts.push(new Vector2(Math.sin(a) * R + 0.001, dome + Math.cos(a) * R));
  }
  for (let i = 1; i <= 12; i++) pts.push(new Vector2(R + 0.1 * (i / 12) ** 2, dome + ((hem - dome) * i) / 12));
  pts.push(new Vector2(0.9, hem - 0.04), new Vector2(0.001, hem + 0.1));
  const geo = new LatheGeometry(pts.reverse(), 96);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const low = Math.max(0, Math.min(1, (dome - y) / (dome - hem)));
    const w = Math.cos(Math.atan2(z, x) * 7);
    const k = 1 + 0.06 * w * low * low;
    p.setXYZ(i, x * k, y - 0.13 * (w + 1) * low ** 3 * Math.min(1, Math.hypot(x, z) / 0.8), z * k);
  }
  geo.computeVertexNormals();
  const body = new Mesh(geo, sheet);
  body.scale.z = 0.86;
  root.add(body);
  for (const s of [-1, 1]) {
    const arm = new Mesh(ball(0.24), sheet);
    arm.scale.set(1.3, 0.8, 0.8);
    arm.position.set(s * 1.06, dome - 0.35, 0.22);
    arm.rotation.z = s * 0.6;
    root.add(arm);
  }
  root.add(topLoop(sheet, top - 0.02));
  body.updateMatrixWorld(true);
  root.add(face(body, { y: dome + 0.02, spread: 0.62, eye: 0.14, blush: "#FFA9C6" }));
  // A small round "oh".
  const mouth = new Mesh(ball(0.09), enamel("#18202c", { roughness: 0.3 }));
  mouth.scale.set(0.9, 1.2, 0.35);
  root.add(onSurface(body, mouth, 0, dome - 0.24, 0));
  return { root, length: -(hem - 0.28), bodyRadius: 1.2 };
}

/** Duck: the bath-time classic. */
export function duck(): CharmArt {
  const root = new Group();
  const hw = hardware();
  root.add(hw.group);
  const yellow = enamel("#FFD23F", { roughness: 0.22 });
  const orange = enamel("#FF8A3D", { roughness: 0.28 });
  const top = hw.bottom - 0.08;
  const headY = top - 0.76;
  const head = new Mesh(ball(0.78), yellow);
  head.scale.set(1.04, 1, 0.98);
  head.position.y = headY;
  root.add(head);
  const bodyY = headY - 1.12;
  const body = new Mesh(ball(1), yellow);
  body.scale.set(1.16, 0.76, 1);
  body.position.y = bodyY;
  root.add(body);
  for (const s of [-1, 1]) {
    const wing = new Mesh(ball(0.46), yellow);
    wing.scale.set(0.55, 0.78, 1.05);
    wing.position.set(s * 1.08, bodyY + 0.12, 0.02);
    wing.rotation.z = s * 0.35;
    root.add(wing);
  }
  // The bill: two flat lips.
  const upper = new Mesh(ball(0.25), orange);
  upper.scale.set(1.35, 0.42, 1);
  upper.position.set(0, headY - 0.14, 0.82);
  const lower = new Mesh(ball(0.19), orange);
  lower.scale.set(1.2, 0.4, 0.9);
  lower.position.set(0, headY - 0.26, 0.77);
  root.add(upper, lower);
  // A tuft of feathers behind the loop, and an upturned tail.
  const tail = new Mesh(new ConeGeometry(0.3, 0.6, 22), yellow);
  tail.position.set(0, bodyY + 0.42, -0.9);
  tail.rotation.x = -0.7;
  root.add(tail, topLoop(yellow, top - 0.02));
  head.updateMatrixWorld(true);
  root.add(face(head, { y: headY + 0.14, spread: 0.66, eye: 0.11, blush: "#FF9A6B" }));
  return { root, length: -(bodyY - 0.76), bodyRadius: 1.25 };
}
