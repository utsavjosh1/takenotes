import { describe, expect, it } from "vitest";
import { EditorState } from "@codemirror/state";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { ensureSyntaxTree, getIndentation, HighlightStyle } from "@codemirror/language";
import { highlightTree } from "@lezer/highlight";
import { codeLanguage, codeStyles, keepCodeIndent } from "../../apps/desktop/src/renderer/editor/code-colours";
import { collectWysiwygRanges } from "../../apps/desktop/src/renderer/editor/wysiwyg";
import { colors, contrastRatio } from "../../packages/ui/src/theme";

const stateOf = (doc: string, withColours = true): EditorState =>
  EditorState.create({ doc, extensions: [keepCodeIndent, markdown({ base: markdownLanguage, ...(withColours ? { codeLanguages: codeLanguage } : {}) })] });

describe("colours of code", () => {
  it.each([
    ["js", "JavaScript"], ["JavaScript", "JavaScript"], ["ts", "TypeScript"], ["tsx", "TSX"], ["py", "Python"], ["python", "Python"],
    ["bash", "Shell"], ["sh", "Shell"], ["console", "Shell"], ["yml", "YAML"], ["golang", "Go"], ["rs", "Rust"], ["csharp", "C#"], ["cs", "C#"],
    ["docker", "Dockerfile"], ["jsonc", "JSON"], ["ps1", "PowerShell"], ["diff", "diff"], ["ini", "Properties files"], ["kt", "Kotlin"], ["c++", "C++"],
    ["{.ruby}", "Ruby"], ["ts:main.ts", "TypeScript"], ["js{1,3}", "JavaScript"],
  ])("knows %s", (info, name) => {
    expect(codeLanguage(info)?.name).toBe(name);
  });
  it("leaves other words, diagrams and notes inside notes alone", () => {
    for (const info of ["", "text", "mermaid", "nonsense", "md", "markdown", "constructor", "__proto__"]) expect(codeLanguage(info)).toBeNull();
  });

  it("colours words without changing what the page hides or lays out", async () => {
    await codeLanguage("js")!.load();
    const doc = "- a\n\n  ```js\n  const a = \"b\\n\"; // # c | `d`\n  if (a) {\n    f(1);\n  }\n  ```\n\n> ```js\n> let x = 2;\n> ```\n";
    const state = stateOf(doc);
    const found: string[] = [];
    highlightTree(ensureSyntaxTree(state, doc.length, 1000)!, HighlightStyle.define(codeStyles), (from, to, cls) => found.push(`${cls}:${doc.slice(from, to)}`));
    expect(found).toEqual(expect.arrayContaining(["tok-key:const", "tok-key:if", "tok-val:1", "tok-note:// # c | `d`", "tok-key:let"]));
    expect(collectWysiwygRanges(state, 0, doc.length)).toEqual(collectWysiwygRanges(stateOf(doc, false), 0, doc.length));
    // No language moves a line: a new one starts where the one above starts.
    expect(getIndentation(state, doc.indexOf("f(1)"))).toBeNull();
  });

  it.each(["light", "dark"] as const)("can be read on the code box, %s", (theme) => {
    const c = colors[theme];
    for (const name of ["accent", "success-text", "warning-text", "text-muted", "danger-text"] as const) expect(contrastRatio(c[name], c["code-surface"])).toBeGreaterThanOrEqual(4.5);
  });
});
