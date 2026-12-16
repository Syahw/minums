import { ExtrudeGeometry, Group, Mesh, Path, Shape, TorusGeometry } from "three";
import { enamel, face, hardware, metal, type CharmArt } from "./kit";

/** A puffy (heavily bevelled) extrusion, centred front to back. */
export function puffy(shape: Shape, depth: number, bevel: number) {
  const g = new ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.9,
    bevelSegments: 6,
    curveSegments: 36,
  });
  g.translate(0, 0, -depth / 2);
  g.computeVertexNormals();
  return g;
}

export function starShape(outer: number, inner: number) {
  const s = new Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? inner : outer;
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i) s.lineTo(x, y);
    else s.moveTo(x, y);
  }
  s.closePath();
  return s;
}

/**
 * Moonlight: a sleepy crescent moon, with a little star hanging from its
 * lower tip on its own ring (named "star" so it can sway on its own).
 */
export function moonlight(): CharmArt {
  const root = new Group();
  const hw = hardware();
  root.add(hw.group);

  // Crescent: the outer disc minus an offset inner disc, as one closed outline.
  const R = 1.55;
  const ri = 1.3;
  const off = { x: 0.78, y: 0.32 };
  // Where the two circles cross (the crescent's tips).
  const d = Math.hypot(off.x, off.y);
  const a = (R * R - ri * ri + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, R * R - a * a));
  const ux = off.x / d;
  const uy = off.y / d;
  const p1 = { x: a * ux - h * uy, y: a * uy + h * ux };
  const p2 = { x: a * ux + h * uy, y: a * uy - h * ux };
  const ang = (p: { x: number; y: number }, cx = 0, cy = 0) => Math.atan2(p.y - cy, p.x - cx);
  const crescent = new Shape();
  crescent.absarc(0, 0, R, ang(p1), ang(p2) + Math.PI * 2, false);
  const inner = new Path();
  inner.absarc(off.x, off.y, ri, ang(p2, off.x, off.y), ang(p1, off.x, off.y), true);
  crescent.curves.push(...inner.curves);
  crescent.closePath();

  const moonMat = enamel("#FFE38A", { roughness: 0.3, emissive: "#ffcf4d", emissiveIntensity: 0.12 });
  const moon = new Mesh(puffy(crescent, 0.5, 0.26), moonMat);
  // Hang from the upper tip: rotate so that tip points straight up.
  const tip = p1.y > p2.y ? p1 : p2;
  const low = tip === p1 ? p2 : p1;
  const holder = new Group();
  moon.position.set(-tip.x, -tip.y, 0);
  holder.add(moon);
  const top = hw.bottom - 0.18;
  holder.position.y = top;
  // Hang it naturally: turn until the centre of mass is under the hook.
  const outline = crescent.getPoints(64);
  let area = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < outline.length; i++) {
    const p = outline[i];
    const q = outline[(i + 1) % outline.length];
    const cross = p.x * q.y - q.x * p.y;
    area += cross;
    cx += (p.x + q.x) * cross;
    cy += (p.y + q.y) * cross;
  }
  cx /= 3 * area;
  cy /= 3 * area;
  const toMass = { x: cx - tip.x, y: cy - tip.y };
  holder.rotation.z = -Math.atan2(toMass.x, -toMass.y);
  root.add(holder);
  const loop = new Mesh(new TorusGeometry(0.15, 0.055, 8, 20), moonMat);
  loop.position.set(0, top + 0.1, 0);
  root.add(loop);

  root.updateMatrixWorld(true);
  // The face sits on the thick part of the crescent (left, facing out).
  const fx = -0.82;
  const fy = -0.1;
  const fw = moon.localToWorld(moon.position.clone().set(fx, fy, 0));
  root.add(face(moon, { x: fw.x, y: fw.y, spread: 0.46, eye: 0.11, eyes: "closed", blush: "#ffb38a", smile: 0.1 }));

  // The star, on a jump ring at the lower tip.
  const lowW = moon.localToWorld(moon.position.clone().set(low.x, low.y, 0));
  const starPivot = new Group();
  starPivot.name = "star";
  starPivot.position.copy(lowW);
  // Two small links so the star dangles clear of the horn.
  const steel = metal();
  for (let i = 0; i < 2; i++) {
    const link = new Mesh(new TorusGeometry(0.13, 0.04, 8, 18), steel);
    link.scale.set(0.8, 1.35, 1);
    link.position.y = -0.12 - i * 0.3;
    link.rotation.y = i % 2 ? 0 : Math.PI / 2;
    starPivot.add(link);
  }
  const star = new Mesh(puffy(starShape(0.62, 0.3), 0.18, 0.12), enamel("#8EC9FF", { roughness: 0.28, emissive: "#5aa9ff", emissiveIntensity: 0.15 }));
  star.position.y = -1.25;
  starPivot.add(star);
  root.add(starPivot);

  return { root, length: -(lowW.y - 1.9), bodyRadius: 1.5 };
}
