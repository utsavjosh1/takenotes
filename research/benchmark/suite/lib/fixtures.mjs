/** Made-up notes. Same seed, same bytes, on every machine. */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { rng } from "./util.mjs";

const WORDS = "amber basket carry delta engine forest garden harbor island journal kettle ladder market number orchard paper quiet river silver table under valley window yellow zone answer branch copper detail early follow gentle hollow inside jacket kindly lively mellow narrow office people quarter reason signal travel useful vessel winter".split(" ");

function sentence(r, n = 12) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(WORDS[Math.floor(r() * WORDS.length)]);
  const s = out.join(" ");
  return `${s[0].toUpperCase()}${s.slice(1)}.`;
}

export const noteName = (i) => `note-${String(i).padStart(5, "0")}`;
export const noteRel = (i) => `folder-${String(Math.floor(i / 200)).padStart(3, "0")}/${noteName(i)}.md`;

/** About 2 KB: details block, headings, a list, to-dos, links, a tag. */
export function smallNote(i, count) {
  const r = rng(1000 + i);
  const link = () => `[[${noteName(Math.floor(r() * count))}]]`;
  const lines = [
    "---", `status: ${r() > 0.5 ? "active" : "done"}`, `area: ${WORDS[i % WORDS.length]}`, "---", "",
    `# Heading ${i}`, "", `${sentence(r, 30)} ${link()} ${sentence(r, 20)}`, "",
    "## Plan", "", `- [ ] ${sentence(r, 6)} @due(2027-02-${String(1 + (i % 27)).padStart(2, "0")})`, `- [x] ${sentence(r, 6)}`, `- ${sentence(r, 8)}`, "",
    `${sentence(r, 25)} **${WORDS[i % 20]}** and *${WORDS[i % 30]}*. #tag-${i % 20}`, "",
  ];
  while (lines.join("\n").length < 1900) lines.push(`${sentence(r, 40)} ${sentence(r, 30)}`, "");
  // One word found in exactly every hundredth note, to check search results.
  if (i % 100 === 0) lines.push("The word is zebrafinch here.", "");
  return lines.join("\n");
}

/** `count` notes in all, the last one in `zz-last`. The app indexes 10,000 files at most, so one more would never be read. */
export function writeWorkspace(dir, count) {
  for (let i = 0; i < count - 1; i++) {
    const file = path.join(dir, noteRel(i));
    if (i % 200 === 0) mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, smallNote(i, count));
  }
  // Listed last, so its tag shows up only once every note has been read.
  writeLast(dir);
}

function writeLast(dir) {
  mkdirSync(path.join(dir, "zz-last"), { recursive: true });
  writeFileSync(path.join(dir, "zz-last", "last.md"), "# Last\n\n#sentineltag\n");
}

/** One long note of mixed writing, just under `bytes`. */
export function bigNote(bytes) {
  const r = rng(bytes);
  const parts = ["# Start of the long note\n\nFirst words here.\n\n"];
  let size = parts[0].length, n = 0;
  const tail = "\n## The end\n\nLast words here.\n";
  for (;;) {
    n++;
    const block = [
      `## Section ${n}\n\n${sentence(r, 60)} **${sentence(r, 3)}** ${sentence(r, 40)} *${sentence(r, 3)}* and \`${WORDS[n % 40]}()\`.\n\n`,
      `- ${sentence(r, 9)}\n- [ ] ${sentence(r, 9)}\n  - ${sentence(r, 7)}\n- [x] ${sentence(r, 9)}\n\n`,
      `> ${sentence(r, 25)}\n\nSee [[${noteName(n % 100)}]] and [a page](https://example.com/${n}).\n\n`,
      n % 5 === 0 ? `\`\`\`js\nfunction f${n}(a) {\n  return a + ${n};\n}\n\`\`\`\n\n` : "",
      n % 7 === 0 ? `| A | B |\n|---|---|\n| ${WORDS[n % 40]} | ${n} |\n| ${WORDS[(n + 3) % 40]} | ${n * 2} |\n\n` : "",
    ].join("");
    if (size + block.length + tail.length > bytes) break;
    parts.push(block);
    size += block.length;
  }
  parts.push(tail);
  return parts.join("");
}

export const BIG_SIZES = [["100KB", 100_000], ["1MB", 1_000_000], ["5MB", 5_000_000], ["10MB", 10_000_000]];

export function writeBigNotes(dir) {
  mkdirSync(dir, { recursive: true });
  for (const [name, bytes] of BIG_SIZES) writeFileSync(path.join(dir, `big-${name}.md`), bigNote(bytes));
  for (let i = 0; i < 5; i++) writeFileSync(path.join(dir, `small-${i}.md`), smallNote(i, 5));
  writeLast(dir);
}
