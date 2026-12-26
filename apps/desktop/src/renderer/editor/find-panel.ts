import {
  closeSearchPanel, findNext, findPrevious, getSearchQuery, replaceAll, replaceNext, SearchQuery, setSearchQuery,
} from "@codemirror/search";
import { iconMarkup } from "@takenotes/ui/dom";
import type { EditorState, Text } from "@codemirror/state";
import type { EditorView, Panel, ViewUpdate } from "@codemirror/view";

type HiddenRanges = (state: EditorState) => ReadonlyArray<{ from: number; to: number }>;

/** Find bar under the tabs: find field with "1 of 4", previous/next, replace field, Replace, Replace all, close. */
export function createFindPanel(view: EditorView, hidden: HiddenRanges = () => []): Panel {
  const dom = document.createElement("div");
  dom.className = "find-bar";
  dom.setAttribute("role", "search");
  dom.innerHTML = `
    <input class="find-in" name="search" main-field="true" placeholder="Find" aria-label="Find in this note" dir="auto" spellcheck="false">
    <span class="find-count" role="status"></span>
    <button type="button" class="find-btn" data-a="prev" aria-label="Previous match" title="Previous match (Shift+Enter)">${iconMarkup("arrowUp")}</button>
    <button type="button" class="find-btn" data-a="next" aria-label="Next match" title="Next match (Enter)">${iconMarkup("chevD")}</button>
    <input class="find-in" name="replace" placeholder="Replace with" aria-label="Replace with" dir="auto" spellcheck="false">
    <button type="button" class="find-btn wide" data-a="rep">Replace</button>
    <button type="button" class="find-btn wide" data-a="all">Replace all</button>
    <button type="button" class="find-btn find-close" data-a="close" aria-label="Close find" title="Close find (Esc)">${iconMarkup("x")}</button>`;
  const find = dom.querySelector<HTMLInputElement>('input[name="search"]')!;
  const repl = dom.querySelector<HTMLInputElement>('input[name="replace"]')!;
  const count = dom.querySelector<HTMLElement>(".find-count")!;

  // Words the page does not show (the details block, a heading that repeats the
  // title) are not found, so Replace all never changes something out of sight.
  let seen: { doc: Text; ranges: ReturnType<HiddenRanges> } | null = null;
  const onPage = (_match: string, state: EditorState, from: number, to: number): boolean => {
    if (seen?.doc !== state.doc) seen = { doc: state.doc, ranges: hidden(state) };
    return !seen.ranges.some((r) => from < r.to && to > r.from);
  };
  const commit = (): void => {
    const q = new SearchQuery({ search: find.value, replace: repl.value, test: onPage });
    if (!q.eq(getSearchQuery(view.state))) view.dispatch({ effects: setSearchQuery.of(q) });
  };
  // aria-disabled, not disabled: a button that loses its last match while it
  // has the keyboard must keep it.
  const needsMatch = [...dom.querySelectorAll<HTMLElement>('[data-a]:not([data-a="close"])')];
  const say = (text: string, total: number): void => {
    if (count.textContent !== text) count.textContent = text;
    for (const b of needsMatch) b.setAttribute("aria-disabled", String(total === 0));
  };
  const tally = (): void => {
    const q = getSearchQuery(view.state);
    if (!q.search || !q.valid) { say("", 0); return; }
    const sel = view.state.selection.main;
    let total = 0, current = 0;
    const cursor = q.getCursor(view.state);
    for (let r = cursor.next(); !r.done; r = cursor.next()) {
      total++;
      if (r.value.from === sel.from && r.value.to === sel.to) current = total;
    }
    say(total === 0 ? "No matches" : current ? `${current} of ${total}` : total === 1 ? "1 match" : `${total} matches`, total);
  };
  find.addEventListener("input", () => { commit(); tally(); });
  repl.addEventListener("input", commit);
  dom.addEventListener("click", (e) => {
    const a = (e.target as HTMLElement).closest<HTMLElement>("[data-a]")?.dataset.a;
    if (!a) return;
    commit();
    if (a === "next") findNext(view);
    else if (a === "prev") findPrevious(view);
    else if (a === "rep") replaceNext(view);
    else if (a === "all") replaceAll(view);
    else { closeSearchPanel(view); view.focus(); }
    tally();
  });
  dom.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeSearchPanel(view); view.focus(); }
    else if (e.key === "Enter" && e.target === find) { e.preventDefault(); commit(); (e.shiftKey ? findPrevious : findNext)(view); tally(); }
    else if (e.key === "Enter" && e.target === repl) { e.preventDefault(); commit(); replaceNext(view); tally(); }
  });
  return {
    dom,
    top: true,
    mount: () => {
      find.focus();
      find.select();
      // The editor is still drawing here, so the first search waits for it.
      queueMicrotask(() => { if (dom.isConnected) { commit(); tally(); } });
    },
    update(u: ViewUpdate) {
      const q = getSearchQuery(u.state).search;
      if (find.value !== q) {
        find.value = q;
        // Words picked in the note arrive after the bar has the keyboard:
        // the next key replaces them.
        if (document.activeElement === find) find.select();
      }
      tally();
    },
  };
}
