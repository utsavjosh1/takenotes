import { describe, expect, it } from "vitest";
import { startsRightToLeft } from "../../apps/desktop/src/renderer/editor/direction";

describe("line direction", () => {
  it("follows the first letter, past marks and numbers", () => {
    for (const line of ["שלום world", "- [ ] משימה", "> ציטוט", "1. مرحبا", "## \"כותרת\""]) expect(startsRightToLeft(line)).toBe(true);
    for (const line of ["", "- ", "2026", "Hello שלום", "# Über", "日本語"]) expect(startsRightToLeft(line)).toBe(false);
  });
});
