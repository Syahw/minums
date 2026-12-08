import { MotionConfig } from "motion/react";
import { useEffect } from "react";
import { DevBar } from "./components/DevBar";
import { Island } from "./components/island/Island";
import { useTheme } from "./hooks/useTheme";
import { getBackend } from "./lib/backend";
import { onLogged, onNavigate, onReminder, onSummary, onUpdate, setState, useStore } from "./lib/store";

export function App() {
  const theme = useStore((s) => s.snapshot?.settings.theme);
  const ready = useStore((s) => s.snapshot != null);
  const isNative = useStore((s) => s.backend?.isNative ?? true);
  useTheme(theme);

  useEffect(() => {
    let off: (() => void) | undefined;
    let disposed = false;
    (async () => {
      const backend = await getBackend();
      const unsubscribe = await backend.subscribe({
        snapshot: (snapshot) => setState({ snapshot }),
        logged: onLogged,
        reminder: onReminder,
        summary: onSummary,
        navigate: onNavigate,
        update: onUpdate,
      });
      if (disposed) return unsubscribe();
      off = unsubscribe;
      const snapshot = await backend.getSnapshot();
      setState({ backend, snapshot });
    })().catch((e) => console.error("[minums] failed to start", e));
    return () => {
      disposed = true;
      off?.();
    };
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      {ready && <Island />}
      {!isNative && <DevBar />}
    </MotionConfig>
  );
}
