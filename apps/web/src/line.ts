/** The one line a visitor types on the page. It stays in the browser. */
export type Line = { text: string; date: Date; done: boolean };

export const SAMPLE_TEXT = "Order tomato seeds";

export const isoDate = (date: Date): string =>
  [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");

export const dayName = (date: Date): string => date.toLocaleDateString("en", { weekday: "long" });

/** Today and the six days after it. */
export function nextDays(today: Date): Date[] {
  return Array.from({ length: 7 }, (_, i) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + i));
}

export const notePath = "Notes/To do.md";

/** The file takenotes would write for that line, in the app's own format. */
export function noteFile({ text, date, done }: Line): string {
  const due = isoDate(date);
  return [
    "# To do", "",
    `- [${done ? "x" : " "}] ${text} @due(${due})`,
    `- [ ] Return the library books @due(${due})`,
    "- [ ] Mend the cold frame", "",
    "The seed list is in [[Planting plan]].",
  ].join("\n");
}

/** What grep prints for the open tasks in that file. */
export function openTasks(file: string): string {
  return file.split("\n").flatMap((row, i) => row.includes("[ ]") ? [`${notePath}:${i + 1}:${row}`] : []).join("\n");
}
