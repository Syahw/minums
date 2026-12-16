// Small form controls shared by the Studio's side panels.

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-fg-3 text-[11px] font-medium">{label}</span>
      {children}
    </div>
  );
}

export function Slider({
  label,
  min,
  max,
  step = 1,
  value,
  format,
  onChange,
  reset = 0,
}: {
  label: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
  /** Double-click puts it back to this. */
  reset?: number;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <label className="flex flex-col gap-1">
      <span className="flex justify-between text-[11px]">
        <span className="text-fg-3 font-medium">{label}</span>
        <span className="text-fg-2 num">{format(value)}</span>
      </span>
      <input
        type="range"
        className="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        onDoubleClick={() => onChange(reset)}
        aria-label={label}
        style={{ ["--pct" as string]: `${pct}%` }}
      />
    </label>
  );
}
