import { describe, expect, it } from "vitest";
import { placeTimed, removeScheduledToken, rewriteScheduledDay, rewriteScheduledHour } from "@takenotes/core/productivity/calendar";

describe("rewriteScheduledHour", () => {
  it("adds a token when none exists and leaves @due alone", () => {
    expect(rewriteScheduledHour("- [ ] Draft @due(2026-10-30)", "2026-10-28", 9)).toBe("- [ ] Draft @due(2026-10-30) @scheduled(2026-10-28T09:00)");
  });
  it("replaces an existing scheduled time only", () => {
    expect(rewriteScheduledHour("- [ ] A @scheduled(2026-10-27T08:30) @due(2026-11-01)", "2026-10-28", 14)).toBe("- [ ] A @scheduled(2026-10-28T14:00) @due(2026-11-01)");
  });
  it("rejects bad input", () => {
    expect(() => rewriteScheduledHour("- [ ] A", "tomorrow", 9)).toThrow();
    expect(() => rewriteScheduledHour("- [ ] A", "2026-10-28", 24)).toThrow();
  });
});

describe("removeScheduledToken", () => {
  it("drops only the scheduled token", () => {
    expect(removeScheduledToken("- [ ] A @scheduled(2026-10-28T09:00) @due(2026-11-01)")).toBe("- [ ] A @due(2026-11-01)");
  });
});

describe("rewriteScheduledDay", () => {
  it("sets a day without a time and touches nothing else", () => {
    expect(rewriteScheduledDay("- [ ] A @scheduled(2026-10-28T09:00) @due(2026-11-01)", "2026-10-30")).toBe("- [ ] A @scheduled(2026-10-30) @due(2026-11-01)");
    expect(rewriteScheduledDay("- [ ] A", "2026-10-30")).toBe("- [ ] A @scheduled(2026-10-30)");
  });
});

describe("placeTimed", () => {
  const at = (t: string, end?: string) => ({ start: `2026-10-28T${t}`, ...(end ? { end: `2026-10-28T${end}` } : {}) });
  it("gives overlapping items a column each and leaves the others whole", () => {
    expect(placeTimed([at("09:00", "10:00"), at("09:30", "10:30"), at("11:00", "12:00")])).toEqual([
      { from: 540, minutes: 60, column: 0, columns: 2 },
      { from: 570, minutes: 60, column: 1, columns: 2 },
      { from: 660, minutes: 60, column: 0, columns: 1 },
    ]);
  });
  it("uses half an hour for a task and an hour for an event with no end", () => {
    expect(placeTimed([{ ...at("09:00"), task: true }, at("13:15")]).map((p) => p.minutes)).toEqual([30, 60]);
  });
  it("never makes a bar too short to read, whatever the end says", () => {
    expect(placeTimed([at("09:00", "09:05"), at("12:00", "11:00")]).map((p) => p.minutes)).toEqual([30, 60]);
  });
});
