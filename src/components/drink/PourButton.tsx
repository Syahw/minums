import type { Pour } from "../../hooks/usePour";
import { fmtMl } from "../../lib/format";
import { PourIcon } from "../ui/Icons";

interface Props {
  pour: Pour;
  max: number;
  /** Nothing to pour, and why. */
  disabled?: string;
  className?: string;
  title?: string;
}

/** Sliding this far off the button (px) calls the pour off. */
const SLIDE_OFF = 28;

/** Hold to pour, let go to log. Works with the pointer, Space and Enter. */
export function PourButton({ pour, max, disabled, className = "", title }: Props) {
  const text = pour.holding
    ? `${fmtMl(pour.ml)} ml`
    : pour.tooShort
      ? "Hold it longer"
      : "Hold to pour";
  return (
    <button
      type="button"
      className={`chip pour num relative touch-none overflow-hidden whitespace-nowrap select-none ${className}`}
      data-holding={pour.holding}
      disabled={!!disabled}
      title={disabled ?? title ?? "Hold to pour, let go to log it. Slide off or press Esc to cancel."}
      aria-label="Hold to pour, let go to log it"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        pour.start();
      }}
      onPointerMove={(e) => {
        if (!pour.holding) return;
        const r = e.currentTarget.getBoundingClientRect();
        const off = Math.max(r.left - e.clientX, e.clientX - r.right, r.top - e.clientY, e.clientY - r.bottom);
        if (off > SLIDE_OFF) pour.cancel();
      }}
      onPointerUp={pour.finish}
      onPointerCancel={pour.cancel}
      onContextMenu={(e) => e.preventDefault()}
      onBlur={() => pour.holding && pour.cancel()}
      onKeyDown={(e) => {
        if (e.key !== " " && e.key !== "Enter") return;
        e.preventDefault();
        if (!e.repeat) pour.start();
      }}
      onKeyUp={(e) => {
        if (e.key !== " " && e.key !== "Enter") return;
        e.preventDefault();
        pour.finish();
      }}
    >
      <span className="pour-fill" style={{ transform: `scaleX(${pour.holding && max ? pour.ml / max : 0})` }} aria-hidden />
      <PourIcon size={13} className="relative shrink-0" />
      <span className="relative">{text}</span>
    </button>
  );
}
