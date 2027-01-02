/** Words for dates and task text, as a person reads them. Pure: the caller
 * passes today's date and, in tests, the language. */

const LINK = /!?\[\[([^\]|#^]*)([#^][^\]|]*)?(?:\|([^\]]*))?\]\]/g;

/** One line of a note without its marks: links by name, no stars or ticks. */
export function plainInline(text: string): string {
  return text
    .replace(LINK, (_m, target: string, part: string | undefined, label: string | undefined) =>
      label?.trim() || nameOf(target) || (part ?? "").replace(/^[#^]+/, ""))
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|~~|==|`)(.+?)\1/g, "$2")
    .replace(/(^|[^\w*])\*(\S(?:[^*]*\S)?)\*(?![\w*])/g, "$1$2")
    .trim();
}

/** File name without folder or ending. */
function nameOf(path: string): string {
  const base = path.trim().replace(/\\/g, "/").split("/").pop() ?? "";
  return base.replace(/\.(md|markdown)$/i, "");
}

function parse(date: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12) : null;
}

/** `09:30` out of `2026-12-26T09:30`; empty when there is no time. */
export function timeOf(value: string | undefined): string {
  return /^\d{4}-\d{2}-\d{2}[T ](\d{2}:\d{2})/.exec(value ?? "")?.[1] ?? "";
}

/** Today, Tomorrow, Yesterday, else `24 Dec`, with the year when it is another one. */
export function dayLabel(date: string, today: string, locale?: string): string {
  const d = parse(date);
  const t = parse(today);
  if (!d || !t) return date;
  const days = Math.round((d.getTime() - t.getTime()) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "Yesterday";
  return d.toLocaleDateString(locale, {
    day: "numeric", month: "short", ...(d.getFullYear() === t.getFullYear() ? {} : { year: "numeric" }),
  });
}

/** The same inside a sentence: `due today`, `planned 24 Dec`. */
export function dayInText(date: string, today: string, locale?: string): string {
  const label = dayLabel(date, today, locale);
  return /^(Today|Tomorrow|Yesterday)$/.test(label) ? label.toLowerCase() : label;
}

/** `Saturday, 26 December`. */
export function longDay(date: string, locale?: string): string {
  return parse(date)?.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" }) ?? date;
}

/** Heading over a calendar: one day, a week (`21 – 27 December 2026`) or a month. */
export function rangeLabel(mode: "day" | "week" | "month", start: string, end: string, locale?: string): string {
  const a = parse(start);
  const b = parse(end);
  if (!a || !b) return start;
  if (mode === "day") return longDay(start, locale);
  if (mode === "month") return a.toLocaleDateString(locale, { month: "long", year: "numeric" });
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric" }).formatRange(a, b);
}
