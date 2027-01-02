import { redirects } from "../vercel.json";

// The download links live in vercel.json, so a click on /download/windows starts
// the file straight away. They name a published release: change them after a
// release is out, not when the version number goes up.
const released = (id: string) => redirects.find((r) => r.source === `/download/${id}`)!.destination.split("/").pop()!;

export const site = {
  name: "takenotes",
  origin: "https://takenote.utsavjoshi.com",
  version: released("windows").split("-")[1]!,
  repository: "https://github.com/utsavjosh1/takenotes",
  issues: "https://github.com/utsavjosh1/takenotes/issues",
  author: { name: "Utsav Joshi", href: "https://github.com/utsavjosh1" },
};

export const navigation = [
  { label: "Features", href: "/#features" },
  { label: "For coders", href: "/#code" },
  { label: "Good to know", href: "/#questions" },
  { label: "Blog", href: "/blog" },
];

/** The note in the Write picture, as it is on disk. Keep the two the same. */
export const sampleFile = {
  path: "Notes/Projects/Kitchen garden.md",
  text: `# Kitchen garden

Four raised beds along the south wall. Start small, water early, and plant only what we like to eat.

## This month

- [x] Measure the beds @due(2026-12-30)
- [ ] Order tomato and basil seeds @due(2027-01-02)
- [ ] Mend the cold frame @scheduled(2027-01-02T16:00)
- [ ] Turn the compost @due(2027-01-04)`,
};

// Say only what the released app does. Check each line against the app before changing it.
export const forCoders: readonly { title: string; text: string }[] = [
  { title: "Plain .md files", text: "No database and no export step. Keep the folder in Git, search it with grep, or open it in your own editor." },
  { title: "AI tools over MCP", text: "Claude Code and other MCP tools can read and change notes, once you approve each one in Settings. Until then they can’t see anything." },
  { title: "Keyboard", text: "`Ctrl+P` opens a note by name and forgives typos. `Ctrl+Shift+F` looks inside them. `[[` links one note to another." },
  { title: "Changes from outside", text: "If Git or another editor changes a note while you have unsaved edits, takenotes stops and asks which one to keep." },
  { title: "Folders inside WSL", text: "On Windows it opens notes that live in Linux, in WSL 2. It’s made for Ubuntu 22.04 and 24.04. Other systems you have there are listed too, but they haven’t been tested." },
  { title: "Open source", text: "The code is on GitHub under the MIT license." },
];

export const questions: readonly { question: string; answer: string }[] = [
  { question: "Is it free?", answer: "Yes. There is no account and nothing to pay." },
  { question: "Can I use it on my phone?", answer: "Not yet. It runs on Windows, Mac and Linux computers." },
  { question: "Does it sync between computers?", answer: "No. Your notes stay on one computer, unless you sync the folder yourself." },
  { question: "Why does my computer warn me?", answer: "The installers aren’t signed yet, so Windows and Mac can’t tell who made them. The steps under Download show how to go on." },
  { question: "Do I need a backup?", answer: "Yes. Older versions of a note are kept for 7 days, but on the same disk. This is also an early version, so keep a copy somewhere else." },
  { question: "What if I stop using it?", answer: "Remove the app and the folder stays as it is. Any text editor can open the notes." },
];

export type SystemId = "windows" | "mac" | "linux";
type Download = { label: string; href: string; file: string };
const download = (label: string, id: string): Download => ({ label, href: `/download/${id}`, file: released(id) });

export const systems: readonly { id: SystemId; name: string; needs: string; main: Download; other: Download; steps: readonly string[] }[] = [
  {
    id: "windows", name: "Windows", needs: "Windows 11. Opens Linux folders in WSL too.",
    main: download("Download for Windows", "windows"), other: download("Zip, without installing", "windows-zip"),
    steps: ["Open the file you downloaded.", "Windows will warn you. Choose “More info”, then “Run anyway”.", "Pick a folder for your notes and start typing."],
  },
  {
    id: "mac", name: "Mac", needs: "With an Apple chip, M1 or newer.",
    main: download("Download for Mac", "mac"), other: download("Older Mac with Intel", "mac-intel"),
    steps: ["Open the file and drag takenotes to Applications.", "Your Mac will block it the first time. Allow it in System Settings, under Privacy & Security.", "Pick a folder for your notes and start typing."],
  },
  {
    id: "linux", name: "Linux", needs: "Ubuntu or Debian.",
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
