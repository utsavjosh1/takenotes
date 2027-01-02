import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import react from "@vitejs/plugin-react";
import { build, type Plugin, type ResolvedConfig } from "vite";

type Pages = typeof import("./src/prerender");

/** Writes every page as its own HTML file after the normal build, so the text is
 * there before any script runs, for readers on slow lines and for search engines. */
export function prerender(): Plugin {
  let config: ResolvedConfig;
  return {
    name: "takenotes-prerender",
    apply: "build",
    configResolved(resolved) { config = resolved; },
    async closeBundle() {
      if (config.build.ssr) return;
      const out = join(config.root, config.build.outDir);
      const scratch = `${out}-prerender`;
      await build({
        root: config.root, configFile: false, publicDir: false, logLevel: "warn", plugins: [react()],
        ssr: { noExternal: [/^@takenotes\//] },
        build: { ssr: "src/prerender.tsx", outDir: scratch, emptyOutDir: true, target: config.build.target, rollupOptions: { output: { entryFileNames: "pages.mjs" } } },
      });
      try {
        const pages = await import(pathToFileURL(join(scratch, "pages.mjs")).href) as Pages;
        const shell = readFileSync(join(out, "index.html"), "utf8");
        for (const { file, head, body } of pages.builtPages()) {
          const html = shell.replace(/<title>[\s\S]*?<\/title>/, () => head).replace('<div id="root"></div>', () => `<div id="root">${body}</div>`);
          if (!html.includes(body)) throw new Error(`The page ${file} was not written: index.html has no empty root element.`);
          mkdirSync(dirname(join(out, file)), { recursive: true });
          writeFileSync(join(out, file), html);
        }
        cpSync(join(config.root, "static"), out, { recursive: true });
        writeFileSync(join(out, "sitemap.xml"), pages.sitemap());
        writeFileSync(join(out, "robots.txt"), pages.robots());
      } finally {
        rmSync(scratch, { recursive: true, force: true });
      }
    },
  };
}
