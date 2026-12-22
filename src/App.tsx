import { MotionConfig } from "motion/react";
import { useEffect } from "react";
import { DevBar } from "./components/DevBar";
import { Dashboard } from "./components/dashboard/Dashboard";
import { Island } from "./components/island/Island";
import { useTheme } from "./hooks/useTheme";
import { getBackend } from "./lib/backend";
import { setWaterSounds } from "./lib/waterSound";
import { onLogged, onNavigate, onReminder, onSummary, onUpdate, setState, useStore } from "./lib/store";

export function App() {
  const theme = useStore((s) => s.snapshot?.settings.theme);
  const hasIsland = useStore((s) => s.snapshot?.capabilities.island);
  const ready = useStore((s) => s.snapshot != null);
  const isNative = useStore((s) => s.backend?.isNative ?? true);
  useTheme(theme);
  const sounds = useStore((s) => s.snapshot?.settings.waterSounds ?? false);
  useEffect(() => setWaterSounds(sounds), [sounds]);

  useEffect(() => {
    if (hasIsland === false) {
      document.documentElement.dataset.mobile = "";
    }
  }, [hasIsland]);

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
      setState({
        backend,
        snapshot,
        ...(snapshot.capabilities.island ? {} : { mode: "dashboard" }),
      });
    })().catch((e) => console.error("[minums] failed to start", e));
    return () => {
      disposed = true;
      off?.();
    };
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      {ready && (hasIsland ? <Island /> : <MobileShell />)}
      {!isNative && <DevBar />}
    </MotionConfig>
  );
}

/** M1 mobile shell: renders the shared dashboard full-screen inside safe areas. */
function MobileShell() {
  return (
    <div
      className="bg-surface text-fg relative mx-auto flex h-full w-full max-w-[540px] flex-col overflow-hidden"
      style={{
        paddingTop: "env(safe-area-inset-top)",
        paddingBottom: "env(safe-area-inset-bottom)",
        paddingLeft: "env(safe-area-inset-left)",
        paddingRight: "env(safe-area-inset-right)",
      }}
    >
      <Dashboard />
    </div>
  );
}
