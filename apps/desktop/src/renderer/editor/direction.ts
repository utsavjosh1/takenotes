import { RangeSetBuilder, type Extension } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from "@codemirror/view";

const RTL = "\\p{Script=Hebrew}\\p{Script=Arabic}\\p{Script=Syriac}\\p{Script=Thaana}\\p{Script=Nko}\\p{Script=Adlam}";
const RIGHT_TO_LEFT = new RegExp(`^[^\\p{L}]*[${RTL}]`, "u");

/** True when the first letter on the line belongs to a right-to-left script,
 * the same rule browsers use for `dir="auto"`. */
export function startsRightToLeft(line: string): boolean {
  return RIGHT_TO_LEFT.test(line);
}

const rtlLine = Decoration.line({ attributes: { dir: "rtl" } });

/** Each line reads in its own direction, so one note can mix Hebrew and English. */
export function lineDirection(): Extension {
  const build = (view: EditorView): DecorationSet => {
    const builder = new RangeSetBuilder<Decoration>();
    let done = -1;
    for (const { from, to } of view.visibleRanges) {
      for (let pos = from; pos <= to;) {
        const line = view.state.doc.lineAt(pos);
        if (line.from > done && startsRightToLeft(line.text)) builder.add(line.from, line.from, rtlLine);
        done = Math.max(done, line.from);
        pos = line.to + 1;
      }
    }
    return builder.finish();
  };
  return [
    EditorView.perLineTextDirection.of(true),
    ViewPlugin.fromClass(
      class {
        decorations: DecorationSet;
        constructor(view: EditorView) { this.decorations = build(view); }
        update(u: ViewUpdate): void {
          if (u.docChanged || u.viewportChanged) this.decorations = build(u.view);
        }
      },
      { decorations: (v) => v.decorations },
    ),
  ];
}
