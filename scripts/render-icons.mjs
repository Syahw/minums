// Renders Minums' icon artwork (SVG → PNG). Run `npm run icons` to regenerate
// all platform icons. That runs three steps, in this order:
//   1. this script: the desktop tile, tray icons and web logo
//   2. `tauri icon`: .icns/.ico/etc. (it also writes mobile icons from the tile)
//   3. this script with --mobile: replaces those with proper iOS and Android ones
import { Resvg } from "@resvg/resvg-js";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync } from "node:zlib";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = (p) => join(root, p);

const drop = (cx, cy, r) =>
  // A droplet: circle bottom of radius r, pointed top at cy - 2.35r.
  `M ${cx} ${cy - 2.35 * r}
   C ${cx + 0.25 * r} ${cy - 1.75 * r}, ${cx + r} ${cy - 0.95 * r}, ${cx + r} ${cy}
   A ${r} ${r} 0 0 1 ${cx - r} ${cy}
   C ${cx - r} ${cy - 0.95 * r}, ${cx - 0.25 * r} ${cy - 1.75 * r}, ${cx} ${cy - 2.35 * r} Z`;

// ── the app icon: "Tumbler buddy" ──────────────────────────────────────
// A smiling tumbler, half full, on a sky → deep blue field. Drawn on a 1024
// square; background and foreground stay separate for Android's adaptive icon.
const CUP = "M308 392H716L672 796Q664 862 598 862H426Q360 862 352 796Z";
const INK = "#0B2A5B";
const BLUSH = "#FF8FB0";
const defs = `<defs>
  <linearGradient id="bg" gradientUnits="userSpaceOnUse" x1="200" y1="0" x2="824" y2="1024"><stop offset="0" stop-color="#36C9FA"/><stop offset="1" stop-color="#0A63E9"/></linearGradient>
  <radialGradient id="glow" gradientUnits="userSpaceOnUse" cx="330" cy="190" r="620"><stop offset="0" stop-color="#B8F6FF" stop-opacity=".55"/><stop offset="1" stop-color="#B8F6FF" stop-opacity="0"/></radialGradient>
  <linearGradient id="body" gradientUnits="userSpaceOnUse" x1="0" y1="392" x2="0" y2="862"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#DDF3FF"/></linearGradient>
  <linearGradient id="water" gradientUnits="userSpaceOnUse" x1="0" y1="540" x2="0" y2="862"><stop offset="0" stop-color="#7BE3FF"/><stop offset="1" stop-color="#2FB2F7"/></linearGradient>
  <linearGradient id="lid" gradientUnits="userSpaceOnUse" x1="0" y1="290" x2="0" y2="420"><stop offset="0" stop-color="#CFC0FF"/><stop offset="1" stop-color="#9C86F5"/></linearGradient>
  <linearGradient id="straw" gradientUnits="userSpaceOnUse" x1="560" y1="130" x2="560" y2="320"><stop offset="0" stop-color="#FF9DBB"/><stop offset="1" stop-color="#FF6B96"/></linearGradient>
  <filter id="shadow" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="26" stdDeviation="30" flood-color="#04318A" flood-opacity=".38"/></filter>
  <clipPath id="cup"><path d="${CUP}"/></clipPath>
</defs>`;

const background = `<rect width="1024" height="1024" fill="url(#bg)"/><rect width="1024" height="1024" fill="url(#glow)"/>`;

const buddy = `
  <g filter="url(#shadow)">
    <path d="M552 330L590 150" stroke="url(#straw)" stroke-width="58" stroke-linecap="round"/>
    <path d="${CUP}" fill="url(#body)"/>
    <g clip-path="url(#cup)">
      <path d="M280 566Q396 506 512 556T744 546V880H280Z" fill="url(#water)"/>
      <path d="M340 392H384L418 862H378Z" fill="#fff" opacity=".38"/>
    </g>
    <rect x="318" y="262" width="388" height="100" rx="42" fill="#B7A4FB"/>
    <rect x="272" y="314" width="480" height="104" rx="46" fill="url(#lid)"/>
    <rect x="312" y="332" width="210" height="18" rx="9" fill="#fff" opacity=".55"/>
  </g>
  <circle cx="430" cy="662" r="31" fill="${INK}"/><circle cx="594" cy="662" r="31" fill="${INK}"/>
  <circle cx="440" cy="651" r="10" fill="#fff"/><circle cx="604" cy="651" r="10" fill="#fff"/>
  <path d="M476 685Q512 740 548 685" fill="none" stroke="${INK}" stroke-width="18" stroke-linecap="round"/>
  <ellipse cx="387" cy="707" rx="26" ry="16" fill="${BLUSH}"/><ellipse cx="637" cy="707" rx="26" ry="16" fill="${BLUSH}"/>`;

// One colour, for Android 13+ themed icons: the face is cut out.
const buddyMono = `
  <path d="M552 262L590 150" stroke="#000" stroke-width="58" stroke-linecap="round"/>
  <rect x="272" y="270" width="480" height="104" rx="46"/>
  <path fill-rule="evenodd" d="M308 408H716L672 796Q664 862 598 862H426Q360 862 352 796ZM399 640a31 31 0 1 0 62 0a31 31 0 1 0-62 0M563 640a31 31 0 1 0 62 0a31 31 0 1 0-62 0M468 690Q512 770 556 690Z"/>`;

const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${defs}${body}</svg>`;
const art = background + buddy;

// Clip the artwork to a w-wide shape with corner radius r, centred on the canvas.
const tile = (w, r) => {
  const o = (1024 - w) / 2;
  return svg(`<clipPath id="tile"><rect width="1024" height="1024" rx="${(r * 1024) / w}"/></clipPath>
  <g transform="translate(${o} ${o}) scale(${w / 1024})"><g clip-path="url(#tile)">${art}</g></g>`);
};

// macOS grid: an 824 tile at (100, 100) with 186 corners.
const appIcon = tile(824, 186);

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

const raster = (source, width) =>
  new Resvg(source, { fitTo: { mode: "width", value: width }, font: { loadSystemFonts: false } }).render();

function write(file, data) {
  mkdirSync(dirname(out(file)), { recursive: true });
  writeFileSync(out(file), data);
  console.log("wrote", file);
}
const render = (source, file, width) => write(file, raster(source, width).asPng());

// App Store Connect rejects icons with an alpha channel, so write RGB, not RGBA.
function opaquePng(source, w) {
  const { pixels } = raster(source, w);
  const raw = Buffer.alloc(w * (w * 3 + 1));
  for (let y = 0, o = 0; y < w; y++) {
    raw[o++] = 0; // no row filter
    for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) raw[o++] = pixels[(y * w + x) * 4 + k];
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const len = Buffer.alloc(4);
    const crc = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(w, 4);
  ihdr.set([8, 2, 0, 0, 0], 8); // 8-bit RGB
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([signature, chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

function desktopAndWeb() {
  render(appIcon, "src-tauri/icons/app-icon.png", 1024);
  render(trayTemplate(44), "src-tauri/icons/tray-template.png", 44);
  render(trayColor(32), "src-tauri/icons/tray.png", 32);
  for (const dir of ["public", "website/public"]) {
    render(appIcon, `${dir}/minums.png`, 256);
    write(`${dir}/minums.svg`, appIcon);
  }
}

// iOS wants a full, opaque square: the system rounds the corners itself.
function ios() {
  const dir = "src-tauri/gen/apple/Assets.xcassets/AppIcon.appiconset";
  if (!existsSync(out(dir))) return console.log("skipped iOS (run `tauri ios init` first)");
  const { images } = JSON.parse(readFileSync(out(`${dir}/Contents.json`), "utf8"));
  for (const { size, scale, filename } of images)
    write(`${dir}/${filename}`, opaquePng(svg(art), Math.round(parseFloat(size) * parseFloat(scale))));
}

function android() {
  const res = "src-tauri/gen/android/app/src/main/res";
  if (!existsSync(out(res))) return console.log("skipped Android (run `tauri android init` first)");
  // An adaptive layer is 108dp but only its central 72dp shows, so shrink by 2/3.
  const layer = (body) => svg(`<g transform="translate(170.667 170.667) scale(.666667)">${body}</g>`);
  for (const [density, k] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
    const dir = `${res}/mipmap-${density}`;
    render(svg(background), `${dir}/ic_launcher_background.png`, 108 * k);
    render(layer(buddy), `${dir}/ic_launcher_foreground.png`, 108 * k);
    render(layer(buddyMono), `${dir}/ic_launcher_monochrome.png`, 108 * k);
    // Android 7 and older have no adaptive icons.
    render(tile(960, 200), `${dir}/ic_launcher.png`, 48 * k);
    render(tile(960, 480), `${dir}/ic_launcher_round.png`, 48 * k);
  }
  const adaptive = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
    <monochrome android:drawable="@mipmap/ic_launcher_monochrome" />
</adaptive-icon>
`;
  write(`${res}/mipmap-anydpi-v26/ic_launcher.xml`, adaptive);
  write(`${res}/mipmap-anydpi-v26/ic_launcher_round.xml`, adaptive);
}

if (process.argv.includes("--mobile")) {
  ios();
  android();
} else {
  desktopAndWeb();
}
