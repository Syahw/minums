import { AnimatePresence, motion, useSpring } from "motion/react";
import { useEffect, useId, useState } from "react";

interface Props {
  /** total / goal, may exceed 1. */
  ratio: number;
  /** Changes whenever a drink is logged, to release a few bubbles. */
  pourKey: number;
  width?: number;
}

// 120×160 tumbler, slightly tapered.
const GLASS = "M16 12h88l-9.2 136.4a8 8 0 0 1-8 7.6H33.2a8 8 0 0 1-8-7.6Z";
const TOP = 18;
const BOTTOM = 156;

interface Ripple {
  id: number;
  x: number;
  y: number;
}

/**
 * The hero vessel on the dashboard. Interactive: the water tilts toward the
 * pointer, clicking makes a ripple, and logging a drink releases bubbles.
 */
export function WaterGlass({ ratio, pourKey, width = 116 }: Props) {
  const id = useId();
  const level = Math.max(0, Math.min(1, ratio));
  const waterY = BOTTOM - (BOTTOM - TOP) * level;

  const tilt = useSpring(0, { stiffness: 90, damping: 12 });
  const [ripples, setRipples] = useState<Ripple[]>([]);
  const [bubbles, setBubbles] = useState<number>(0);

  useEffect(() => {
    if (pourKey > 0) setBubbles(pourKey);
  }, [pourKey]);

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const dx = (e.clientX - r.left) / r.width - 0.5;
    tilt.set(dx * -10);
  };

  const onClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 120;
    const rid = Date.now();
    setRipples((rs) => [...rs.slice(-2), { id: rid, x, y: waterY }]);
    tilt.set((x / 120 - 0.5) * 14);
    window.setTimeout(() => tilt.set(0), 180);
  };

  return (
    <svg
      viewBox="0 0 120 160"
      width={width}
      height={(width * 160) / 120}
      onPointerMove={onMove}
      onPointerLeave={() => tilt.set(0)}
      onClick={onClick}
      role="img"
      aria-label={`Water glass, ${Math.round(ratio * 100)}% full`}
      style={{ overflow: "visible" }}
    >
      <defs>
        <clipPath id={`${id}c`}>
          <path d={GLASS} />
        </clipPath>
        <linearGradient id={`${id}w`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--water-top)" />
          <stop offset="1" stopColor="var(--water-bottom)" />
        </linearGradient>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0.16" />
          <stop offset="0.35" stopColor="#fff" stopOpacity="0.02" />
          <stop offset="1" stopColor="#fff" stopOpacity="0.08" />
        </linearGradient>
      </defs>

      {/* glass body */}
      <path d={GLASS} fill="var(--surface-3)" opacity={0.55} />

      <g clipPath={`url(#${id}c)`}>
        <motion.g
          initial={{ y: BOTTOM }}
          animate={{ y: waterY }}
          transition={{ type: "spring", stiffness: 70, damping: 13, mass: 1.1 }}
        >
          <motion.g style={{ rotate: tilt }}>
            {/* back wave */}
            <g className="wave" style={{ ["--wave-period" as string]: "40px", ["--wave-speed" as string]: "4.2s" }}>
              <path
                d="M-60 2q10-5 20 0t20 0 20 0 20 0 20 0 20 0 20 0 20 0 20 0 20 0V200H-60Z"
                fill="var(--water-bottom)"
                opacity={0.45}
              />
            </g>
            {/* front wave */}
            <g
              className="wave"
              style={{ ["--wave-period" as string]: "40px", ["--wave-speed" as string]: "2.8s", animationDirection: "reverse" }}
            >
              <path
                d="M-60 4q10-4 20 0t20 0 20 0 20 0 20 0 20 0 20 0 20 0 20 0 20 0V200H-60Z"
                fill={`url(#${id}w)`}
              />
            </g>
          </motion.g>
        </motion.g>

        <AnimatePresence>
          {ripples.map((r) => (
            <motion.ellipse
              key={r.id}
              cx={r.x}
              cy={r.y + 4}
              initial={{ rx: 2, ry: 1, opacity: 0.7 }}
              animate={{ rx: 34, ry: 6, opacity: 0 }}
              transition={{ duration: 0.9, ease: "easeOut" }}
              onAnimationComplete={() => setRipples((rs) => rs.filter((x) => x.id !== r.id))}
              fill="none"
              stroke="#fff"
              strokeWidth={1.4}
            />
          ))}
        </AnimatePresence>

        {bubbles > 0 &&
          [0, 1, 2, 3, 4].map((i) => (
            <motion.circle
              key={`${bubbles}-${i}`}
              cx={36 + i * 12 + (i % 2) * 4}
              r={1.4 + (i % 3) * 0.8}
              fill="#fff"
              initial={{ cy: BOTTOM - 4, opacity: 0 }}
              animate={{ cy: waterY + 6, opacity: [0, 0.7, 0] }}
              transition={{ duration: 1.4 + i * 0.15, delay: i * 0.08, ease: "easeOut" }}
            />
          ))}
      </g>

      {/* rim, sheen and goal tick */}
      <path d={GLASS} fill={`url(#${id}s)`} />
      <path d={GLASS} fill="none" stroke="var(--text)" strokeOpacity={0.16} strokeWidth={1.4} />
      <line x1="9" x2="16" y1={TOP} y2={TOP} stroke="var(--aqua)" strokeWidth={1.4} strokeLinecap="round" opacity={0.8} />
    </svg>
  );
}
