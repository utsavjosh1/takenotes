import { version } from "../../../package.json";

export const site = {
  version,
  repository: "https://github.com/utsavjosh1/takenotes",
  releases: "https://github.com/utsavjosh1/takenotes/releases/latest",
  issues: "https://github.com/utsavjosh1/takenotes/issues",
  author: { name: "Utsav Joshi", href: "https://github.com/utsavjosh1" },
};

export const navigation = [
  { label: "Features", href: "#features" },
  { label: "Limits", href: "#limits" },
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

type Themed<T> = Record<"light" | "dark", T>;
type Detail = { src: Themed<string>; width: number; height: number; alt: string };
export type Feature = { title: string; text: string; picture?: Detail };

// Say only what the released app does. Check each line against the app before changing it.
export const features: readonly Feature[] = [
  { title: "Tasks, from any note", text: "Start a line with `- [ ]` and give it a date. It shows up in Today and Tasks with the name of the note it came from. Tick it there and the line in the note is ticked too." },
  { title: "A calendar", text: "An event is a note with a start and an end time. Drag a task onto an hour to plan it for then." },
  {
    title: "Links between notes", text: "Type `[[` and pick a note. The panel beside each note lists what it links to, and which notes link back to it.",
    picture: {
      src: { light: new URL("./assets/links-light.webp", import.meta.url).href, dark: new URL("./assets/links-dark.webp", import.meta.url).href },
      width: 596, height: 656, alt: "The panel beside the Kitchen garden note: its three headings, three notes that link to it, and two it links to.",
    },
  },
  {
    title: "Search", text: "Ctrl+P opens a note by name and forgives small typos. Ctrl+Shift+F looks inside the notes, up to 10,000 of them.",
    picture: {
      src: { light: new URL("./assets/search-light.webp", import.meta.url).href, dark: new URL("./assets/search-dark.webp", import.meta.url).href },
      width: 492, height: 560, alt: "A search for tomato, with four matches in three notes and the word marked in each line.",
    },
  },
  { title: "Changes from outside", text: "If Git or another editor changes a note while you have unsaved edits in it, takenotes stops and asks which one to keep. You can compare them first. Older versions stay on your computer for 7 days." },
  { title: "AI tools, if you want them", text: "Claude Code and other tools that use MCP can read and change notes, once you approve each one in Settings. Until then they can’t see anything." },
  { title: "Linux folders on Windows", text: "On Windows, takenotes can open a folder inside WSL 2 with Ubuntu 22.04 or 24.04." },
];

export const limits: readonly { title: string; text: string }[] = [
  { title: "No sync", text: "Notes stay on one computer, unless you sync the folder yourself." },
  { title: "No phone app", text: "One is started, but there is nothing to install." },
  { title: "WSL needs more testing", text: "It hasn’t been tried enough on real Windows machines. Start with a copy of your notes." },
  { title: "No backup", text: "The 7 days of older versions are on the same disk as your notes. Keep a backup somewhere else." },
];

export const downloads: readonly { system: string; file: string }[] = [
  { system: "Windows 11", file: `takenotes-${version}-win-x64.exe` },
  { system: "Windows 11, without installing", file: `takenotes-${version}-win-x64.zip` },
  { system: "Mac with Apple silicon", file: `takenotes-${version}-mac-arm64.dmg` },
  { system: "Mac with Intel", file: `takenotes-${version}-mac-x64.dmg` },
  { system: "Ubuntu or Debian", file: `takenotes-${version}-linux-amd64.deb` },
  { system: "Other Linux", file: `takenotes-${version}-linux-x86_64.AppImage` },
];

type ThemedPicture = Themed<{ wide: string; small: string }>;
export type AppView = { id: "write" | "today" | "calendar"; label: string; caption: string; alt: string; pictures: ThemedPicture };

// Screenshots of the desktop app showing made-up notes. How to retake them: ASSETS.md.
export const appViews: readonly AppView[] = [
  {
    id: "write", label: "Write",
    caption: "A note open for writing.",
    alt: "A note called Kitchen garden open in takenotes, with headings, a short task list with dates, and a link to another note.",
    pictures: {
      light: { wide: new URL("./assets/write-light.webp", import.meta.url).href, small: new URL("./assets/write-light-small.webp", import.meta.url).href },
      dark: { wide: new URL("./assets/write-dark.webp", import.meta.url).href, small: new URL("./assets/write-dark-small.webp", import.meta.url).href },
    },
  },
  {
    id: "today", label: "Today",
    caption: "Everything dated today, from all your notes.",
    alt: "The Today page in takenotes, listing four planned events and tasks in time order, then two tasks due today.",
    pictures: {
      light: { wide: new URL("./assets/today-light.webp", import.meta.url).href, small: new URL("./assets/today-light-small.webp", import.meta.url).href },
      dark: { wide: new URL("./assets/today-dark.webp", import.meta.url).href, small: new URL("./assets/today-dark-small.webp", import.meta.url).href },
    },
  },
  {
    id: "calendar", label: "Calendar",
    caption: "Events in green, planned tasks in violet.",
    alt: "The Calendar page in takenotes, with events such as Garden club and planned tasks placed on their hours.",
    pictures: {
      light: { wide: new URL("./assets/calendar-light.webp", import.meta.url).href, small: new URL("./assets/calendar-light-small.webp", import.meta.url).href },
      dark: { wide: new URL("./assets/calendar-dark.webp", import.meta.url).href, small: new URL("./assets/calendar-dark-small.webp", import.meta.url).href },
    },
  },
];
