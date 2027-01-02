import { useLayoutEffect, useRef } from "react";
import { dayName, isoDate, SAMPLE_TEXT, type Line } from "../line";

type Props = { line: Line; typed: string; days: readonly Date[]; onType: (text: string) => void; onDay: (date: Date) => void; onDone: (done: boolean) => void };

/** Type a line, pick a day, and it moves there. */
export function Week({ line, typed, days, onType, onDay, onDone }: Props) {
  const slab = useRef<HTMLLabelElement>(null);
  const last = useRef<number | null>(null);
  const chosen = isoDate(line.date);

  // The line is drawn in its new row at once; it then slides over from the old one.
  useLayoutEffect(() => {
    const element = slab.current;
    if (!element) return;
    const top = element.getBoundingClientRect().top + window.scrollY;
    const from = last.current;
    last.current = top;
    if (from === null || from === top || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    element.animate([{ transform: `translateY(${from - top}px) rotate(-2deg)` }, { transform: "none" }], { duration: 380, easing: "cubic-bezier(.2, .9, .25, 1)" });
  }, [chosen]);

  return <div className="week">
    <label className="week-field"><span>Type something you need to do</span>
      <input type="text" value={typed} maxLength={48} placeholder={SAMPLE_TEXT} autoComplete="off" enterKeyHint="done" onChange={(event) => onType(event.target.value)} /></label>
    <p id="week-help">Then pick a day for it.</p>
    <ol aria-describedby="week-help">{days.map((date, i) => {
      const here = isoDate(date) === chosen;
      return <li key={isoDate(date)} className={here ? "is-here" : undefined}>
        <button type="button" aria-pressed={here} onClick={() => onDay(date)}>{dayName(date)}{i === 0 && <small> today</small>}</button>
        {here && <label ref={slab} className="slab"><input type="checkbox" checked={line.done} onChange={(event) => onDone(event.target.checked)} /><span>{line.text}</span></label>}
      </li>;
    })}</ol>
  </div>;
}
