import { describe, expect, it } from "vitest";
import { firstLine, parseDocument } from "@takenotes/core/index/document";
import { dayLabel, longDay, plainInline, rangeLabel, timeOf } from "@takenotes/core/productivity/labels";

const T = "2026-12-26";

describe("plainInline", () => {
  it("shows links by their name", () => {
    expect(plainInline("Review [[Notes/Meeting Notes]] and [[a/B#Goals|the goals]]")).toBe("Review Meeting Notes and the goals");
    expect(plainInline("[[#Heading]] in [the site](https://example.com)")).toBe("Heading in the site");
  });
  it("drops emphasis but not sums or names with underscores", () => {
    expect(plainInline("**Call** *Sam* about `x`")).toBe("Call Sam about x");
    expect(plainInline("2 * 3 * 4 in my_file_name")).toBe("2 * 3 * 4 in my_file_name");
  });
});

describe("dates in words", () => {
  it("names the days near today", () => {
    expect([T, "2026-12-27", "2026-12-25"].map((d) => dayLabel(d, T, "en-GB"))).toEqual(["Today", "Tomorrow", "Yesterday"]);
  });
  it("adds the year only when it is another one", () => {
    expect(dayLabel("2026-12-21", T, "en-GB")).toBe("21 Dec");
    expect(dayLabel("2027-01-02", T, "en-GB")).toBe("2 Jan 2027");
    expect(dayLabel("someday", T)).toBe("someday");
  });
  it("reads a time when there is one", () => {
    expect([timeOf("2026-12-26T09:30"), timeOf("2026-12-26"), timeOf(undefined)]).toEqual(["09:30", "", ""]);
  });
  it("writes headings for a day, a week and a month", () => {
    expect(longDay(T, "en-GB")).toBe("Saturday 26 December");
    expect(rangeLabel("week", "2026-12-21", "2026-12-27", "en-GB")).toMatch(/^21\s?–\s?27 December 2026$/);
    expect(rangeLabel("month", "2026-12-01", "2026-12-31", "en-GB")).toBe("December 2026");
  });
});

describe("firstLine", () => {
  const of = (text: string) => firstLine(parseDocument("w", "n.md", text, { hash: "h", size: 1, mtimeMs: 0 }));
  it("skips the details, headings and pictures", () => {
    expect(of("---\ntags: [a]\ntitle: T\n---\n\n# Head\n\n![[p.png]]\n\n- [ ] Buy milk @due(2026-12-27)\n")).toBe("Buy milk");
  });
  it("is empty for a note with nothing written", () => {
    expect(of("# Only a heading\n")).toBe("");
  });
});
