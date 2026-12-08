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

const appIcon = `
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1d222b"/>
      <stop offset="1" stop-color="#090b0f"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.62" r="0.5">
      <stop offset="0" stop-color="#2bb8ff" stop-opacity="0.35"/>
      <stop offset="1" stop-color="#2bb8ff" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="water" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#8ef0ff"/>
      <stop offset="0.55" stop-color="#38b6ff"/>
      <stop offset="1" stop-color="#2f6bff"/>
    </linearGradient>
    <linearGradient id="glass" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.16"/>
      <stop offset="1" stop-color="#ffffff" stop-opacity="0.04"/>
    </linearGradient>
    <clipPath id="dropClip"><path d="${drop(512, 676, 190)}"/></clipPath>
  </defs>
  <rect x="100" y="100" width="824" height="824" rx="186" fill="url(#bg)"/>
  <rect x="100.5" y="100.5" width="823" height="823" rx="185.5" fill="none" stroke="#ffffff" stroke-opacity="0.08"/>
  <rect x="100" y="100" width="824" height="824" rx="186" fill="url(#glow)"/>
  <!-- the island -->
  <rect x="402" y="152" width="220" height="44" rx="22" fill="#000" stroke="#ffffff" stroke-opacity="0.07"/>
  <circle cx="432" cy="174" r="8" fill="#5fd4ff"/>
  <path d="${drop(512, 676, 190)}" fill="url(#glass)" stroke="#ffffff" stroke-opacity="0.18" stroke-width="4"/>
  <g clip-path="url(#dropClip)">
    <path d="M 280 640 Q 350 600 420 640 T 560 640 T 700 640 T 840 640 V 900 H 280 Z" fill="url(#water)"/>
    <path d="M 280 652 Q 350 620 420 652 T 560 652 T 700 652 T 840 652" fill="none" stroke="#d8fbff" stroke-opacity="0.6" stroke-width="6"/>
  </g>
  <ellipse cx="446" cy="600" rx="24" ry="56" transform="rotate(20 446 600)" fill="#ffffff" fill-opacity="0.28"/>
</svg>`;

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
