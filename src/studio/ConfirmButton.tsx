import { useEffect, useState, type ReactNode } from "react";

/**
 * A button that asks for a second click before a destructive action.
 * (`window.confirm` isn't available in the app's webview on macOS: it
 * silently returns false.)
 */
export function ConfirmButton({
  onConfirm,
  confirm,
  needsConfirm = true,
  className,
  children,
  label,
}: {
  onConfirm: () => void;
  /** Shown after the first click. */
  confirm: ReactNode;
  /** Skip the second click, e.g. when there's nothing to lose. */
  needsConfirm?: boolean;
  className?: string;
  children: ReactNode;
  label?: string;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 3500);
    return () => window.clearTimeout(t);
  }, [armed]);
  return (
    <button
      className={className}
      aria-label={armed ? undefined : label}
      style={armed ? { color: "var(--danger)", background: "color-mix(in srgb, var(--danger) 12%, transparent)", width: "auto" } : undefined}
      onClick={() => {
        if (!needsConfirm || armed) {
          setArmed(false);
          onConfirm();
        } else setArmed(true);
      }}
      onBlur={() => setArmed(false)}
    >
      {armed ? confirm : children}
    </button>
  );
}
