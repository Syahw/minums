// Small, dependency-free SVG charts for Insights. Each shows one thing:
// intake per day (or per week/month) against the goal, and intake by hour.

import { useId, useMemo, useState, type ReactNode } from "react";
import { fmtMl } from "../../lib/format";
import type { HourStat } from "../../lib/types";
import { hourLabel } from "./format";

export interface Bar {
  key: string;
  value: number;
  /** The goal for this bar, drawn as a reference. */
  goal?: number;
  met?: boolean;
  /** Not counted (before tracking began, or still to come): drawn as a stub. */
  muted?: boolean;
  today?: boolean;
  /** Axis label ("" for none). */
  label: string;
}

const W = 336;
const PAD = { l: 2, r: 2, t: 10, b: 18 };

/**
 * Bars with a goal reference. Hover shows exact values; click (or Enter)
 * keeps a bar selected; arrow keys move the selection.
 */
export function BarChart({
  bars,
  height = 120,
  tooltip,
  selected,
  onSelect,
  label,
}: {
  bars: Bar[];
  height?: number;
  tooltip: (b: Bar) => ReactNode;
  selected: string | null;
  onSelect: (key: string | null) => void;
  label: string;
}) {
  const clip = useId();
  const [hover, setHover] = useState<number | null>(null);
  const H = height;
  const m = useMemo(() => {
    const goals = bars.map((b) => b.goal ?? 0);
    const max = Math.max(1, ...bars.map((b) => b.value), ...goals) * 1.08;
    const step = (W - PAD.l - PAD.r) / Math.max(1, bars.length);
    const bw = Math.max(2, Math.min(26, step * 0.62));
    const x = (i: number) => PAD.l + step * i + step / 2;
    const y = (v: number) => H - PAD.b - (v / max) * (H - PAD.t - PAD.b);
    const sameGoal = goals.every((g) => g === goals[0]) && goals[0] > 0;
    return { step, bw, x, y, sameGoal, goal: goals[0] };
  }, [bars, H]);

  const selIdx = selected == null ? -1 : bars.findIndex((b) => b.key === selected);
  const show = hover ?? (selIdx >= 0 ? selIdx : null);
  const at = (clientX: number, el: Element) => {
    const r = el.getBoundingClientRect();
    const vx = ((clientX - r.left) / r.width) * W;
    return Math.max(0, Math.min(bars.length - 1, Math.floor((vx - PAD.l) / m.step)));
  };

  return (
    <div
      className="relative outline-none"
      tabIndex={0}
      role="group"
      aria-label={label}
      onKeyDown={(e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Escape") return;
        e.preventDefault();
        if (e.key === "Escape") return onSelect(null);
        if (selIdx < 0) {
          // Start on today, or the latest bar that counts.
          const t = bars.findIndex((b) => b.today);
          const last = bars.map((b) => !b.muted).lastIndexOf(true);
          const i = t >= 0 ? t : last >= 0 ? last : 0;
          return onSelect(bars[i].key);
        }
        const to = Math.max(0, Math.min(bars.length - 1, selIdx + (e.key === "ArrowLeft" ? -1 : 1)));
        onSelect(bars[to].key);
      }}
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block w-full touch-none select-none"
        onPointerMove={(e) => setHover(at(e.clientX, e.currentTarget))}
        onPointerLeave={() => setHover(null)}
        onClick={(e) => {
          const i = at(e.clientX, e.currentTarget);
          onSelect(bars[i].key === selected ? null : bars[i].key);
        }}
        aria-hidden
      >
        <clipPath id={clip}>
          <rect x={0} y={0} width={W} height={H - PAD.b} />
        </clipPath>
        <line x1={0} x2={W} y1={H - PAD.b + 0.5} y2={H - PAD.b + 0.5} stroke="var(--line)" />
        <g clipPath={`url(#${clip})`}>
          {bars.map((b, i) => {
            const cx = m.x(i);
            const top = b.muted ? H - PAD.b - 2 : m.y(b.value);
            const h = Math.max(b.value > 0 && !b.muted ? 3 : 2, H - PAD.b - top);
            const active = show === i;
            const fill = b.muted ? "var(--line)" : b.met ? "var(--mint)" : "var(--aqua)";
            return (
              <g key={b.key}>
                {active && <rect x={cx - m.step / 2} y={0} width={m.step} height={H - PAD.b} fill="var(--hover)" rx={4} />}
                <rect
                  x={cx - m.bw / 2}
                  y={H - PAD.b - h}
                  width={m.bw}
                  height={h + 4}
                  rx={Math.min(5, m.bw / 2)}
                  fill={fill}
                  opacity={b.muted ? 1 : active || show == null ? 0.95 : 0.5}
                  style={{ transition: "opacity 120ms" }}
                />
                {!m.sameGoal && b.goal && !b.muted ? (
                  <line x1={cx - m.bw / 2 - 1.5} x2={cx + m.bw / 2 + 1.5} y1={m.y(b.goal)} y2={m.y(b.goal)} stroke="var(--text-2)" strokeWidth={1.2} strokeLinecap="round" />
                ) : null}
              </g>
            );
          })}
        </g>
        {m.sameGoal && (
          <g>
            <line x1={0} x2={W} y1={m.y(m.goal)} y2={m.y(m.goal)} stroke="var(--text-3)" strokeDasharray="3 4" />
            <text x={W - 2} y={m.y(m.goal) - 4} textAnchor="end" fontSize={9.5} fill="var(--text-3)">
              goal
            </text>
          </g>
        )}
        {bars.map((b, i) =>
          b.label ? (
            <text
              key={b.key}
              x={m.x(i)}
              y={H - 4}
              textAnchor="middle"
              fontSize={10}
              fontWeight={b.today ? 600 : 500}
              fill={b.today ? "var(--aqua)" : "var(--text-3)"}
            >
              {b.label}
            </text>
          ) : null,
        )}
      </svg>
      {show != null && <Tip x={m.x(show) / W}>{tooltip(bars[show])}</Tip>}
    </div>
  );
}

/** A tooltip above the chart, kept inside it. */
function Tip({ x, children }: { x: number; children: ReactNode }) {
  return (
    <div
      className="pointer-events-none absolute -top-1 z-10 rounded-[10px] px-2.5 py-1.5 text-[11.5px] leading-[15px]"
      style={{
        // Near an edge, hug it; otherwise centre on the bar.
        ...(x < 0.3 ? { left: 0 } : x > 0.7 ? { right: 0 } : { left: `${x * 100}%` }),
        transform: `translate(${x < 0.3 || x > 0.7 ? "0" : "-50%"}, -100%)`,
        minWidth: 140,
        maxWidth: 230,
        background: "var(--island)",
        boxShadow: "inset 0 0 0 1px var(--island-edge), var(--shadow)",
      }}
      role="status"
    >
      {children}
    </div>
  );
}

/** Intake by hour of the day, starting at the day-start hour; the busiest hour stands out. */
export function HourChart({ hours, label }: { hours: HourStat[]; label: string }) {
  const [sel, setSel] = useState<string | null>(null);
  const peak = Math.max(...hours.map((h) => h.ml));
  const bars: Bar[] = hours.map((h, i) => ({
    key: String(h.hour),
    value: h.ml,
    met: peak > 0 && h.ml === peak,
    label: i % 6 === 0 ? hourLabel(h.hour) : "",
  }));
  return (
    <BarChart
      bars={bars}
      height={86}
      label={label}
      selected={sel}
      onSelect={setSel}
      tooltip={(b) => {
        const h = hours.find((x) => String(x.hour) === b.key)!;
        return (
          <>
            <div className="text-fg-2">
              {hourLabel(h.hour)}–{hourLabel((h.hour + 1) % 24)}
            </div>
            <div className="num font-semibold">{h.ml ? `${fmtMl(h.ml)} ml` : "Nothing logged"}</div>
            {h.drinks > 0 && (
              <div className="text-fg-3 num">
                {h.drinks} {h.drinks === 1 ? "drink" : "drinks"}
                {h.days > 1 ? ` on ${h.days} days` : ""}
              </div>
            )}
          </>
        );
      }}
    />
  );
}
