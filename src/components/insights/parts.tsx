import type { ReactNode } from "react";
import type { Insight } from "../../lib/types";
import { ChevronLeft, ChevronRight, DropIcon, SparkleIcon } from "../ui/Icons";

/** "‹  14 – 20 Dec  ›" with the arrows disabled where there's nothing to show. */
export function PeriodNav({
  title,
  sub,
  onPrev,
  onNext,
  onToday,
}: {
  title: string;
  sub?: string;
  onPrev: (() => void) | null;
  onNext: (() => void) | null;
  /** Jump back to the current period (shown when not on it). */
  onToday?: (() => void) | null;
}) {
  return (
    <div className="flex items-center gap-1">
      <button className="icon-btn h-7! w-7!" disabled={!onPrev} onClick={onPrev ?? undefined} aria-label="Previous" title="Previous">
        <ChevronLeft size={15} />
      </button>
      <div className="min-w-0 flex-1 text-center leading-tight">
        <div className="truncate text-[13px] font-semibold">{title}</div>
        {sub && <div className="text-fg-3 truncate text-[11px]">{sub}</div>}
      </div>
      {onToday && (
        <button className="ghost h-6! px-2! text-[11.5px]!" onClick={onToday}>
          Today
        </button>
      )}
      <button className="icon-btn h-7! w-7!" disabled={!onNext} onClick={onNext ?? undefined} aria-label="Next" title="Next">
        <ChevronRight size={15} />
      </button>
    </div>
  );
}

/** The headline number of a view. */
export function Headline({ value, unit, caption }: { value: string; unit?: string; caption: ReactNode }) {
  return (
    <div className="px-1">
      <div className="num flex items-baseline gap-1">
        <span className="text-[30px] leading-none font-semibold tracking-[-0.03em]">{value}</span>
        {unit && <span className="text-fg-3 text-[13px] font-medium">{unit}</span>}
      </div>
      <div className="text-fg-2 num mt-1 text-[12px]">{caption}</div>
    </div>
  );
}

export interface Stat {
  label: string;
  value: string;
  hint?: string;
  accent?: boolean;
}

/** A quiet row of secondary numbers. */
export function Stats({ items }: { items: Stat[] }) {
  return (
    <dl className="grid gap-x-3 gap-y-2.5 px-1" style={{ gridTemplateColumns: `repeat(${Math.min(items.length, 3)}, minmax(0, 1fr))` }}>
      {items.map((s) => (
        <div key={s.label} className="min-w-0" title={s.hint}>
          <dt className="text-fg-3 truncate text-[11px]">{s.label}</dt>
          <dd className={`num truncate text-[15px] font-semibold ${s.accent ? "text-aqua" : ""}`}>{s.value}</dd>
        </div>
      ))}
    </dl>
  );
}

const TONE = {
  positive: { color: "var(--mint)", icon: <SparkleIcon size={13} /> },
  info: { color: "var(--aqua)", icon: <DropIcon size={13} /> },
  nudge: { color: "var(--warm)", icon: <DropIcon size={13} /> },
} as const;

/** Observations in plain sentences. */
export function InsightList({ items, title }: { items: Insight[]; title?: string }) {
  if (!items.length) return null;
  return (
    <section className="flex flex-col gap-1.5" aria-label={title ?? "Insights"}>
      {title && <h3 className="text-fg-2 px-1 text-[12px] font-semibold">{title}</h3>}
      <ul className="flex flex-col gap-1">
        {items.map((i) => (
          <li key={i.id} className="flex gap-2.5 rounded-[12px] px-2.5 py-2 text-[12.5px] leading-[17px]" style={{ background: "var(--surface-3)" }}>
            <span className="mt-px shrink-0" style={{ color: TONE[i.tone].color }} aria-hidden>
              {TONE[i.tone].icon}
            </span>
            <span>{i.text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="flex flex-col gap-2" aria-label={title}>
      <div className="flex items-baseline justify-between px-1">
        <h3 className="text-fg-2 text-[12px] font-semibold">{title}</h3>
        {aside && <span className="text-fg-3 text-[11px]">{aside}</span>}
      </div>
      {children}
    </section>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-1.5 px-6 py-8 text-center">
      <span className="text-aqua" aria-hidden>
        <DropIcon size={20} />
      </span>
      <div className="text-[13px] font-semibold">{title}</div>
      {children && <p className="text-fg-3 text-[12px] leading-[17px]">{children}</p>}
    </div>
  );
}

export function Loading() {
  return (
    <div className="grid h-40 place-items-center" role="status" aria-label="Loading">
      <div className="spinner" />
    </div>
  );
}

export function Failed() {
  return <Empty title="Insights couldn't be loaded">Try again in a moment.</Empty>;
}
