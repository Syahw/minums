import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { hhmmToMin, minToHHMM } from "../../lib/format";

export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors duration-200"
      style={{ background: checked ? "var(--aqua)" : "var(--surface-3)", boxShadow: "inset 0 0 0 1px var(--line)" }}
    >
      <motion.span
        className="absolute top-[2px] left-[2px] h-[18px] w-[18px] rounded-full bg-white"
        style={{ boxShadow: "0 1px 3px rgba(0,0,0,.35)" }}
        animate={{ x: checked ? 16 : 0 }}
        transition={{ type: "spring", stiffness: 600, damping: 34 }}
      />
    </button>
  );
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
  size = "md",
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
  size?: "sm" | "md";
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="relative flex rounded-[10px] bg-[var(--surface-3)] p-[2px]"
      style={{ boxShadow: "inset 0 0 0 1px var(--line)" }}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={String(o.value)}
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={`relative flex-1 rounded-[8px] px-2 font-medium transition-colors ${
              size === "sm" ? "h-6 text-[11.5px]" : "h-7 text-[12.5px]"
            } ${active ? "text-fg" : "text-fg-2 hover:text-fg"}`}
          >
            {active && (
              <motion.span
                layoutId={`seg-${label}`}
                className="absolute inset-0 rounded-[8px] bg-[var(--surface-2)]"
                style={{ boxShadow: "0 1px 3px rgba(0,0,0,.18), inset 0 0 0 1px var(--line)" }}
                transition={{ type: "spring", stiffness: 500, damping: 38 }}
              />
            )}
            <span className="relative">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Numeric input that commits on blur/Enter and clamps to range. */
export function NumberField({
  value,
  onCommit,
  min,
  max,
  step = 1,
  suffix,
  label,
  width = 76,
}: {
  value: number;
  onCommit: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  label: string;
  width?: number;
}) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const commit = () => {
    const n = Number(draft);
    if (!Number.isFinite(n) || draft.trim() === "") return setDraft(String(value));
    const v = Math.min(max, Math.max(min, Math.round(n / step) * step));
    setDraft(String(v));
    if (v !== value) onCommit(v);
  };
  return (
    <label className="flex items-center gap-1.5">
      <input
        aria-label={label}
        type="number"
        inputMode="numeric"
        className="field num text-right"
        style={{ width }}
        value={draft}
        min={min}
        max={max}
        step={step}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
      />
      {suffix && <span className="text-fg-3 text-[12px]">{suffix}</span>}
    </label>
  );
}

/** HH:MM input (24h) that commits valid values on blur/Enter. */
export function TimeField({ value, onCommit, label }: { value: number; onCommit: (min: number) => void; label: string }) {
  const [draft, setDraft] = useState(minToHHMM(value));
  useEffect(() => setDraft(minToHHMM(value)), [value]);
  const commit = () => {
    const m = hhmmToMin(draft);
    if (m == null) return setDraft(minToHHMM(value));
    setDraft(minToHHMM(m));
    if (m !== value) onCommit(m);
  };
  return (
    <input
      aria-label={label}
      className="field num w-[64px] text-center"
      value={draft}
      placeholder="HH:MM"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
    />
  );
}
