import { motion } from "motion/react";
import { useId, useMemo, useState } from "react";
import { useNow } from "../../hooks/useNow";
import { fmtMl, fmtTime } from "../../lib/format";
import type { Snapshot } from "../../lib/types";

const W = 336;
const H = 92;
const PAD = { l: 6, r: 6, t: 12, b: 18 };

const minOf = (ms: number) => {
  const d = new Date(ms);
  return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
};

/**
 * Cumulative intake over the day against an even "on pace" line, so you can
 * see at a glance whether you're ahead or behind — the one chart worth having.
 */
export function Timeline({ snap }: { snap: Snapshot }) {
  const id = useId();
  const now = useNow(60_000);
  const [hover, setHover] = useState<number | null>(null);
  const s = snap.settings;
  const { drinks, goalMl, totalMl } = snap.today;

  const model = useMemo(() => {
    // Domain: the active window, widened to include any drink and "now".
    const wraps = s.activeEndMin <= s.activeStartMin;
    let start = wraps ? 0 : s.activeStartMin;
    let end = wraps ? 24 * 60 : s.activeEndMin;
    const nowMin = minOf(now);
    for (const m of [...drinks.map((d) => minOf(d.loggedAt)), nowMin]) {
      start = Math.min(start, Math.floor(m / 60) * 60);
      end = Math.max(end, Math.ceil(m / 60) * 60);
    }
    const maxY = Math.max(goalMl, totalMl) * 1.06;
    const x = (m: number) => PAD.l + ((m - start) / (end - start)) * (W - PAD.l - PAD.r);
    const y = (ml: number) => H - PAD.b - (ml / maxY) * (H - PAD.t - PAD.b);

    let cum = 0;
    const points = drinks.map((d) => {
      cum += d.amountMl;
      return { id: d.id, m: minOf(d.loggedAt), cum, amount: d.amountMl, at: d.loggedAt };
    });
    const nowX = x(Math.min(end, nowMin));
    let path = `M${x(start)},${y(0)}`;
    for (const p of points) {
      path += ` H${x(p.m)} V${y(p.cum)}`;
    }
    path += ` H${nowX}`;
    const area = `${path} V${y(0)} Z`;

    const paceStart = Math.max(start, wraps ? 0 : s.activeStartMin);
    const paceEnd = Math.min(end, wraps ? 24 * 60 : s.activeEndMin);
    const ticks: number[] = [];
    const step = end - start > 12 * 60 ? 240 : 180;
    for (let m = Math.ceil(start / step) * step; m <= end; m += step) ticks.push(m);

    return { x, y, points, path, area, nowX, paceStart, paceEnd, ticks, start, end };
  }, [drinks, goalMl, totalMl, now, s.activeStartMin, s.activeEndMin]);

  const next = snap.reminder.nextAt;
  const nextMin = next && next - now < 86_400_000 ? minOf(next) : null;
  const hovered = model.points.find((p) => p.id === hover);

  return (
    <section className="panel px-3 pt-2.5 pb-2">
      <div className="mb-1 flex items-center justify-between">
        <h3 className="text-fg-2 text-[12px] font-semibold">Timeline</h3>
        <div className="text-fg-3 flex items-center gap-3 text-[10.5px]">
          {hovered ? (
            <span className="num text-fg-2">
              {fmtTime(hovered.at)} · +{hovered.amount} ml · {fmtMl(hovered.cum)} total
            </span>
          ) : (
            <>
              <span className="flex items-center gap-1">
                <i className="inline-block h-[2px] w-3 rounded" style={{ background: "var(--aqua)" }} /> you
              </span>
              <span className="flex items-center gap-1">
                <i className="inline-block w-3 border-t border-dashed" style={{ borderColor: "var(--text-3)" }} /> on pace
              </span>
            </>
          )}
        </div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Hydration timeline for today">
        <defs>
          <linearGradient id={`${id}a`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--aqua)" stopOpacity="0.32" />
            <stop offset="1" stopColor="var(--aqua)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* goal line */}
        <line x1={PAD.l} x2={W - PAD.r} y1={model.y(goalMl)} y2={model.y(goalMl)} stroke="var(--line)" strokeWidth={1} />
        <text x={W - PAD.r} y={model.y(goalMl) - 3} textAnchor="end" fontSize="9" fill="var(--text-3)">
          goal
        </text>
        {/* baseline */}
        <line x1={PAD.l} x2={W - PAD.r} y1={model.y(0)} y2={model.y(0)} stroke="var(--line)" strokeWidth={1} />

        {/* on-pace line */}
        <line
          x1={model.x(model.paceStart)}
          y1={model.y(0)}
          x2={model.x(model.paceEnd)}
          y2={model.y(goalMl)}
          stroke="var(--text-3)"
          strokeWidth={1}
          strokeDasharray="3 3"
        />

        <path d={model.area} fill={`url(#${id}a)`} />
        <motion.path
          d={model.path}
          fill="none"
          stroke="var(--aqua)"
          strokeWidth={2}
          strokeLinejoin="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.9, ease: "easeOut" }}
        />

        {/* now */}
        <line x1={model.nowX} x2={model.nowX} y1={PAD.t - 4} y2={model.y(0)} stroke="var(--text-2)" strokeWidth={1} opacity={0.5} />

        {/* next reminder */}
        {nextMin != null && nextMin >= model.start && nextMin <= model.end && (
          <g transform={`translate(${model.x(nextMin)} ${model.y(0)})`}>
            <circle r={3} fill="var(--surface-2)" stroke="var(--warm)" strokeWidth={1.4} />
            <title>Next reminder {fmtTime(next!)}</title>
          </g>
        )}

        {model.points.map((p) => (
          <circle
            key={p.id}
            cx={model.x(p.m)}
            cy={model.y(p.cum)}
            r={hover === p.id ? 5 : 2.6 + Math.min(2, p.amount / 250)}
            fill="var(--surface-2)"
            stroke="var(--aqua)"
            strokeWidth={1.8}
            onPointerEnter={() => setHover(p.id)}
            onPointerLeave={() => setHover(null)}
            style={{ transition: "r .15s" }}
          />
        ))}

        {model.ticks.map((m) => (
          <text key={m} x={model.x(m)} y={H - 4} textAnchor="middle" fontSize="9" fill="var(--text-3)" className="num">
            {String(Math.floor(m / 60) % 24).padStart(2, "0")}
          </text>
        ))}
      </svg>
    </section>
  );
}
