/** Memory, CPU time and disk use per process, read from the operating system and not from the browser. */
import { spawn } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { isWindows, round, sleep } from "./util.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const TICK_MS = 10; // Linux counts CPU time in hundredths of a second.

function typeFromArgs(args) {
  const sub = /--utility-sub-type=([A-Za-z._]+)/.exec(args);
  if (sub) return `utility:${sub[1]}`;
  return /--type=([a-z-]+)/.exec(args)?.[1] ?? "main";
}

function linuxSample(rootPid) {
  const procs = new Map();
  for (const d of readdirSync("/proc")) {
    if (!/^\d+$/.test(d)) continue;
    try {
      const stat = readFileSync(`/proc/${d}/stat`, "utf8");
      const f = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
      procs.set(Number(d), { ppid: Number(f[1]), cpuMs: (Number(f[11]) + Number(f[12])) * TICK_MS });
    } catch { /* gone */ }
  }
  const mine = new Set([rootPid]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const [pid, p] of procs) if (!mine.has(pid) && mine.has(p.ppid)) { mine.add(pid); grew = true; }
  }
  const out = [];
  for (const pid of mine) {
    const p = procs.get(pid);
    if (!p) continue;
    try {
      const read = (f) => readFileSync(`/proc/${pid}/${f}`, "utf8");
      const kb = (text, key) => Number(new RegExp(`^${key}:\\s+(\\d+)`, "m").exec(text)?.[1] ?? 0) * 1024;
      const roll = read("smaps_rollup"), status = read("status"), io = read("io");
      const num = (key) => Number(new RegExp(`^${key}: (\\d+)`, "m").exec(io)?.[1] ?? 0);
      out.push({
        pid, type: typeFromArgs(read("cmdline").replaceAll("\0", " ")), ws: kb(roll, "Rss"), pss: kb(roll, "Pss"),
        private: kb(roll, "Private_Clean") + kb(roll, "Private_Dirty"), peakWs: kb(status, "VmHWM"),
        cpuMs: p.cpuMs, readBytes: num("rchar"), readOps: num("syscr"), writeBytes: num("wchar"),
      });
    } catch { /* gone */ }
  }
  return out;
}

export function createSampler(rootPid, marker) {
  if (!isWindows) return { sample: async () => linuxSample(rootPid), stop: () => undefined };
  const ps = spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(here, "sampler.ps1"), "-Marker", marker], { stdio: ["pipe", "pipe", "inherit"] });
  const waiting = [];
  createInterface({ input: ps.stdout }).on("line", (l) => waiting.shift()?.(l));
  let chain = Promise.resolve();
  const ask = (full) => new Promise((resolve) => {
    waiting.push((l) => { try { resolve(JSON.parse(l)); } catch { resolve([]); } });
    ps.stdin.write(full ? "full\n" : "quick\n");
  });
  return {
    sample: (full = false) => { const next = chain.then(() => ask(full)); chain = next; return next; },
    stop: () => { ps.stdin.end("quit\n"); },
  };
}

const MB = 1024 * 1024;
const sum = (list, key) => list.reduce((n, p) => n + (p[key] ?? 0), 0);

/** One sample as megabytes, by kind of process. */
export function memoryOf(sample) {
  const byType = {};
  for (const p of sample) {
    const t = p.type.startsWith("utility") ? "utility" : p.type === "gpu-process" ? "gpu" : p.type;
    const e = (byType[t] ??= { processes: 0, workingSetMB: 0, privateMB: 0 });
    e.processes++;
    e.workingSetMB += p.ws / MB;
    e.privateMB += p.private / MB;
    if (p.privateWs) e.privateWorkingSetMB = (e.privateWorkingSetMB ?? 0) + p.privateWs / MB;
    if (p.pss) e.pssMB = (e.pssMB ?? 0) + p.pss / MB;
  }
  for (const e of Object.values(byType)) for (const k of Object.keys(e)) e[k] = round(e[k]);
  const total = { processes: sample.length, workingSetMB: round(sum(sample, "ws") / MB), privateMB: round(sum(sample, "private") / MB), peakWorkingSetMB: round(sum(sample, "peakWs") / MB) };
  if (sample.some((p) => p.privateWs)) total.privateWorkingSetMB = round(sum(sample, "privateWs") / MB);
  if (sample.some((p) => p.pss)) total.pssMB = round(sum(sample, "pss") / MB);
  return { total, byType };
}

/** What the app used between two samples. `cpuPercent` is of one processor core. */
export function usageBetween(a, b, wallMs) {
  const before = new Map(a.map((p) => [p.pid, p]));
  const cpu = {};
  let cpuMs = 0, readBytes = 0, readOps = 0, writeBytes = 0;
  for (const p of b) {
    const q = before.get(p.pid) ?? { cpuMs: 0, readBytes: 0, readOps: 0, writeBytes: 0 };
    const d = p.cpuMs - q.cpuMs;
    const t = p.type.startsWith("utility") ? "utility" : p.type === "gpu-process" ? "gpu" : p.type;
    cpu[t] = round((cpu[t] ?? 0) + d, 0);
    cpuMs += d;
    readBytes += p.readBytes - q.readBytes;
    readOps += p.readOps - q.readOps;
    writeBytes += p.writeBytes - q.writeBytes;
  }
  return { wallMs: round(wallMs, 0), cpuMs: round(cpuMs, 0), cpuPercent: round((cpuMs / wallMs) * 100), cpuMsByType: cpu, readMB: round(readBytes / MB, 2), readOps, writeMB: round(writeBytes / MB, 2) };
}

/** Runs `fn` and reports what the app used while it ran, plus `settleMs` after. */
export async function measure(sampler, fn, settleMs = 0) {
  const a = await sampler.sample();
  const t = Date.now();
  const result = await fn();
  if (settleMs) await sleep(settleMs);
  const wall = Date.now() - t;
  return { result, usage: usageBetween(a, await sampler.sample(), wall) };
}
