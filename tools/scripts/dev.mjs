/** Dev orchestration: build main/preload/helper/runtime, start Vite, launch Electron.
 * Vite and Electron are started from their own files, not through `npx`: on
 * Windows `npx` is a .cmd file, which Node cannot start without a shell. */
import { execFileSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const DEV_URL = "http://127.0.0.1:5173/";
const VITE_WAIT_MS = 60_000;

console.log("Building main/preload/helper/runtime…");
for (const name of ["build-main", "build-server", "build-helper", "build-mcp"]) {
  execFileSync(process.execPath, [`tools/scripts/${name}.mjs`], { stdio: "inherit" });
}

// Gives the path of the Electron program, downloading it on the first run.
const electronPath = require("electron");
const viteCli = path.join(path.dirname(require.resolve("vite/package.json")), "bin", "vite.js");

let electron = null;
let stopping = false;

const vite = spawn(process.execPath, [viteCli, "--host", "127.0.0.1"], { stdio: "inherit" });

function stop(code) {
  if (stopping) return;
  stopping = true;
  vite.kill();
  electron?.kill();
  process.exit(code);
}

process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
vite.on("exit", (code) => {
  if (!stopping) console.error("Vite stopped. If port 5173 is in use, close the other dev run and try again.");
  stop(code || 1);
});

// The window loads the page once, so it must not open before Vite answers.
async function waitForVite() {
  const deadline = Date.now() + VITE_WAIT_MS;
  while (Date.now() < deadline) {
    try {
      await fetch(DEV_URL, { signal: AbortSignal.timeout(5_000) });
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  console.error(`Vite did not answer at ${DEV_URL} within ${VITE_WAIT_MS / 1000} seconds.`);
  stop(1);
}

await waitForVite();
electron = spawn(electronPath, [".", "--dev", "--disable-gpu"], {
  stdio: "inherit",
  env: { ...process.env, VITE_DEV_SERVER_URL: DEV_URL },
});
// Closing the app ends the dev run, so port 5173 is free for the next one.
electron.on("exit", (code) => stop(code ?? 1));
