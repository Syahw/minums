import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { isTauri } from "./lib/backend";
import "./styles.css";

if (!isTauri) document.documentElement.dataset.web = "";

// Block the webview's own context menu (it exposes "Reload" etc.) in release.
if (isTauri && !import.meta.env.DEV) {
  window.addEventListener("contextmenu", (e) => e.preventDefault());
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
