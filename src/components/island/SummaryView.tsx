import { motion } from "motion/react";
import { useId } from "react";
import { fmtDayLong, fmtVolume, pct } from "../../lib/format";
import { collapse, openDashboard, useStore } from "../../lib/store";
import { Burst } from "../ui/Burst";
import { FlameIcon } from "../ui/Icons";

/** A progress ring that draws itself in. */
export function Ring({ value, size = 88, stroke = 8, done }: { value: number; size?: number; stroke?: number; done?: boolean }) {
  const id = useId();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={done ? "var(--mint)" : "var(--blue)"} />
          <stop offset="1" stopColor="var(--aqua)" />
        </linearGradient>
      </defs>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--hover)" strokeWidth={stroke} />
      <motion.circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={`url(#${id}g)`}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={c}
        initial={{ strokeDashoffset: c }}
        animate={{ strokeDashoffset: c * (1 - v) }}
        transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1], delay: 0.15 }}
      />
    </svg>
  );
}

/** End-of-day wrap-up (or next-morning recap). */
export function SummaryView() {
  const s = useStore((st) => st.summary);
  if (!s) return null;
  const p = pct(s.totalMl, s.goalMl);

  return (
    <div className="relative flex h-full flex-col px-5 pt-4 pb-3">
      {s.met && <Burst count={14} radius={120} />}
      <div className="text-aqua text-[11px] font-semibold tracking-[0.06em] uppercase">
        {s.isToday ? "Today's wrap-up" : "Yesterday's recap"}
      </div>
      <div className="text-fg-2 text-[12px]">{fmtDayLong(s.day)}</div>

      <div className="mt-3 flex items-center gap-4">
        <div className="relative grid place-items-center">
          <Ring value={s.totalMl / s.goalMl} size={84} stroke={8} done={s.met} />
          <div className="num absolute text-[18px] font-semibold">{p}%</div>
        </div>
        <dl className="num grid flex-1 grid-cols-2 gap-x-4 gap-y-2 text-[12px]">
          <Stat label="Drank" value={fmtVolume(s.totalMl)} />
          <Stat label="Goal" value={s.met ? "Reached ✓" : fmtVolume(s.goalMl)} />
          <Stat label="Drinks" value={String(s.drinks)} />
          <Stat
            label="Streak"
            value={
              <span className="inline-flex items-center gap-1">
                <FlameIcon size={12} className="text-warm" /> {s.currentStreak}
                <span className="text-fg-3"> · best {s.longestStreak}</span>
              </span>
            }
          />
        </dl>
      </div>

      <div className="mt-auto flex items-center justify-between">
        <span className="text-fg-3 text-[11.5px]">
          {s.met ? "You did great. See you tomorrow." : "Every sip counts. Tomorrow's a fresh glass."}
        </span>
        <div className="flex gap-1">
          <button className="ghost" onClick={() => openDashboard()}>
            Details
          </button>
          <button className="chip h-7! px-3! text-[12px]!" data-accent onClick={collapse}>
            Nice
          </button>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-fg-3 text-[11px]">{label}</dt>
      <dd className="text-[13.5px] font-semibold">{value}</dd>
    </div>
  );
}
