/* global document, window, performance, Event, HTMLInputElement */
/** Usage: node run.mjs --exe <packaged app> --suite startup|editor|workspace|soak --out <folder> [--label name] [--runs 10] [--notes 1000] [--minutes 30] */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import * as app from "./lib/app.mjs";
import { BIG_SIZES, noteName, noteRel, writeBigNotes, writeWorkspace } from "./lib/fixtures.mjs";
import { measure, memoryOf, usageBetween } from "./lib/sampler.mjs";
import { isWindows, log, round, saveJson, sleep, stats } from "./lib/util.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const { values: opt } = parseArgs({ options: {
  exe: { type: "string" }, suite: { type: "string" }, out: { type: "string" }, label: { type: "string", default: "" },
  runs: { type: "string", default: "10" }, notes: { type: "string", default: "1000" }, minutes: { type: "string", default: "30" }, sizes: { type: "string", default: "100KB,1MB,5MB,10MB" },
} });
const exe = path.resolve(opt.exe);
if (!existsSync(exe)) throw new Error(`No app at ${exe}`);

const machine = {
  when: new Date().toISOString(), system: `${os.version()} ${os.release()}`, processor: os.cpus()[0]?.model, cores: os.cpus().length,
  memoryGB: round(os.totalmem() / 2 ** 30), node: process.version, exeSha256: createHash("sha256").update(readFileSync(exe)).digest("hex"),
};
const save = (name, data) => { const f = path.join(opt.out, `${name}${opt.label ? `-${opt.label}` : ""}.json`); saveJson(f, { suite: opt.suite, machine, ...data }); log(`saved ${f}`); };

/** Empties the system's file cache, so the next start reads from the disk. Needs administrator rights; false without them. */
function clearFileCache() {
  if (!isWindows) { try { spawnSync("sync"); writeFileSync("/proc/sys/vm/drop_caches", "3"); return true; } catch { return false; } }
  const r = spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(here, "lib", "clear-cache.ps1")], { encoding: "utf8" });
  return r.status === 0 && r.stdout.includes("cleared");
}

async function startupSuite() {
  const ws = app.tempDir("ws"), userData = app.tempDir("profile");
  writeWorkspace(ws, 100);
  const runs = [];
  const one = async (kind) => {
    const a = await app.launch({ exe, userData, workspace: ws });
    const r = { kind, ...a.startup };
    try {
      const atStart = await a.sampler.sample();
      r.cpuMsToFirstScreen = round(atStart.reduce((n, p) => n + p.cpuMs, 0), 0);
      const t = Date.now();
      await app.openWorkspace(a.page);
      await app.expandFolder(a.page, "folder-000");
      await a.page.locator(`.tree-row[data-rel="${noteRel(1)}"]`).waitFor();
      await app.openFile(a.page, noteRel(1), "Heading");
      await a.page.click(".cm-content");
      await a.page.evaluate(() => { window.__bench.keys = []; });
      await a.page.keyboard.type("x");
      await a.page.waitForFunction(() => window.__bench.keys.length > 0, null, { polling: 5 });
      // Start to the first typed letter on screen, with no time lost to a person choosing.
      r.openAndTypeMs = Date.now() - t;
      r.editorReadyMs = r.firstScreenMs + r.openAndTypeMs;
      await app.waitIndexed(a.page);
      r.everythingReadyMs = r.firstScreenMs + (Date.now() - t);
    } finally { await a.close(); }
    runs.push(r);
    log(`${kind}: first paint ${r.firstPaintMs} ms, editor ${r.editorReadyMs} ms, all ready ${r.everythingReadyMs} ms (${r.loadedFrom}, ${r.failedLoads} failed loads)`);
  };
  await one("first run, new profile");
  const coldRuns = Math.min(5, Number(opt.runs));
  const canClear = clearFileCache();
  for (let i = 0; canClear && i < coldRuns; i++) { clearFileCache(); await sleep(1500); await one("cold"); }
  await one("warm-up, not counted");
  for (let i = 0; i < Number(opt.runs); i++) { await sleep(1000); await one("warm"); }
  const keys = ["firstPaintMs", "firstScreenMs", "editorReadyMs", "everythingReadyMs", "documentStartMs", "cpuMsToFirstScreen"];
  const summary = Object.fromEntries(["cold", "warm"].map((k) => [k, Object.fromEntries(keys.map((m) => [m, stats(runs.filter((r) => r.kind === k).map((r) => r[m]))]))]));
  save("startup", { summary, cacheCleared: canClear, runs });
  let windowVisible = null;
  if (isWindows) {
    const r = spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(here, "lib", "window-visible.ps1"), "-Exe", exe, "-UserData", userData, "-Runs", opt.runs], { encoding: "utf8", timeout: 300_000 });
    try { windowVisible = JSON.parse(r.stdout.trim().split("\n").pop()); } catch { windowVisible = { error: (r.stderr || r.stdout).slice(0, 500) }; }
  }
  // Memory on the start screen and with a small workspace, after a minute's rest.
  const a = await app.launch({ exe, userData, workspace: ws });
  await sleep(10_000);
  const startScreen = memoryOf(await a.sampler.sample(true));
  await app.openWorkspace(a.page); await app.waitIndexed(a.page); await app.showRail(a.page, "Files");
  await app.expandFolder(a.page, "folder-000"); await app.openFile(a.page, noteRel(2), "Heading");
  await sleep(15_000);
  const idle = await measure(a.sampler, () => sleep(30_000));
  const memory = { startScreen, oneNoteOpen: memoryOf(await a.sampler.sample(true)) };
  await a.close();
  save("startup", { summary, windowVisible, cacheCleared: canClear, memory, idleCpu: idle.usage, runs });
  app.removeDir(ws); app.removeDir(userData);
}

const jsHeap = async (a) => {
  await a.cdp.send("HeapProfiler.collectGarbage");
  const { metrics } = await a.cdp.send("Performance.getMetrics");
  return round(metrics.find((m) => m.name === "JSHeapUsedSize").value / 2 ** 20);
};
const historySize = (dir) => {
  let files = 0, bytes = 0;
  const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else { files++; bytes += statSync(p).size; } } };
  if (existsSync(path.join(dir, "recovery"))) walk(path.join(dir, "recovery"));
  return { files, MB: round(bytes / 2 ** 20) };
};
const SENTENCE = "the quick brown fox jumps over";
const waitSaved = (page) => page.waitForFunction(() => /saved/i.test(document.querySelector(".ui-statusbar .save-state")?.textContent ?? ""), null, { timeout: 120_000, polling: 50 });

async function editorSuite() {
  const results = [];
  for (const [name, bytes] of BIG_SIZES.filter(([n]) => opt.sizes.split(",").includes(n))) {
    const ws = app.tempDir("ws"), userData = app.tempDir("profile");
    writeBigNotes(ws);
    const a = await app.launch({ exe, userData, workspace: ws });
    const { page, sampler } = a;
    const rel = `big-${name}.md`;
    const r = { name, bytes };
    try {
      await a.cdp.send("Performance.enable");
      await app.openWorkspace(page); await app.waitIndexed(page); await app.showRail(page, "Files");
      await app.openFile(page, "small-0.md", "Heading"); await sleep(3000);
      r.before = { memory: memoryOf(await sampler.sample()), jsHeapMB: await jsHeap(a) };
      await page.evaluate(() => { window.__bench.long = []; });
      const open = await measure(sampler, () => app.openFile(page, rel, "First words here"), 3000);
      r.openMs = round(open.result); r.openUse = open.usage;
      r.openFreezesMs = await page.evaluate(() => window.__bench.long.map((x) => x[1]));
      r.headingStyledMs = await page.evaluate(() => window.__bench.until(() => undefined, () => document.querySelector(".cm-content .tok-heading, .cm-content [class*=heading]") !== null, 10_000));
      r.afterOpen = { memory: memoryOf(await sampler.sample()), jsHeapMB: await jsHeap(a) };
      log(`${name}: opened in ${r.openMs} ms`);

      r.scrollFrames = null;
      const sc = await measure(sampler, () => app.scroll(page));
      r.scrollFrames = { ...stats(sc.result), over33ms: sc.result.filter((x) => x > 33.4).length }; r.scrollUse = sc.usage;

      // Typing in the middle of what is on screen near the top.
      await page.evaluate(() => { document.querySelector(".editor-scroll").scrollTop = 0; }); await sleep(500);
      await page.locator(".cm-line", { hasText: "First words here" }).first().click(); await page.keyboard.press("End");
      const ty = await measure(sampler, () => app.typeKeys(page, ` ${SENTENCE}`));
      r.typing = { ...stats(ty.result.keys), freezes: ty.result.long.length, longestFreezeMs: Math.max(0, ...ty.result.long) }; r.typingUse = ty.usage;
      log(`${name}: typing median ${r.typing.median} ms, p95 ${r.typing.p95} ms`);

      // What the app does by itself after the last letter: saving and everything it sets off.
      const t = Date.now();
      r.onDiskAfterMs = null;
      while (r.onDiskAfterMs === null && Date.now() - t < 60_000) { await sleep(100); if (readFileSync(path.join(ws, rel), "utf8").includes(SENTENCE)) r.onDiskAfterMs = Date.now() - t; }
      await sleep(4000);
      const quiet = await measure(sampler, () => sleep(5000)); r.quietUse = quiet.usage;
      await page.evaluate(() => { window.__bench.long = []; });
      await page.keyboard.type("z");
      const auto = await measure(sampler, () => sleep(8000)); r.oneLetterAutosaveUse = auto.usage;
      r.oneLetterAutosaveFreezesMs = await page.evaluate(() => window.__bench.long.map((x) => x[1]));

      const keyTime = async (key, times) => {
        await page.evaluate(() => { window.__bench.keys = []; });
        for (let i = 0; i < times; i++) { await page.keyboard.press(key); await sleep(150); }
        await sleep(500);
        return stats(await page.evaluate(() => window.__bench.keys));
      };
      r.undo = await keyTime("Control+z", 5); r.redo = await keyTime("Control+y", 5);
      r.jumpToEndMs = round(await page.evaluate(() => { window.__bench.keys = []; }).then(async () => {
        const wait = page.evaluate(() => window.__bench.until(() => undefined, () => document.querySelector(".cm-content").textContent.includes("Last words here")));
        await page.keyboard.press("Control+End"); return wait;
      }));
      await page.keyboard.press("Control+Home");

      // Find in this note.
      await page.keyboard.press("Control+f"); await page.locator(".find-in[name=search]").waitFor();
      r.findInNoteMs = round(await page.evaluate(() => window.__bench.until(() => {
        const f = document.querySelector(".find-in[name=search]"); f.value = "lantern"; f.value = "kettle"; f.dispatchEvent(new Event("input", { bubbles: true }));
      }, () => /match/.test(document.querySelector(".find-count").textContent) && !/^No/.test(document.querySelector(".find-count").textContent))));
      r.findCount = await page.textContent(".find-count");
      await page.keyboard.press("Escape");

      // Going to a short note and back.
      const sw = [];
      for (let i = 0; i < 5; i++) { sw.push({ toShort: await app.openFile(page, "small-0.md", "Heading"), back: await app.openFile(page, rel, "words here") }); await sleep(300); }
      r.switchToShort = stats(sw.map((x) => x.toShort)); r.switchBack = stats(sw.map((x) => x.back));
      r.end = { memory: memoryOf(await sampler.sample(true)), jsHeapMB: await jsHeap(a) };
      r.history = historySize(userData);
    } catch (e) { r.error = String(e).slice(0, 800); log(`${name}: ${r.error}`); }
    results.push(r);
    await a.close(); app.removeDir(ws); app.removeDir(userData);
    save("editor", { results });
  }
}

async function workspaceSuite() {
  const count = Number(opt.notes);
  const ws = app.tempDir("ws"), userData = app.tempDir("profile");
  const t0 = Date.now(); writeWorkspace(ws, count); log(`${count} notes written in ${Date.now() - t0} ms`);
  const a = await app.launch({ exe, userData, workspace: ws });
  const { page, sampler } = a;
  const r = { notes: count };
  try {
    await a.cdp.send("Performance.enable");
    r.startScreen = memoryOf(await sampler.sample());
    const load = await measure(sampler, async () => {
      const t = Date.now();
      r.filesListedMs = round(await app.openWorkspace(page));
      await app.waitIndexed(page);
      r.allNotesReadMs = Date.now() - t;
    });
    r.loadUse = load.usage;
    r.loadFreezesMs = await page.evaluate(() => window.__bench.long.map((x) => x[1]));
    log(`listed ${r.filesListedMs} ms, all read ${r.allNotesReadMs} ms`);
    await app.showRail(page, "Files"); await sleep(5000);
    r.loaded = { memory: memoryOf(await sampler.sample(true)), jsHeapMB: await jsHeap(a) };
    r.idleNothingOpenUse = (await measure(sampler, () => sleep(20_000))).usage;

    await app.expandFolder(page, "folder-000"); await page.locator(`.tree-row[data-rel="${noteRel(1)}"]`).waitFor();
    const opens = [];
    for (let i = 1; i <= 10; i++) { opens.push(await app.openFile(page, noteRel(i), `Heading ${i}`)); await sleep(150); }
    r.openNote = stats(opens);
    const sw = [];
    for (let i = 1; i <= 10; i++) { sw.push(await app.openFile(page, noteRel(i), `Heading ${i}`)); await sleep(150); }
    r.switchOpenNote = stats(sw);

    // Search. The app waits 150 ms after the last letter before it looks.
    await page.keyboard.press("Control+Shift+F");
    const search = async (q) => {
      await page.fill("#search-input", ""); await sleep(400);
      const res = await measure(sampler, () => page.evaluate(() => { window.__bench.long = []; }).then(() => page.evaluate((text) => window.__bench.until(() => {
        const el = document.querySelector("#search-input");
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, text);
        el.dispatchEvent(new Event("input", { bubbles: true }));
      }, () => document.querySelector(".search-panel .search-count") !== null, 20_000), q)));
      return { query: q, ms: round(res.result), answer: await page.evaluate(() => (document.querySelector(".search-count") ?? document.querySelector(".search-panel [role=status]") ?? document.querySelector(".search-panel"))?.innerText.slice(0, 80) ?? ""), cpuMs: res.usage.cpuMs, freezesMs: await page.evaluate(() => window.__bench.long.map((x) => x[1])) };
    };
    r.search = [await search("zebrafinch"), await search("garden"), await search("tag:tag-3"), await search("task:open")];
    log(`search: ${r.search.map((s) => `${s.query} ${s.ms} ms (${s.answer})`).join("; ")}`);
    await page.fill("#search-input", ""); await app.showRail(page, "Files");

    // One letter in an open note, then hands off: what does saving it cost?
    await app.openFile(page, noteRel(1), "Heading 1"); await sleep(4000);
    r.idleNoteOpenUse = (await measure(sampler, () => sleep(20_000))).usage;
    await page.click(".cm-content"); await page.keyboard.press("Control+End");
    const typed = await measure(sampler, () => app.typeKeys(page, ` ${SENTENCE}`));
    r.typing = stats(typed.result.keys); r.typingUse = typed.usage;
    await waitSaved(page).catch(() => undefined); await sleep(count >= 5000 ? 30_000 : 8000);
    await page.evaluate(() => { window.__bench.long = []; window.__bench.gaps = []; });
    r.oneLetterSaveUse = (await measure(sampler, async () => { await page.keyboard.type("z"); await sleep(20_000); })).usage;
    r.oneLetterSaveFreezesMs = await page.evaluate(() => window.__bench.long.map((x) => x[1]));
    log(`one letter: read ${r.oneLetterSaveUse.readMB} MB, ${r.oneLetterSaveUse.cpuMs} ms of processor (idle ${r.idleNoteOpenUse.cpuMs})`);

    // Ctrl+S: until the bytes are in the file.
    const file = path.join(ws, noteRel(1)); const saves = [];
    for (let i = 0; i < 5; i++) {
      await page.keyboard.type(`q${i}`); const t = Date.now(); await page.keyboard.press("Control+s");
      while (!readFileSync(file, "utf8").includes(`q${i}`) && Date.now() - t < 20_000) await sleep(2);
      saves.push(Date.now() - t); await sleep(1500);
    }
    r.saveToDisk = stats(saves);

    // New notes, and deleting them.
    const mdFiles = () => readdirSync(ws, { recursive: true }).map(String).filter((f) => f.endsWith(".md"));
    const before = new Set(mdFiles()); const creates = [];
    for (let i = 0, had = before.size; i < 3; i++) {
      // From the click until the new file is on the disk.
      const t = Date.now(); await page.click('.ui-titlebar-end button[aria-label="New note"]');
      while (mdFiles().length <= had && Date.now() - t < 15_000) await sleep(5);
      const now = mdFiles().length; creates.push(now > had ? Date.now() - t : null); had = now;
      await sleep(2500);
    }
    const made = mdFiles().filter((f) => !before.has(f));
    r.createNote = { ...stats(creates), filesMade: made.length };
    const deletes = [];
    for (const f of made) {
      const rel = f.replaceAll("\\", "/"); const row = page.locator(`.tree-row[data-rel="${rel}"]`);
      try {
        await row.click({ timeout: 5000 }); await row.focus(); const t = Date.now(); await page.keyboard.press("Delete");
        const ok = page.locator(".tn-dialog button, [role=dialog] button, [role=alertdialog] button", { hasText: /move to/i });
        while (existsSync(path.join(ws, f)) && Date.now() - t < 15_000) {
          // Some settings ask first.
          if (await ok.count() > 0) await ok.first().click({ timeout: 1000 }).catch(() => undefined);
          await sleep(5);
        }
        deletes.push(existsSync(path.join(ws, f)) ? null : Date.now() - t);
      } catch (e) { deletes.push(null); r.deleteError = String(e).slice(0, 300); }
      await sleep(1000);
    }
    r.deleteNote = { ...stats(deletes), asked: made.length };
    await sleep(5000);
    r.end = { memory: memoryOf(await sampler.sample(true)), jsHeapMB: await jsHeap(a) };
  } catch (e) { r.error = String(e).slice(0, 800); log(r.error); await page.screenshot({ path: path.join(os.tmpdir(), `bench-error-${count}.png`) }).catch(() => undefined); }
  await a.close();
  save(`workspace-${count}`, { result: r });
  app.removeDir(ws); app.removeDir(userData);
}

/** Works like a busy person for `minutes`, and checks every file afterwards. */
async function soakSuite() {
  const count = Number(opt.notes), minutes = Number(opt.minutes), EDITED = 20;
  const ws = app.tempDir("ws"), userData = app.tempDir("profile");
  writeWorkspace(ws, count);
  const files = readdirSync(ws, { recursive: true }).map(String).filter((f) => f.endsWith(".md"));
  const expected = new Map(files.map((f) => [f.replaceAll("\\", "/"), readFileSync(path.join(ws, f), "utf8")]));
  const a = await app.launch({ exe, userData, workspace: ws });
  const { page, sampler } = a;
  await a.cdp.send("Performance.enable");
  await app.openWorkspace(page); await app.waitIndexed(page); await app.showRail(page, "Files");
  await app.expandFolder(page, "folder-000"); await sleep(5000);
  const samples = [], failures = [], keyTimes = [];
  let edits = 0, searches = 0, outside = 0, unconfirmed = 0;
  const start = Date.now(), end = start + minutes * 60_000;
  let prev = await sampler.sample(), prevAt = Date.now();
  const snap = async () => {
    const now = await sampler.sample(true), at = Date.now();
    const u = usageBetween(prev, now, at - prevAt);
    const m = memoryOf(now);
    samples.push({ minute: round((at - start) / 60_000, 2), ...m.total, byType: m.byType, jsHeapMB: await jsHeap(a), cpuPercent: u.cpuPercent, readMB: u.readMB, edits, history: historySize(userData), typingMedianMs: stats(keyTimes.splice(0)).median ?? null });
    prev = now; prevAt = at;
    const s = samples.at(-1); log(`${s.minute} min: ${s.workingSetMB} MB, heap ${s.jsHeapMB} MB, cpu ${s.cpuPercent}%, read ${s.readMB} MB, history ${s.history.files} files, ${edits} edits`);
  };
  await snap();
  let nextSnap = Date.now() + 30_000;
  for (let n = 0; Date.now() < end; n++) {
    const i = 1 + (n % EDITED), rel = noteRel(i);
    try {
      const shown = await app.openFile(page, rel, `Heading ${i}`);
      if (shown === null) { failures.push({ at: Date.now() - start, what: "open", rel }); continue; }
      await page.click(".cm-content"); await page.keyboard.press("Control+End");
      const text = `edit ${n} ok `;
      const typed = await app.typeKeys(page, text, 25);
      keyTimes.push(...typed.keys); edits++;
      expected.set(rel, expected.get(rel) + text);
      // Hands off for a moment, so the app saves by itself.
      const t = Date.now(); let ok = false;
      while (!ok && Date.now() - t < 15_000) { await sleep(100); ok = readFileSync(path.join(ws, rel), "utf8").includes(text.trim()); }
      if (!ok) { unconfirmed++; failures.push({ at: Date.now() - start, what: "autosave took over 15 s", rel }); }
      if (n % 5 === 4) {
        await page.keyboard.press("Control+Shift+F"); await page.fill("#search-input", "zebrafinch");
        await page.waitForFunction(() => /match|No /.test(document.querySelector(".search-count")?.textContent ?? ""), null, { timeout: 15_000 });
        const said = await page.textContent(".search-count"); searches++;
        if (!said.includes(`in ${Math.ceil(count / 100)} note`)) failures.push({ at: Date.now() - start, what: "search", said });
        await page.fill("#search-input", ""); await app.showRail(page, "Files");
      }
      if (n % 7 === 6) {
        // Another program changes a note that is not open.
        const other = noteRel(EDITED + 30 + (n % 50)); const next = `${expected.get(other)}outside ${n}\n`;
        writeFileSync(path.join(ws, other), next); expected.set(other, next); outside++;
      }
    } catch (e) { failures.push({ at: Date.now() - start, what: String(e).slice(0, 200), rel }); await page.keyboard.press("Escape").catch(() => undefined); }
    if (Date.now() >= nextSnap) { await snap(); nextSnap = Date.now() + 30_000; }
  }
  await sleep(6000); await snap();
  const freezes = await page.evaluate(() => window.__bench.gaps);
  const settled = (await measure(sampler, () => sleep(20_000))).usage;
  await a.close();
  const wrong = [];
  const norm = (s) => s;
  for (const [rel, text] of expected) {
    const got = existsSync(path.join(ws, rel)) ? readFileSync(path.join(ws, rel), "utf8") : null;
    if (got === null || norm(got) !== norm(text)) wrong.push({ rel, expectedLength: text.length, gotLength: got?.length ?? null, gotEnd: got?.slice(-120), expectedEnd: text.slice(-120) });
  }
  const left = readdirSync(ws, { recursive: true }).map(String).filter((f) => f.includes(".tmp-"));
  save(`soak-${count}`, { minutes, notes: count, edits, searches, outsideChanges: outside, failures, unconfirmed, notesChecked: expected.size, notesWrong: wrong, tempFilesLeft: left, freezesOver250ms: freezes, settledUse: settled, samples });
  app.removeDir(ws); app.removeDir(userData);
}

mkdirSync(opt.out, { recursive: true });
const suites = { startup: startupSuite, editor: editorSuite, workspace: workspaceSuite, soak: soakSuite };
await suites[opt.suite]();
void noteName; void performance;
process.exit(0);
