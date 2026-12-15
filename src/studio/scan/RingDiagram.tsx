import { RINGS, SHOTS_PER_RING, type RingId } from "../../scanner/plan";

/**
 * Top-down capture map: one ring of 12 positions per angle (outer = eye level,
 * middle = from above, inner = flipped). Filled dots are photos taken.
 */
export function RingDiagram({
  counts,
  active,
  size = 180,
  demo = false,
  onPick,
}: {
  counts: Record<RingId, number>;
  active: RingId;
  size?: number;
  /** Static illustration: shows the shooting pattern instead of progress. */
  demo?: boolean;
  onPick?: (r: RingId) => void;
}) {
  const c = size / 2;
  const radii = [c - 10, c - 30, c - 50];
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={demo ? "Capture pattern" : "Capture progress"}>
      <defs>
        <marker id="ring-arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M0 0 10 5 0 10z" fill="var(--text-3)" />
        </marker>
      </defs>
      {RINGS.map((r, ri) => {
        const rad = radii[ri];
        const isActive = r.id === active;
        const done = Math.min(SHOTS_PER_RING, counts[r.id]);
        return (
          <g
            key={r.id}
            onClick={onPick ? () => onPick(r.id) : undefined}
            style={{ cursor: onPick ? "pointer" : undefined }}
            opacity={demo || isActive ? 1 : 0.55}
          >
            <circle cx={c} cy={c} r={rad} fill="none" stroke={isActive && !demo ? "color-mix(in srgb, var(--aqua) 40%, transparent)" : "var(--line)"} strokeWidth={isActive && !demo ? 1.5 : 1} />
            {Array.from({ length: SHOTS_PER_RING }, (_, i) => {
              const a = (i / SHOTS_PER_RING) * Math.PI * 2 - Math.PI / 2;
              const filled = demo ? ri === 0 && i < 4 : i < done;
              const extra = !demo && i === 0 && counts[r.id] > SHOTS_PER_RING;
              return (
                <circle
                  key={i}
                  cx={c + Math.cos(a) * rad}
                  cy={c + Math.sin(a) * rad}
                  r={filled ? 4.2 : 3.2}
                  fill={filled ? "var(--aqua)" : "var(--surface-3)"}
                  stroke={extra ? "var(--mint)" : filled ? "none" : "var(--text-3)"}
                  strokeWidth={1}
                />
              );
            })}
          </g>
        );
      })}
      {/* bottle seen from above */}
      <circle cx={c} cy={c} r={14} fill="var(--surface-3)" stroke="var(--text-3)" />
      <circle cx={c} cy={c} r={6.5} fill="none" stroke="var(--text-3)" />
      {/* turn direction */}
      <path
        d={`M ${c + 24} ${c - 6} A 25 25 0 0 1 ${c + 6} ${c + 24}`}
        fill="none"
        stroke="var(--text-3)"
        strokeWidth={1.4}
        markerEnd="url(#ring-arrow)"
      />
    </svg>
  );
}
