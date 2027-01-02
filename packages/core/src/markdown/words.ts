/** Scripts written without spaces between words. */
const UNSPACED = /[\p{scx=Han}\p{scx=Hiragana}\p{scx=Katakana}\p{scx=Thai}\p{scx=Lao}\p{scx=Khmer}\p{scx=Myanmar}]+/gu;
const DETAILS = /^\uFEFF?---[ \t]*\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/;
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

let segmenter: Intl.Segmenter | null = null;

function countUnspaced(run: string): number {
  if (typeof Intl.Segmenter !== "function") return [...run].length;
  segmenter ??= new Intl.Segmenter(undefined, { granularity: "word" });
  let n = 0;
  for (const part of segmenter.segment(run)) if (part.isWordLike) n++;
  return n;
}

/** Words a person wrote. The details block at the top and lone marks such as
 * "-", "##" or "[ ]" are not words. Japanese, Chinese, Thai and other scripts
 * without spaces are split the way their readers would. */
export function countWords(text: string): number {
  let n = 0;
  const spaced = text.replace(DETAILS, "").replace(UNSPACED, (run) => {
    n += countUnspaced(run);
    return " ";
  });
  for (const token of spaced.split(/\s+/)) if (LETTER_OR_DIGIT.test(token)) n++;
  return n;
}
