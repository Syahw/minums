import { motion } from "motion/react";

interface Props {
  value: number; // 0…1 (clamped)
  height?: number;
  done?: boolean;
  className?: string;
}

export function ProgressBar({ value, height = 6, done, className }: Props) {
  const v = Math.max(0, Math.min(1, value));
  return (
    <div
      className={`relative overflow-hidden rounded-full bg-[var(--hover)] ${className ?? ""}`}
      style={{ height }}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v * 100)}
    >
      <motion.div
        className="absolute inset-y-0 left-0 rounded-full"
        style={{
          background: done
            ? "linear-gradient(90deg, var(--mint), var(--aqua))"
            : "linear-gradient(90deg, var(--blue), var(--aqua))",
        }}
        initial={false}
        animate={{ width: `${Math.max(v * 100, v > 0 ? 4 : 0)}%` }}
        transition={{ type: "spring", stiffness: 140, damping: 20 }}
      />
    </div>
  );
}
