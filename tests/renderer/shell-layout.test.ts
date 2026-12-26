import { describe, expect, it } from "vitest";
import { captionSide, shellPanels, shellWidth } from "../../apps/desktop/src/renderer/shell-layout";

describe("shell widths", () => {
  it("changes at 1200 and 900", () => {
    expect([1440, 1200, 1199, 1024, 900, 899, 800].map((w) => shellWidth(w, 1)))
      .toEqual(["wide", "wide", "medium", "medium", "medium", "narrow", "narrow"]);
  });

  it("counts the zoom inside the app as less room", () => {
    expect(shellWidth(1440, 1.25)).toBe("medium");
    expect(shellWidth(1280, 2)).toBe("narrow");
    expect(shellWidth(1024, 0.8)).toBe("wide");
  });
});

describe("which panels show", () => {
  const both = { sidebar: true, panel: true };
  it("shows what is remembered when there is room", () => {
    expect(shellPanels("wide", both, null)).toEqual({ sidebar: true, panel: true });
    expect(shellPanels("wide", { sidebar: false, panel: true }, null)).toEqual({ sidebar: false, panel: true });
  });

  it("starts with sliding panels closed", () => {
    expect(shellPanels("medium", both, null)).toEqual({ sidebar: true, panel: false });
    expect(shellPanels("narrow", both, null)).toEqual({ sidebar: false, panel: false });
  });

  it("never slides two panels at once", () => {
    expect(shellPanels("narrow", both, "sidebar")).toEqual({ sidebar: true, panel: false });
    expect(shellPanels("narrow", both, "panel")).toEqual({ sidebar: false, panel: true });
  });
});

describe("room for the window buttons", () => {
  it("is on the side the system draws them, and nowhere with a system frame", () => {
    expect(captionSide("windows", "auto")).toBe("end");
    expect(captionSide("macos", "auto")).toBe("start");
    expect(captionSide("linux", "auto")).toBe("none");
    expect(captionSide("windows", "native")).toBe("none");
  });
});
