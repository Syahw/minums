// Drawing the share card: the backdrop, the streak behind the bottle, the
// bottle itself (copied from the 3D canvas) and its name. Nothing about how
// much you drank is on it.

export const FORMATS = {
  post: { label: "Post", w: 1080, h: 1350 },
  story: { label: "Story", w: 1080, h: 1920 },
} as const;
export type Format = keyof typeof FORMATS;

interface Backdrop {
  label: string;
  /** Top, bottom, and the glow behind the bottle. */
  top: string;
  bottom: string;
  glow: string;
  ink: string;
}

export const BACKDROPS = {
  deep: { label: "Deep sea", top: "#0b2136", bottom: "#050d18", glow: "rgba(70, 190, 240, 0.42)", ink: "#ffffff" },
  lagoon: { label: "Lagoon", top: "#7fe3ee", bottom: "#1f8fc9", glow: "rgba(255, 255, 255, 0.5)", ink: "#06283d" },
  sunset: { label: "Sunset", top: "#ffb37a", bottom: "#8d3b7e", glow: "rgba(255, 226, 170, 0.55)", ink: "#ffffff" },
  paper: { label: "Paper", top: "#ffffff", bottom: "#dce8f0", glow: "rgba(130, 210, 240, 0.4)", ink: "#12283a" },
} satisfies Record<string, Backdrop>;
export type BackdropId = keyof typeof BACKDROPS;

export interface CardContent {
  format: Format;
  backdrop: BackdropId;
  /** Days, or 0 to leave the streak off. */
  streak: number;
  /** The bottle's name, or null to leave it off. */
  name: string | null;
}

/** How the bottle sits in the 3D canvas so it leaves room for the words below. */
export const FRAMING = { size: 0.84, down: -0.075 };

const FONT = '"SF Pro Rounded", ui-rounded, system-ui, -apple-system, "Segoe UI", sans-serif';

/** The largest font size up to `size` at which `text` is at most `width` wide. */
function fit(g: CanvasRenderingContext2D, text: string, weight: number, size: number, width: number) {
  g.font = `${weight} ${size}px ${FONT}`;
  const w = g.measureText(text).width;
  if (w > width) g.font = `${weight} ${Math.floor((size * width) / w)}px ${FONT}`;
}

export function drawCard(g: CanvasRenderingContext2D, bottle: HTMLCanvasElement | null, c: CardContent) {
  const { w, h } = FORMATS[c.format];
  const b = BACKDROPS[c.backdrop];
  const middle = h * (0.5 + FRAMING.down);
  g.globalAlpha = 1;
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, b.top);
  sky.addColorStop(1, b.bottom);
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  const glow = g.createRadialGradient(w / 2, middle, 0, w / 2, middle, w * 0.72);
  glow.addColorStop(0, b.glow);
  glow.addColorStop(1, b.glow.replace(/[\d.]+\)$/, "0)"));
  g.fillStyle = glow;
  g.fillRect(0, 0, w, h);

  g.fillStyle = b.ink;
  g.textAlign = "center";
  if (c.streak > 0) {
    const n = String(c.streak);
    g.globalAlpha = 0.16;
    g.textBaseline = "middle";
    // Wider than the bottle, so it reads on both sides of it.
    fit(g, n, 800, n.length === 1 ? 1000 : 860, w * 0.94);
    g.fillText(n, w / 2, middle);
    g.globalAlpha = 1;
  }
  if (bottle && bottle.width) g.drawImage(bottle, 0, 0, w, h);

  g.fillStyle = b.ink;
  g.textBaseline = "alphabetic";
  let y = h * (c.format === "story" ? 0.862 : 0.872);
  if (c.name) {
    fit(g, c.name, 700, 66, w - 160);
    g.fillText(c.name, w / 2, y);
    y += 58;
  }
  if (c.streak > 0) {
    g.globalAlpha = 0.86;
    g.font = `600 40px ${FONT}`;
    g.fillText(`${c.streak}-day streak`, w / 2, y);
  }
  g.globalAlpha = 0.62;
  g.font = `500 28px ${FONT}`;
  g.fillText("Made with Minums", w / 2, h * 0.965);
  g.globalAlpha = 1;
}
