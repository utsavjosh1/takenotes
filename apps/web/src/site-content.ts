import hosting from "../vercel.json";

// The download links live in vercel.json, so a click on /download/windows starts
// the file straight away. They name a published release: change them after a
// release is out, not when the version number goes up.
const released = (id: string) => hosting.redirects.find((r) => r.source === `/download/${id}`)!.destination.split("/").pop()!;

export const site = {
  version: released("windows").split("-")[1]!,
  repository: "https://github.com/utsavjosh1/takenotes",
  issues: "https://github.com/utsavjosh1/takenotes/issues",
  author: { name: "Utsav Joshi", href: "https://github.com/utsavjosh1" },
};

export const navigation = [
  { label: "What it does", href: "#features" },
  { label: "For coders", href: "#code" },
  { label: "Download", href: "#download" },
  { label: "Blog", href: "#/blog" },
];

/** The note in the Write picture, as it is on disk. Keep the two the same. */
export const sampleFile = {
  path: "Notes/Projects/Kitchen garden.md",
  text: `---
tags: [garden]
---

# Kitchen garden

Four raised beds along the south wall. Start small, water early, and plant only what we like to eat.

## This month

- [x] Measure the beds @due(2026-12-30)
- [ ] Order tomato and basil seeds @due(2027-01-02)
- [ ] Mend the cold frame @scheduled(2027-01-02T16:00)
- [ ] Turn the compost @due(2027-01-04)

## What goes where

The sunny bed gets tomatoes and basil. Peas climb the fence, and lettuce stays in the shade behind them. The full list is in [[Planting plan]].

## Keep in mind

Rain barrel first, hose second. Notes on the soil are in [[Soil test]].`,
};

/** What grep prints for the open tasks in that note, so the numbers are never wrong. */
export const openTasks = sampleFile.text.split("\n").flatMap((line, i) => line.includes("[ ]") ? [`${sampleFile.path}:${i + 1}:${line}`] : []).join("\n");

type Themed<T> = Record<"light" | "dark", T>;
export type Picture = { alt: string; width: number; height: number; wide: Themed<string>; small?: Themed<string> };

// Screenshots of the desktop app showing made-up notes. How to retake them: ASSETS.md.
export const pictures = {
  write: {
    alt: "A note called Kitchen garden open in takenotes, with headings, a short task list with dates, and a link to another note.",
    width: 2240, height: 1400,
    wide: { light: new URL("./assets/write-light.webp", import.meta.url).href, dark: new URL("./assets/write-dark.webp", import.meta.url).href },
    small: { light: new URL("./assets/write-light-small.webp", import.meta.url).href, dark: new URL("./assets/write-dark-small.webp", import.meta.url).href },
  },
  today: {
    alt: "The Today page in takenotes, listing four planned events and tasks in time order, then two tasks due today.",
    width: 2240, height: 1400,
    wide: { light: new URL("./assets/today-light.webp", import.meta.url).href, dark: new URL("./assets/today-dark.webp", import.meta.url).href },
    small: { light: new URL("./assets/today-light-small.webp", import.meta.url).href, dark: new URL("./assets/today-dark-small.webp", import.meta.url).href },
  },
  calendar: {
    alt: "The Calendar page in takenotes, with events such as Garden club and planned tasks placed on their hours.",
    width: 2240, height: 1400,
    wide: { light: new URL("./assets/calendar-light.webp", import.meta.url).href, dark: new URL("./assets/calendar-dark.webp", import.meta.url).href },
    small: { light: new URL("./assets/calendar-light-small.webp", import.meta.url).href, dark: new URL("./assets/calendar-dark-small.webp", import.meta.url).href },
  },
  search: {
    alt: "A search for tomato, with four matches in three notes and the word marked in each line.",
    width: 492, height: 560,
    wide: { light: new URL("./assets/search-light.webp", import.meta.url).href, dark: new URL("./assets/search-dark.webp", import.meta.url).href },
  },
} satisfies Record<string, Picture>;

// Say only what the released app does. Check each line against the app before changing it.
export const everyday: readonly { id: "today" | "search" | "calendar"; title: string; text: string }[] = [
  { id: "today", title: "See what’s due today", text: "Put a date on a task in any note. Today shows them all on one page, and ticking one there ticks it in the note too." },
  { id: "search", title: "Find it by any word", text: "Type a word you remember and see every note that has it." },
  { id: "calendar", title: "Plan your week", text: "Drag a task onto an hour. Events and tasks share one calendar." },
];

export const forCoders: readonly { title: string; text: string }[] = [
  { title: "Plain .md files", text: "No database and no export step. Keep the folder in Git, grep it, or open it in your own editor." },
  { title: "AI tools over MCP", text: "Claude Code and other MCP tools can read and change notes, once you approve each one in Settings. Until then they can’t see anything." },
  { title: "Keyboard first", text: "`Ctrl+P` opens a note by name and forgives typos. `Ctrl+Shift+F` looks inside them. `[[` links one note to another." },
  { title: "Changes from outside", text: "If Git or another editor changes a note while you have unsaved edits, takenotes stops and asks which one to keep." },
  { title: "WSL folders", text: "On Windows it can open a folder inside WSL 2 with Ubuntu 22.04 or 24.04. This needs more testing, so start with a copy." },
];

export const limits: readonly string[] = [
  "Notes stay on one computer. There is no sync and no phone app yet.",
  "This is an early version. Keep a backup of your notes somewhere else.",
];

export type SystemId = "windows" | "mac" | "linux";
type Download = { label: string; href: string; file: string };
const download = (label: string, id: string): Download => ({ label, href: `/download/${id}`, file: released(id) });

export const systems: readonly { id: SystemId; name: string; needs: string; main: Download; other: Download; steps: readonly string[] }[] = [
  {
    id: "windows", name: "Windows", needs: "Windows 11",
    main: download("Download for Windows", "windows"), other: download("Zip, without installing", "windows-zip"),
    steps: ["Open the file you just downloaded.", "Windows will warn you, because the app isn’t signed yet. Choose “More info”, then “Run anyway”.", "Pick a folder for your notes and start typing."],
  },
  {
    id: "mac", name: "Mac", needs: "Apple chip (M1 or newer)",
    main: download("Download for Mac", "mac"), other: download("Older Mac with Intel", "mac-intel"),
    steps: ["Open the file and drag takenotes to Applications.", "Your Mac will block it the first time, because the app isn’t signed yet. Allow it in System Settings, under Privacy & Security.", "Pick a folder for your notes and start typing."],
  },
  {
    id: "linux", name: "Linux", needs: "Ubuntu or Debian",
    main: download("Download for Linux", "linux"), other: download("AppImage, for other Linux", "linux-appimage"),
    steps: ["Open the .deb file with your software installer.", "Start takenotes from your apps.", "Pick a folder for your notes and start typing."],
  },
];

/** Which installer suits this browser. Phones and tablets get none. */
export function detectSystem(userAgent: string, touchPoints = 0): SystemId | null {
  if (/Android|iPhone|iPad|iPod|CrOS/i.test(userAgent)) return null;
  if (/Windows NT/i.test(userAgent)) return "windows";
  if (/Macintosh/i.test(userAgent)) return touchPoints > 1 ? null : "mac"; // an iPad says it is a Mac
  return /Linux/i.test(userAgent) ? "linux" : null;
}
