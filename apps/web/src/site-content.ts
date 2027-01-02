import { version } from "../../../package.json";

export const site = {
  version,
  repository: "https://github.com/utsavjosh1/takenotes",
  releases: "https://github.com/utsavjosh1/takenotes/releases",
  issues: "https://github.com/utsavjosh1/takenotes/issues",
};

export const navigation = [
  { label: "The little details", href: "#features" },
  { label: "How it works", href: "#workflow" },
  { label: "What's next", href: "#roadmap" },
  { label: "FAQs", href: "#faq" },
  { label: "Journal", href: "#/blog" },
];

export const questions = [
  { question: "What makes takenotes different?", answer: "Your notebook is a folder, not a proprietary database. takenotes puts a focused writing interface around ordinary Markdown files, with Windows and WSL workflows in mind. You can still open, back up, or edit your notes with other tools." },
  { question: "Where do my notes live?", answer: "In the workspace folder you choose on your computer, or in a Linux folder reached through WSL. The desktop notebook is local-first. The pictures of the app on this page show made-up notes." },
  { question: "Is it ready for everyday use?", answer: "Not yet. takenotes is in foundation / pre-release development. Early builds are unsigned, and the Windows-to-WSL runtime still needs real Windows 11 + WSL2 validation. Back up your notes and use a test workspace when exploring early builds." },
  { question: "Which platforms are supported?", answer: "The target is Windows 11 x64 with WSL2 and Ubuntu 22.04 or 24.04 x64. macOS, native Linux desktop, ARM, WSL1, and other distributions are not currently claimed as supported. A browser host is part of the longer-term direction." },
  { question: "Does it include tasks, calendars, or cloud sync?", answer: "Tasks and calendars, yes. Today, Tasks, Calendar, daily notes, and Collections are in the app, and they read from and write to your note files. There is no managed cloud-sync service. You control your files and your backup strategy." },
  { question: "Can I contribute?", answer: "Absolutely. The project is open source under the MIT license. Explore the code, report a reproducible issue, or help validate early builds on Windows 11 and WSL2. The repository's contribution guide is the best place to start." },
];

type ThemedPicture = Record<"light" | "dark", { wide: string; small: string }>;
export type AppView = { id: "write" | "today" | "calendar"; label: string; caption: string; alt: string; pictures: ThemedPicture };

// Screenshots of the desktop app showing made-up notes. How to retake them: ASSETS.md.
export const appViews: readonly AppView[] = [
  {
    id: "write", label: "Write",
    caption: "A quiet page, saved as a file you own.",
    alt: "A note called Kitchen garden open in takenotes, with headings, a short task list with dates, and a link to another note.",
    pictures: {
      light: { wide: new URL("./assets/write-light.webp", import.meta.url).href, small: new URL("./assets/write-light-small.webp", import.meta.url).href },
      dark: { wide: new URL("./assets/write-dark.webp", import.meta.url).href, small: new URL("./assets/write-dark-small.webp", import.meta.url).href },
    },
  },
  {
    id: "today", label: "Today",
    caption: "Your day, gathered from the notes you already have.",
    alt: "The Today page in takenotes, listing four planned events and tasks in time order, then two tasks due today.",
    pictures: {
      light: { wide: new URL("./assets/today-light.webp", import.meta.url).href, small: new URL("./assets/today-light-small.webp", import.meta.url).href },
      dark: { wide: new URL("./assets/today-dark.webp", import.meta.url).href, small: new URL("./assets/today-dark-small.webp", import.meta.url).href },
    },
  },
  {
    id: "calendar", label: "Calendar",
    caption: "Events and planned tasks, side by side.",
    alt: "The Calendar page in takenotes, with events such as Garden club and planned tasks placed on their hours.",
    pictures: {
      light: { wide: new URL("./assets/calendar-light.webp", import.meta.url).href, small: new URL("./assets/calendar-light-small.webp", import.meta.url).href },
      dark: { wide: new URL("./assets/calendar-dark.webp", import.meta.url).href, small: new URL("./assets/calendar-dark-small.webp", import.meta.url).href },
    },
  },
];
