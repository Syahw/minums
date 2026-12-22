import { useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";

const COLORS = ["#55DDF2", "#FF8FA3", "#FFC94D", "#B59CF0", "#7BE0B0", "#FFFFFF", "#FF7A59"];
const PIECES = 110;
const SECONDS = 3.2;

/** Confetti over the nearest positioned parent, once for every new `play` (0: never). */
export function Confetti({ play }: { play: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const still = useReducedMotion();
  // Not for a goal reached before this was on screen.
  const played = useRef(play);
  useEffect(() => {
    const canvas = ref.current;
    if (play === played.current || !canvas) return;
    played.current = play;
    const g = canvas.getContext("2d");
    if (still || !g) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    canvas.width = w * ratio;
    canvas.height = h * ratio;
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    // Two poppers, one at each side, aimed up and inward.
    const pieces = Array.from({ length: PIECES }, (_, i) => {
      const left = i % 2 === 0;
      const angle = rnd(0.9, 1.45);
      const speed = rnd(0.9, 2) * h;
      return {
        x: left ? -8 : w + 8,
        y: h * 0.62,
        vx: Math.cos(angle) * speed * (left ? 1 : -1),
        vy: -Math.sin(angle) * speed,
        size: rnd(5, 10),
        turn: rnd(0, 6),
        spin: rnd(-9, 9),
        flip: rnd(4, 11),
        color: COLORS[i % COLORS.length],
      };
    });
    let raf = 0;
    let last = performance.now();
    const began = last;
    const tick = (now: number) => {
      const dt = Math.min(0.04, (now - last) / 1000);
      last = now;
      const t = (now - began) / 1000;
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      g.clearRect(0, 0, w, h);
      if (t > SECONDS) return;
      g.globalAlpha = Math.min(1, (SECONDS - t) / 0.7);
      for (const p of pieces) {
        const k = Math.exp(-dt * 2.4);
        p.vx *= k;
        p.vy = (p.vy + h * 1.5 * dt) * k;
        p.x += (p.vx + Math.sin(t * 3 + p.turn) * 26) * dt;
        p.y += p.vy * dt;
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.turn + p.spin * t);
        g.scale(1, Math.cos(p.flip * t));
        g.fillStyle = p.color;
        g.fillRect(-p.size / 2, -p.size * 0.32, p.size, p.size * 0.64);
        g.restore();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [play, still]);
  return <canvas ref={ref} className="pointer-events-none absolute inset-0 z-30 h-full w-full" aria-hidden />;
}
