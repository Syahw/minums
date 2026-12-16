import { useId } from "react";
import type { AchievementMeta, Glyph } from "../../lib/achievements";

const GLYPHS: Record<Glyph, React.ReactNode> = {
  drop: <path d="M12 5s-4.5 4.8-4.5 8.2a4.5 4.5 0 0 0 9 0C16.5 9.8 12 5 12 5Z" />,
  half: (
    <>
      <circle cx="12" cy="12" r="6" />
      <path d="M6 12h12a6 6 0 0 1-12 0Z" fill="currentColor" stroke="none" />
    </>
  ),
  crown: <path d="m5.5 16 1-8 3.5 3.5L12 7l2 4.5L17.5 8l1 8Z M6 18.5h12" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="3.2" />
      <path d="M12 4.5v2M12 17.5v2M4.5 12h2M17.5 12h2M6.7 6.7l1.4 1.4M15.9 15.9l1.4 1.4M6.7 17.3l1.4-1.4M15.9 8.1l1.4-1.4" />
    </>
  ),
  waves: <path d="M5 9.5q1.75-1.5 3.5 0t3.5 0 3.5 0 3.5 0M5 13q1.75-1.5 3.5 0t3.5 0 3.5 0 3.5 0M5 16.5q1.75-1.5 3.5 0t3.5 0 3.5 0 3.5 0" />,
  flame: <path d="M12 19c2.8 0 4.8-1.9 4.8-4.8 0-3.1-2.8-4.8-2.8-7.6-1.4 1-2.8 2.8-2.8 4.5-.3-.6-.6-1.4-.6-2.4-1.8 1.4-2.8 3.5-2.8 5.5 0 2.9 2.1 4.8 4.2 4.8Z" />,
  shield: <path d="M12 5 6.5 7v4.6c0 3.4 2.3 6 5.5 7.4 3.2-1.4 5.5-4 5.5-7.4V7Zm-2.3 7 1.6 1.6 3-3.2" />,
  splash: <path d="M12 8.5s-3 3.2-3 5.4a3 3 0 0 0 6 0c0-2.2-3-5.4-3-5.4ZM6 9l-1.5-1.5M18 9l1.5-1.5M7 5.5 8 7M17 5.5 16 7M12 4v1.8" />,
  moon: <path d="M17 13.6A5.6 5.6 0 0 1 10.4 7 5.6 5.6 0 1 0 17 13.6Z M16.5 6.5v2M15.5 7.5h2" />,
  star: <path d="m12 5.2 2 4.3 4.6.5-3.4 3.2.9 4.6L12 15.5l-4.1 2.3.9-4.6L5.4 10l4.6-.5Z" />,
  ocean: <path d="M4.5 14q1.9-2 3.75 0t3.75 0 3.75 0 3.75 0M4.5 17.5q1.9-2 3.75 0t3.75 0 3.75 0 3.75 0M9 11l3-5 3 5" />,
};

/** A collectible medallion. Locked medals are drawn as a dim, embossed coin. */
export function Medal({ meta, unlocked, size = 56 }: { meta: AchievementMeta; unlocked: boolean; size?: number }) {
  const id = useId();
  const [a, b] = meta.colors;
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={unlocked ? a : "var(--surface-3)"} />
          <stop offset="1" stopColor={unlocked ? b : "var(--surface-3)"} />
        </linearGradient>
        <radialGradient id={`${id}h`} cx="0.3" cy="0.25" r="0.7">
          <stop offset="0" stopColor="#fff" stopOpacity={unlocked ? 0.55 : 0.08} />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
      {unlocked && <circle cx="24" cy="25.5" r="19" fill={b} opacity={0.35} filter="blur(3px)" />}
      <circle cx="24" cy="24" r="20" fill={`url(#${id}f)`} />
      <circle cx="24" cy="24" r="20" fill={`url(#${id}h)`} />
      <circle cx="24" cy="24" r="16.5" fill="none" stroke="#fff" strokeOpacity={unlocked ? 0.45 : 0.08} strokeWidth="1" strokeDasharray="1.5 2.2" />
      <g
        transform="translate(12 12)"
        fill="none"
        stroke={unlocked ? "#fff" : "var(--text-3)"}
        color={unlocked ? "#fff" : "var(--text-3)"}
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={unlocked ? { filter: "drop-shadow(0 1px 1px rgba(0,0,0,.25))" } : undefined}
      >
        {GLYPHS[meta.glyph]}
      </g>
    </svg>
  );
}
