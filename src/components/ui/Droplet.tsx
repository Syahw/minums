import { motion } from "motion/react";
import { useId } from "react";

export type DropTone = "aqua" | "thirsty" | "done";

interface Props {
  /** 0…1 fill level. */
  level: number;
  size?: number;
  /** Animate the waterline (kept off when idle to save CPU). */
  flowing?: boolean;
  tone?: DropTone;
  className?: string;
}

// 24×30 grid: pointed top at y=1.5, round bottom centred at (12, 19) r=9.
const DROP = "M12 1.5C12.8 4 21 11 21 19a9 9 0 0 1-18 0C3 11 11.2 4 12 1.5Z";
const TOP = 4;
const BOTTOM = 28;

const TONES: Record<DropTone, [string, string]> = {
  aqua: ["var(--water-top)", "var(--water-bottom)"],
  thirsty: ["#ffd29a", "#ff9a52"],
  done: ["#9ff7e4", "#2fb6ff"],
};

/** The Minums droplet: a tiny vessel whose waterline tracks today's progress. */
export function Droplet({ level, size = 20, flowing = false, tone = "aqua", className }: Props) {
  const id = useId();
  const clamped = Math.max(0, Math.min(1, level));
  // Keep a sliver of water visible even at 0 so the drop never looks broken.
  const y = BOTTOM - (BOTTOM - TOP) * Math.max(0.06, clamped);
  const [top, bottom] = TONES[tone];

  return (
    <svg
      width={size}
      height={(size * 30) / 24}
      viewBox="0 0 24 30"
      className={`droplet ${className ?? ""}`}
      aria-hidden="true"
    >
      <defs>
        <clipPath id={`${id}c`}>
          <path d={DROP} />
        </clipPath>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={top} />
          <stop offset="1" stopColor={bottom} />
        </linearGradient>
      </defs>
      <path d={DROP} fill="currentColor" opacity={0.12} />
      <g clipPath={`url(#${id}c)`}>
        <motion.g
          initial={false}
          animate={{ y }}
          transition={{ type: "spring", stiffness: 120, damping: 14 }}
        >
          <g
            className="wave"
            data-paused={!flowing}
            style={{ ["--wave-period" as string]: "12px", ["--wave-speed" as string]: "1.8s" }}
          >
            <path
              d="M-24 0q3-1.4 6 0t6 0 6 0 6 0 6 0 6 0 6 0 6 0 6 0 6 0V40H-24Z"
              fill={`url(#${id}g)`}
            />
          </g>
        </motion.g>
      </g>
      <path d={DROP} fill="none" stroke="currentColor" strokeOpacity={0.35} strokeWidth={1.2} />
      <ellipse cx="8.4" cy="17" rx="1.3" ry="2.6" transform="rotate(18 8.4 17)" fill="#fff" opacity={0.45} />
    </svg>
  );
}
