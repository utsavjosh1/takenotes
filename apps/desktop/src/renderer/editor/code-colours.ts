import { indentService, LanguageDescription, syntaxTree } from "@codemirror/language";
import type { SyntaxNode } from "@lezer/common";
import { languages } from "@codemirror/language-data";
import { tags } from "@lezer/highlight";

/**
 * Colours for the words of a code block, by the language named on its fence.
 * Each language is a file of its own, read the first time a note needs it.
 */

/** Names people write that the list of languages doesn't know. */
const OTHER_NAMES = new Map(Object.entries({
  console: "shell", "shell-session": "shell", shellscript: "shell", fish: "shell",
  golang: "go", docker: "dockerfile", jsonc: "json", json5: "json", csharp: "c#", fsharp: "f#",
  postgres: "postgresql", svg: "xml", plist: "xml",
  vb: "vb.net", patch: "diff", ini: "properties files", env: "properties files", conf: "properties files",
}));
/** A note inside a note stays words: its tables and links must not work like
 * the ones of the page. */
const LEFT_OUT = new Set(["Markdown"]);
/** Plain words, though some languages use them as a file ending. */
const PLAIN = new Set(["text", "txt", "plain", "plaintext", "output", "log"]);

/** The language of a fence such as `js`, `py {1,3}`, `{.ruby}` or `ts:main.ts`. */
export function codeLanguage(info: string): LanguageDescription | null {
  const name = /^\{?\.?([^\s{},:]+)/.exec(info.trim())?.[1]?.toLowerCase();
  if (!name || PLAIN.has(name)) return null;
  const found =
    LanguageDescription.matchLanguageName(languages, OTHER_NAMES.get(name) ?? name, false) ??
    LanguageDescription.matchFilename(languages, `x.${name}`);
  return found && !LEFT_OUT.has(found.name) ? found : null;
}

/** Few colours, so that code stays calm: what steers, what is text, what is a
 * value, and what is only said. Everything else has the colour of words. */
export const codeStyles = [
  { tag: [tags.keyword, tags.modifier, tags.operatorKeyword, tags.tagName, tags.self], class: "tok-key" },
  { tag: [tags.string, tags.special(tags.string), tags.character, tags.attributeValue, tags.inserted], class: "tok-str" },
  { tag: [tags.number, tags.bool, tags.null, tags.atom, tags.regexp, tags.escape, tags.color, tags.unit], class: "tok-val" },
  { tag: [tags.comment, tags.docComment], class: "tok-note" },
  { tag: tags.deleted, class: "tok-del" },
];

/** A new line in code starts where the one above starts. The languages would
 * indent by their own step, which is rarely the one the code is written in. */
export const keepCodeIndent = indentService.of((context, pos) => {
  for (let node: SyntaxNode | null = syntaxTree(context.state).resolveInner(pos, -1); node; node = node.parent) if (node.name === "FencedCode") return null;
  return undefined;
});
