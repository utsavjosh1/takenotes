import { describe, expect, it } from "vitest";
import { createKeyedQueue } from "../../apps/desktop/src/renderer/keyed-queue";

describe("createKeyedQueue", () => {
  it("runs one note's saves and renames in order, without holding up other notes", async () => {
    const queue = createKeyedQueue();
    const log: string[] = [];
    let release = (): void => undefined;
    const first = queue("a", async () => { await new Promise<void>((r) => { release = r; }); log.push("save a"); });
    const second = queue("a", async () => { log.push("rename a"); });
    await queue("b", async () => { log.push("save b"); });
    expect(log).toEqual(["save b"]);
    release();
    await Promise.all([first, second]);
    expect(log).toEqual(["save b", "save a", "rename a"]);
  });
  it("carries on after a task that failed, and hands back results", async () => {
    const queue = createKeyedQueue();
    const bad = queue("a", () => Promise.reject(new Error("disk")));
    const good = queue("a", async () => 7);
    await expect(bad).rejects.toThrow("disk");
    expect(await good).toBe(7);
  });
});
