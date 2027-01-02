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
  { label: "The app", href: "#features" },
  { label: "For coders", href: "#code" },
  { label: "Download", href: "#download" },
  { label: "Blog", href: "#/blog" },
];

type Themed<T> = Record<"light" | "dark", T>;
export type AppView = { id: "write" | "today" | "calendar"; label: string; caption: string; alt: string; pictures: Themed<{ wide: string; small: string }> };

// Screenshots of the desktop app showing made-up notes. How to retake them: ASSETS.md.
export const appViews: readonly AppView[] = [
  {
    id: "write", label: "Write", caption: "A note, with its tasks and links.",
    alt: "A note called Kitchen garden open in takenotes, with headings, a short task list with dates, and a link to another note.",
    pictures: {
      light: { wide: new URL("./assets/write-light.webp", import.meta.url).href, small: new URL("./assets/write-light-small.webp", import.meta.url).href },
      dark: { wide: new URL("./assets/write-dark.webp", import.meta.url).href, small: new URL("./assets/write-dark-small.webp", import.meta.url).href },
    },
  },
  {
    id: "today", label: "Today", caption: "Everything for today, from all your notes.",
    alt: "The Today page in takenotes, listing four planned events and tasks in time order, then two tasks due today.",
    pictures: {
      light: { wide: new URL("./assets/today-light.webp", import.meta.url).href, small: new URL("./assets/today-light-small.webp", import.meta.url).href },
      dark: { wide: new URL("./assets/today-dark.webp", import.meta.url).href, small: new URL("./assets/today-dark-small.webp", import.meta.url).href },
    },
  },
  {
    id: "calendar", label: "Calendar", caption: "Your week. Drag a task onto an hour to plan it.",
    alt: "The Calendar page in takenotes, with events such as Garden club and planned tasks placed on their hours.",
    pictures: {
      light: { wide: new URL("./assets/calendar-light.webp", import.meta.url).href, small: new URL("./assets/calendar-light-small.webp", import.meta.url).href },
      dark: { wide: new URL("./assets/calendar-dark.webp", import.meta.url).href, small: new URL("./assets/calendar-dark-small.webp", import.meta.url).href },
    },
  },
];

// Say only what the released app does. Check each line against the app before changing it.
export const forCoders: readonly { title: string; text: string }[] = [
  { title: "Plain .md files", text: "No database and no export step. Keep the folder in Git, grep it, or open it in your own editor." },
  { title: "AI tools over MCP", text: "Claude Code and other MCP tools can read and change notes, once you approve each one in Settings. Until then they can’t see anything." },
  { title: "Keyboard first", text: "`Ctrl+P` opens a note by name and forgives typos. `Ctrl+Shift+F` looks inside them. `[[` links one note to another." },
  { title: "Changes from outside", text: "If Git or another editor changes a note while you have unsaved edits, takenotes stops and asks which one to keep." },
  { title: "Folders inside WSL", text: "On Windows it opens notes that live in Linux, in WSL 2. It’s made for Ubuntu 22.04 and 24.04. Other systems you have there are listed too, but they haven’t been tested." },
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
    id: "windows", name: "Windows", needs: "Windows 11, and Linux folders in WSL",
    main: download("Download for Windows", "windows"), other: download("Zip, without installing", "windows-zip"),
    steps: ["Open the file you just downloaded.", "Windows will warn you, because the app isn’t signed yet. Choose “More info”, then “Run anyway”.", "Pick a folder for your notes and start typing."],
  },
  {
    id: "mac", name: "Mac", needs: "With an Apple chip, M1 or newer",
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
