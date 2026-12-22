import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The hero runs the app's 3D engine from ../src. Everything it imports comes
  // from this project's own node_modules, so the site builds on its own.
  resolve: { dedupe: ["three"] },
  server: {
    port: 5173,
    fs: { allow: [".."] },
  },
  build: {
    outDir: "dist",
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ["three"],
          motion: ["motion"],
        },
      },
    },
  },
});
