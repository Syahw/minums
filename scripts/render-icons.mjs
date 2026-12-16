// Renders Minums' icon artwork (SVG → PNG). Run `npm run icons` to regenerate
// all platform icons (it then calls `tauri icon` for .icns/.ico/etc).
import { Resvg } from "@resvg/resvg-js";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = (p) => join(root, p);

const drop = (cx, cy, r) =>
  // A droplet: circle bottom of radius r, pointed top at cy - 2.35r.
  `M ${cx} ${cy - 2.35 * r}
   C ${cx + 0.25 * r} ${cy - 1.75 * r}, ${cx + r} ${cy - 0.95 * r}, ${cx + r} ${cy}
   A ${r} ${r} 0 0 1 ${cx - r} ${cy}
   C ${cx - r} ${cy - 0.95 * r}, ${cx - 0.25 * r} ${cy - 1.75 * r}, ${cx} ${cy - 2.35 * r} Z`;

// ── the app icon: "Minums Aqua" (Tumbler Pals) ─────────────────────────
// A brand-aqua tumbler with a face, Teddy and Droplet hanging from its handle,
// on a sky → aqua → mint tile. macOS grid: an 824 tile at (100, 100), 186 corners.
const TILE = 'x="100" y="100" width="824" height="824" rx="186"';

// A tiny kawaii face: eyes, smile, blush. s = scale.
const face = (cx, cy, s, ink = "#2a2f3a", blush = "#ff8fb1") => `
  <ellipse cx="${cx - 30 * s}" cy="${cy + 20 * s}" rx="${13 * s}" ry="${8 * s}" fill="${blush}" opacity=".7"/>
  <ellipse cx="${cx + 30 * s}" cy="${cy + 20 * s}" rx="${13 * s}" ry="${8 * s}" fill="${blush}" opacity=".7"/>
  <circle cx="${cx - 20 * s}" cy="${cy}" r="${7 * s}" fill="${ink}"/>
  <circle cx="${cx + 20 * s}" cy="${cy}" r="${7 * s}" fill="${ink}"/>
  <circle cx="${cx - 18 * s}" cy="${cy - 2.5 * s}" r="${2.2 * s}" fill="#fff"/>
  <circle cx="${cx + 22 * s}" cy="${cy - 2.5 * s}" r="${2.2 * s}" fill="#fff"/>
  <path d="M ${cx - 9 * s} ${cy + 13 * s} Q ${cx} ${cy + 22 * s} ${cx + 9 * s} ${cy + 13 * s}" fill="none" stroke="${ink}" stroke-width="${4 * s}" stroke-linecap="round"/>`;

// Keyring hardware: a ring and a short chain from (x, y) down `len`.
const ring = (x, y, len, s = 1) => `
  <circle cx="${x}" cy="${y}" r="${17 * s}" fill="none" stroke="#e6ebf2" stroke-width="${7 * s}"/>
  <circle cx="${x}" cy="${y}" r="${17 * s}" fill="none" stroke="#9aa6b8" stroke-width="${2 * s}" opacity=".6"/>
  ${Array.from({ length: Math.max(1, Math.round(len / (22 * s))) }, (_, i) =>
    `<ellipse cx="${x}" cy="${y + 26 * s + i * 22 * s}" rx="${6 * s}" ry="${10 * s}" fill="none" stroke="#dfe5ee" stroke-width="${4.5 * s}"/>`).join("")}`;

// Charms, centred at (x, y) for the body; s = scale.
const charmDrop = (x, y, s, c1 = "#bff3ff", c2 = "#55DDF2") => `
  <defs><linearGradient id="cd${x}${y}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
  <path d="${drop(x, y + 20 * s, 46 * s)}" fill="url(#cd${x}${y})" stroke="#ffffff" stroke-opacity=".7" stroke-width="${4 * s}"/>
  <ellipse cx="${x - 18 * s}" cy="${y - 20 * s}" rx="${8 * s}" ry="${16 * s}" transform="rotate(25 ${x - 18 * s} ${y - 20 * s})" fill="#fff" opacity=".6"/>
  ${face(x, y + 22 * s, 0.75 * s)}`;
const charmBear = (x, y, s) => `
  <circle cx="${x - 34 * s}" cy="${y - 32 * s}" r="${18 * s}" fill="#e9b98a"/><circle cx="${x + 34 * s}" cy="${y - 32 * s}" r="${18 * s}" fill="#e9b98a"/>
  <circle cx="${x - 34 * s}" cy="${y - 32 * s}" r="${8 * s}" fill="#f7d9bd"/><circle cx="${x + 34 * s}" cy="${y - 32 * s}" r="${8 * s}" fill="#f7d9bd"/>
  <circle cx="${x}" cy="${y}" r="${48 * s}" fill="#f0c597" stroke="#fff" stroke-opacity=".6" stroke-width="${4 * s}"/>
  <ellipse cx="${x}" cy="${y + 18 * s}" rx="${20 * s}" ry="${14 * s}" fill="#fbe6d2"/>
  ${face(x, y + 4 * s, 0.7 * s, "#3b2a1d", "#ff9fb0")}`;

// A cute tumbler (lid, straw, handle, face). Colours are parameters.
function tumbler({ body = "#7fe3f5", body2 = "#3fc0dd", lid = "#ffffff", lidShade = "#dfe8f1", straw = "#ff7fa8", band = "#ffffff", handle = true, x = 0 } = {}) {
  const o = (v) => v + x;
  return `
  <defs>
    <linearGradient id="tb${x}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${body2}"/><stop offset=".45" stop-color="${body}"/><stop offset="1" stop-color="${body2}"/></linearGradient>
    <linearGradient id="tl${x}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${lid}"/><stop offset="1" stop-color="${lidShade}"/></linearGradient>
  </defs>
  <rect x="${o(556)}" y="158" width="38" height="200" rx="19" transform="rotate(18 ${o(575)} 330)" fill="${straw}"/>
  <rect x="${o(556)}" y="158" width="12" height="200" rx="6" transform="rotate(18 ${o(575)} 330)" fill="#fff" opacity=".35"/>
  ${handle ? `<path d="M ${o(660)} 430 C ${o(790)} 420, ${o(800)} 640, ${o(640)} 660" fill="none" stroke="${body2}" stroke-width="40" stroke-linecap="round"/>
  <path d="M ${o(660)} 430 C ${o(790)} 420, ${o(800)} 640, ${o(640)} 660" fill="none" stroke="#fff" stroke-opacity=".25" stroke-width="10" stroke-linecap="round" transform="translate(-6 -6)"/>` : ""}
  <path d="M ${o(352)} 392 L ${o(672)} 392 L ${o(636)} 800 Q ${o(632)} 846 ${o(588)} 846 L ${o(436)} 846 Q ${o(392)} 846 ${o(388)} 800 Z" fill="url(#tb${x})"/>
  <rect x="${o(366)}" y="520" width="292" height="40" fill="${band}" opacity=".9"/>
  <path d="M ${o(392)} 410 L ${o(410)} 800" stroke="#fff" stroke-opacity=".35" stroke-width="14" stroke-linecap="round"/>
  <rect x="${o(332)}" y="330" width="360" height="78" rx="30" fill="url(#tl${x})"/>
  <rect x="${o(372)}" y="300" width="280" height="46" rx="22" fill="${lid}"/>
  ${face(o(512), 660, 1.25)}`;
}


// Tumbler Pals, refined: a soft floor shadow, sparkles, a larger face, and charms sized to read at Dock size.
const sparkle = (x, y, r, c = "#fff") => `<path d="M ${x} ${y - r} Q ${x + r * .18} ${y - r * .18} ${x + r} ${y} Q ${x + r * .18} ${y + r * .18} ${x} ${y + r} Q ${x - r * .18} ${y + r * .18} ${x - r} ${y} Q ${x - r * .18} ${y - r * .18} ${x} ${y - r} Z" fill="${c}"/>`;
const pals = ({ id, bg, tumb, charms }) => `
  <defs><linearGradient id="bg${id}" x1="0" y1="0" x2="1" y2="1">${bg.map((c, k) => `<stop offset="${k / (bg.length - 1)}" stop-color="${c}"/>`).join("")}</linearGradient>
  <radialGradient id="sh${id}" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#3a4a6a" stop-opacity=".22"/><stop offset="1" stop-color="#3a4a6a" stop-opacity="0"/></radialGradient></defs>
  <rect ${TILE} fill="url(#bg${id})"/>
  <rect x="100.5" y="100.5" width="823" height="823" rx="185.5" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="3"/>
  ${sparkle(236, 250, 30)}${sparkle(800, 236, 20)}${sparkle(214, 520, 14)}${sparkle(820, 860, 16)}
  <circle cx="300" cy="190" r="9" fill="#fff" opacity=".8"/><circle cx="196" cy="760" r="12" fill="#fff" opacity=".7"/>
  <ellipse cx="464" cy="864" rx="190" ry="26" fill="url(#sh${id})"/>
  ${tumbler({ ...tumb, x: -48 })}
  ${charms}`;

const appIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${pals({
  id: "a",
  bg: ["#dff6ff", "#a9ecf7", "#c7f7e2"],
  tumb: { body: "#8ef0ff", body2: "#38bfdc", lid: "#d7c6ff", lidShade: "#b49bf5", straw: "#ff8fb4", band: "#ffffff" },
  charms: `${ring(712, 548, 40)}${charmBear(718, 684, 1.3)}${ring(636, 668, 70, 0.85)}${charmDrop(630, 812, 0.95, "#e9fbff", "#55DDF2")}`,
})}</svg>`;

const trayTemplate = (size) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 44 44">
  <defs><clipPath id="c"><path d="${drop(22, 28, 10)}"/></clipPath></defs>
  <path d="${drop(22, 28, 10)}" fill="none" stroke="#000" stroke-width="3" stroke-linejoin="round"/>
  <g clip-path="url(#c)"><rect x="0" y="26" width="44" height="20" fill="#000"/></g>
</svg>`;

const trayColor = (size) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32">
  <defs>
    <linearGradient id="w" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#7fe6ff"/><stop offset="1" stop-color="#2f7bff"/>
    </linearGradient>
  </defs>
  <path d="${drop(16, 20.5, 8.2)}" fill="url(#w)"/>
  <ellipse cx="13.2" cy="18" rx="1.6" ry="3.2" transform="rotate(20 13.2 18)" fill="#fff" fill-opacity="0.55"/>
</svg>`;

function render(svg, file, width) {
  const png = new Resvg(svg, { fitTo: { mode: "width", value: width } }).render().asPng();
  mkdirSync(dirname(out(file)), { recursive: true });
  writeFileSync(out(file), png);
  console.log("wrote", file);
}

render(appIcon, "src-tauri/icons/app-icon.png", 1024);
render(trayTemplate(44), "src-tauri/icons/tray-template.png", 44);
render(trayColor(32), "src-tauri/icons/tray.png", 32);
render(appIcon, "public/minums.png", 256);
writeFileSync(out("public/minums.svg"), appIcon.trim());
