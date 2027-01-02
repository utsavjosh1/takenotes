/* global document, window, performance, requestAnimationFrame, MessageChannel, PerformanceObserver, location, setInterval */
/** Starts the packaged app the way a person would, then attaches over the Chromium debugging port.
 *  (Playwright's Electron launcher needs Node's --inspect, which the packaged app switches off.) */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { chromium } from "playwright-core";
import { createSampler } from "./sampler.mjs";
import { isWindows, sleep } from "./util.mjs";

export const tempDir = (name) => mkdtempSync(path.join(process.env.BENCH_TEMP ?? os.tmpdir(), `tn-bench-${name}-`));
export const removeDir = (dir) => { try { rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch { /* still in use: left for the system to clear */ } };

const freePort = () => new Promise((resolve) => {
  const s = net.createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

const getJson = (url) => new Promise((resolve) => {
  http.get(url, (res) => { let t = ""; res.on("data", (d) => (t += d)); res.on("end", () => { try { resolve(JSON.parse(t)); } catch { resolve(null); } }); }).on("error", () => resolve(null));
});

/** Puts a folder in the app's "Recent" list, so no folder picker is needed. */
export function seedWorkspace(userData, root, name = "bench-workspace") {
  const type = isWindows ? "windows-local" : "linux-local";
  const id = createHash("sha256").update(`${type}\0${path.resolve(root)}`).digest("hex").slice(0, 24);
  mkdirSync(userData, { recursive: true });
  writeFileSync(path.join(userData, "recent-workspaces.json"), JSON.stringify([{ id, displayName: name, type, root }]));
}

export async function launch({ exe, userData, workspace, sampler: withSampler = true }) {
  if (workspace) seedWorkspace(userData, workspace);
  const port = await freePort();
  const args = [`--remote-debugging-port=${port}`, `--user-data-dir=${userData}`];
  if (!isWindows) args.push("--no-sandbox", "--disable-gpu");
  const t0 = Date.now();
  const proc = spawn(exe, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: false });
  process.once("exit", () => { if (proc.exitCode === null) proc.kill("SIGKILL"); });
  let stderr = "";
  proc.stderr.on("data", (d) => { if (stderr.length < 200_000) stderr += d; });
  proc.stdout.resume();
  let target = null;
  while (!target) {
    if (Date.now() - t0 > 60_000 || proc.exitCode !== null) throw new Error(`The app did not start (exit ${proc.exitCode}).\n${stderr.slice(0, 2000)}`);
    target = (await getJson(`http://127.0.0.1:${port}/json/list`))?.find((t) => t.type === "page") ?? null;
    if (!target) await sleep(10);
  }
  const pageSeenMs = Date.now() - t0;
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const page = browser.contexts()[0].pages()[0];
  await page.locator(".welcome .recent-item, .welcome-actions button").first().waitFor({ timeout: 60_000 });
  const firstScreenMs = Date.now() - t0;
  const paint = await page.evaluate(() => ({
    origin: performance.timeOrigin, url: location.href,
    fcp: performance.getEntriesByType("paint").find((e) => e.name === "first-contentful-paint")?.startTime ?? null,
    dcl: performance.getEntriesByType("navigation")[0]?.domContentLoadedEventEnd ?? null,
  }));
  await page.evaluate(installHelpers);
  const cdp = await page.context().newCDPSession(page);
  const sampler = withSampler ? createSampler(proc.pid, path.basename(userData)) : null;
  return {
    proc, page, cdp, sampler, browser, stderr: () => stderr,
    startup: {
      pageSeenMs, firstScreenMs, loadedFrom: paint.url.split("://")[0], failedLoads: (stderr.match(/\[startup\] renderer .* failed/g) ?? []).length,
      documentStartMs: Math.round(paint.origin - t0),
      firstPaintMs: paint.fcp === null ? null : Math.round(paint.origin + paint.fcp - t0),
    },
    t0,
    async close() {
      sampler?.stop();
      const gone = new Promise((r) => { proc.once("exit", r); });
      // Ends the app the normal way, then makes sure.
      await cdp.send("Browser.close").catch(() => undefined);
      await Promise.race([gone, sleep(5000)]);
      if (proc.exitCode === null && proc.signalCode === null) { proc.kill("SIGKILL"); await Promise.race([gone, sleep(5000)]); }
      await browser.close().catch(() => undefined);
      await sleep(300);
    },
  };
}

/** Timing helpers that run inside the page, so the debugging link adds nothing to the numbers. */
function installHelpers() {
  const afterPaint = () => new Promise((r) => requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => r(performance.now()); c.port2.postMessage(0); }));
  const B = (window.__bench = { keys: [], long: [], gaps: [], afterPaint });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) B.long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: "longtask" });
  // From the moment the system hands over the key to the moment the result is painted.
  document.addEventListener("keydown", (e) => { if (["Control", "Shift", "Alt", "Meta"].includes(e.key)) return; const t = e.timeStamp; void afterPaint().then((p) => B.keys.push(p - t)); }, true);
  // Does `act`, then waits until `test` is true and painted.
  B.until = async (act, test, timeout = 60000) => {
    const t = performance.now();
    await act();
    const ok = await new Promise((resolve) => {
      const check = () => {
        if (test()) resolve(true);
        else if (performance.now() - t > timeout) resolve(false);
        else requestAnimationFrame(check);
      };
      check();
    });
    return ok ? (await afterPaint()) - t : null;
  };
  let last = performance.now();
  setInterval(() => { const n = performance.now(); if (n - last > 250) B.gaps.push([Math.round(last), Math.round(n - last)]); last = n; }, 50);
}

/* ---------- things a person does ---------- */

/** Opens the workspace from the start screen. Resolves with ms until its files are listed. */
export const openWorkspace = (page) => page.evaluate(() => window.__bench.until(
  () => document.querySelector(".recent-item").click(), () => document.querySelector(".file-tree .tree-row") !== null));

export const showRail = (page, label) => page.click(`.ui-rail-btn[aria-label="${label}"]`);

/** Waits on the Tags page for a tag that only the last note has: every note has then been read. */
export async function waitIndexed(page, timeout = 300_000) {
  await showRail(page, "Tags");
  await page.waitForFunction(() => document.body.innerText.includes("sentineltag"), null, { timeout, polling: 50 });
}

/** Clicks a file in the list. Resolves with ms until its text is painted. */
export async function openFile(page, rel, text) {
  // A locator, not waitForSelector: that one returns a handle which keeps the old file list in memory.
  await page.locator(`.tree-row[data-rel="${rel}"]`).waitFor({ state: "visible", timeout: 30_000 });
  return page.evaluate(([r, t]) => window.__bench.until(
    () => document.querySelector(`.tree-row[data-rel="${r}"]`).click(),
    () => document.querySelector(".cm-content")?.textContent.includes(t) ?? false), [rel, text]);
}

export async function expandFolder(page, rel) {
  const row = page.locator(`.tree-row[data-rel="${rel}"]`);
  if ((await row.getAttribute("aria-expanded")) !== "true") await row.click();
}

/** Types with a fixed gap between keys and returns each key's time to paint. */
export async function typeKeys(page, text, gapMs = 60) {
  await page.evaluate(() => { window.__bench.keys = []; window.__bench.long = []; });
  for (const ch of text) { await page.keyboard.type(ch); await sleep(gapMs); }
  await sleep(300);
  return page.evaluate(() => ({ keys: window.__bench.keys, long: window.__bench.long.map((x) => x[1]) }));
}

/** Scrolls with the wheel for a while and returns the time between frames. */
export async function scroll(page, ms = 2500) {
  const box = await page.locator(".cm-content").boundingBox();
  await page.mouse.move(box.x + 200, 400);
  const frames = page.evaluate((d) => new Promise((resolve) => {
    const out = []; const t0 = performance.now(); let last = t0;
    const f = () => { const n = performance.now(); out.push(n - last); last = n; if (n - t0 < d) requestAnimationFrame(f); else resolve(out.slice(1)); };
    requestAnimationFrame(f);
  }), ms);
  const end = Date.now() + ms - 100;
  while (Date.now() < end) { await page.mouse.wheel(0, 400); await sleep(16); }
  return frames;
}

export const saveState = (page) => page.evaluate(() => document.querySelector(".ui-statusbar [role=status], .save-state")?.textContent ?? "");
