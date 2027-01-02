import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  root: "apps/desktop/src/renderer",
  base: "./",
  // Brand SVGs live in repo-root `public/` (canonical export source).
  // Copied to dist/renderer/ on build; served at server root in dev.
  publicDir: "../../../../public",
  build: {
    outDir: "../../../../dist/renderer",
    emptyOutDir: true,
    sourcemap: false,
    target: "es2022",
    // The page may only load fonts that are files of the app.
    assetsInlineLimit: (file) => (/\.(woff2?|ttf)$/.test(file) ? false : undefined),
  },
  server: {
    port: 5173,
    strictPort: true,
  },
});
