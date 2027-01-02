export type BlogPost = {
  slug: string;
  title: string;
  excerpt: string;
  sections: readonly { heading: string; paragraphs: readonly string[] }[];
};

// Add articles here; the list and the reading pages use the same source.
// Write what the app does and why. Check each claim against the app.
export const blogPosts: readonly BlogPost[] = [
  {
    slug: "your-notes-are-files",
    title: "Why every note is a plain file",
    excerpt: "What takenotes writes to your folder, and what it keeps somewhere else.",
    sections: [
      {
        heading: "What is in the folder",
        paragraphs: [
          "A workspace is a folder you choose, and each note is one .md file in it. Tasks are lines in those files. Events are notes with a start and an end time at the top. Collections and canvases are files as well.",
          "So you can rename a note in Explorer, search the folder with another program, or keep all of it in Git. takenotes notices the change and reads the file again.",
        ],
      },
      {
        heading: "What is somewhere else",
        paragraphs: [
          "Settings, drafts that aren’t saved yet and the older versions of your notes are in the app’s own folder, outside your workspace. Older versions are deleted after 7 days.",
          "The search index is built from your files. Nothing is lost when it is thrown away.",
        ],
      },
      {
        heading: "What files don’t solve",
        paragraphs: [
          "A folder on one disk can still be lost, so you need a backup. Two programs can also change the same file at once. When that happens to a note with unsaved edits, takenotes merges nothing and asks which version to keep.",
          "Some of what takenotes reads is its own way of writing things, such as @due(2027-01-02). Another editor shows that as ordinary text.",
        ],
      },
    ],
  },
  {
    slug: "designing-a-quieter-notebook",
    title: "What moved in 0.2.0",
    excerpt: "The 0.2.0 redesign removed repeated information and put what’s left in one place each.",
    sections: [
      {
        heading: "Each fact is shown once",
        paragraphs: [
          "The word count, the number of notes and the workspace name each used to appear in two or three places. Now the word count is in the status bar, and the workspace name is at the top left.",
          "A “Connected” badge used to show all the time, even for a folder on your own disk. Now there is a badge only when the folder is in Linux.",
        ],
      },
      {
        heading: "The text stays where it is",
        paragraphs: [
          "Messages about a note, such as “changed on disk”, used to open above the text and push it down while you were typing. They are under the note now.",
          "Cards no longer rise into place, and buttons no longer shrink when you press them.",
        ],
      },
      {
        heading: "Small windows work",
        paragraphs: [
          "Under 900 pixels wide, the sidebar used to cover the note and stay there. It now slides over the note and closes when you open one. The panel beside the note slides over it under 1,200 pixels.",
        ],
      },
    ],
  },
  {
    slug: "building-for-windows-and-wsl",
    title: "Using takenotes with a WSL folder",
    excerpt: "How takenotes opens notes that are inside Linux on a Windows computer, and what to watch for.",
    sections: [
      {
        heading: "How it works",
        paragraphs: [
          "The window runs in Windows. A small program runs inside your Linux distribution, as the Linux user you pick, and does the reading and writing there. The two talk over a connection on your own computer, with a key made for that session.",
          "takenotes shows a badge beside the workspace name when the folder is in Linux, so you can tell which side you are on.",
        ],
      },
      {
        heading: "What is different from a Windows folder",
        paragraphs: [
          "Linux has no Recycle Bin here. Deleting a note removes it for good, and the question says so first.",
          "Pictures inside notes don’t show yet. The text and the file are fine.",
        ],
      },
      {
        heading: "What still needs testing",
        paragraphs: [
          "It is built for WSL 2 with Ubuntu 22.04 and 24.04. Most of the testing so far has been automatic, on Linux. Stopping a distribution while a note is open, or switching Linux users, has had too little testing on real Windows 11 computers.",
          "Use a copy of your notes at first. If something goes wrong, a report with your Windows version, the distribution and the steps is the most useful thing you can send.",
        ],
      },
    ],
  },
];

export function findPost(slug: string): BlogPost | undefined {
  return blogPosts.find((post) => post.slug === slug);
}
