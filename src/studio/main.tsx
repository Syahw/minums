import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { isTauri } from "../lib/backend";
import { StudioApp } from "./StudioApp";
import "../styles.css";

if (isTauri && !import.meta.env.DEV) {
  window.addEventListener("contextmenu", (e) => e.preventDefault());
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <StudioApp />
  </StrictMode>,
);
