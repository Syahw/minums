import { useEffect } from "react";
import type { Settings } from "../lib/types";

/** Applies the chosen theme to <html data-theme>, following the OS for "system". */
export function useTheme(theme: Settings["theme"] | undefined) {
  useEffect(() => {
    const root = document.documentElement;
    if (theme !== "system") {
      root.dataset.theme = theme ?? "dark";
      return;
    }
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const apply = () => (root.dataset.theme = mq.matches ? "light" : "dark");
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme]);
}
