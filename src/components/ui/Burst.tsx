import { motion } from "motion/react";
import { useMemo } from "react";

const COLORS = ["var(--aqua)", "var(--mint)", "#ffffff", "var(--blue)", "#ffd38a"];

/** A short, one-shot burst of droplets for celebrations. Purely decorative. */
export function Burst({ count = 16, radius = 70, className }: { count?: number; radius?: number; className?: string }) {
  const parts = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
        const dist = radius * (0.55 + Math.random() * 0.45);
        return {
          x: Math.cos(angle) * dist,
          y: Math.sin(angle) * dist * 0.7,
          size: 3 + Math.random() * 4,
          color: COLORS[i % COLORS.length],
          rot: Math.random() * 180,
          delay: Math.random() * 0.08,
        };
      }),
    [count, radius],
  );

  return (
    <div className={`pointer-events-none absolute inset-0 grid place-items-center ${className ?? ""}`} aria-hidden="true">
      {parts.map((p, i) => (
        <motion.span
          key={i}
          className="absolute rounded-full"
          style={{ width: p.size, height: p.size * 1.25, background: p.color, borderRadius: "50% 50% 50% 50% / 60% 60% 40% 40%" }}
          initial={{ x: 0, y: 0, opacity: 1, scale: 0.4, rotate: 0 }}
          animate={{ x: p.x, y: p.y + 14, opacity: 0, scale: 1, rotate: p.rot }}
          transition={{ duration: 1.1, delay: p.delay, ease: [0.16, 1, 0.3, 1] }}
        />
      ))}
    </div>
  );
}
