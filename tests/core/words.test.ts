import { describe, expect, it } from "vitest";
import { countWords } from "@takenotes/core/markdown/words";

describe("countWords", () => {
  it("counts what a person wrote, not the marks around it", () => {
    expect(countWords("")).toBe(0);
    expect(countWords("  \n ")).toBe(0);
    expect(countWords("## Goals\n\n- Faster homepage\n- [ ] Ship it\n---\n")).toBe(5);
    expect(countWords("don’t well-known 3.5")).toBe(3);
  });
  it("leaves the details block out", () => {
    expect(countWords("---\nstatus: active\n---\nTwo words")).toBe(2);
    expect(countWords("---\r\nstatus: active\r\n---\r\nTwo words")).toBe(2);
    expect(countWords("---\nnever closed")).toBe(2);
  });
  it("splits writing that has no spaces between words", () => {
    expect(countWords("今日は天気がいいですね")).toBeGreaterThan(3);
    expect(countWords("สวัสดีชาวโลก")).toBeGreaterThan(1);
    expect(countWords("Meeting 会議 notes")).toBe(3);
    expect(countWords("שלום עולם")).toBe(2);
  });
});
