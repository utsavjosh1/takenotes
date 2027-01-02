import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { prerender } from "./prerender";

export default defineConfig({
  plugins: [react(), prerender()],
  publicDir: "../../public",
  build: {
    outDir: "../../dist/web",
    emptyOutDir: true,
    sourcemap: false,
    target: "es2022",
  },
  server: {
    port: 5174,
    strictPort: true,
  },
});
