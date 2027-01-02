import calendarDark from "./assets/calendar-dark.webp";
import calendarDarkMid from "./assets/calendar-dark-mid.webp";
import calendarDarkPhone from "./assets/calendar-dark-phone.webp";
import calendarDarkSmall from "./assets/calendar-dark-small.webp";
import calendarLight from "./assets/calendar-light.webp";
import calendarLightMid from "./assets/calendar-light-mid.webp";
import calendarLightPhone from "./assets/calendar-light-phone.webp";
import calendarLightSmall from "./assets/calendar-light-small.webp";
import dayDark from "./assets/day-dark.webp";
import dayLight from "./assets/day-light.webp";
import linksDark from "./assets/links-dark.webp";
import linksLight from "./assets/links-light.webp";
import noteTasksDark from "./assets/note-tasks-dark.webp";
import noteTasksLight from "./assets/note-tasks-light.webp";
import searchDark from "./assets/search-dark.webp";
import searchLight from "./assets/search-light.webp";
import todayDark from "./assets/today-dark.webp";
import todayDarkMid from "./assets/today-dark-mid.webp";
import todayDarkPhone from "./assets/today-dark-phone.webp";
import todayDarkSmall from "./assets/today-dark-small.webp";
import todayLight from "./assets/today-light.webp";
import todayLightMid from "./assets/today-light-mid.webp";
import todayLightPhone from "./assets/today-light-phone.webp";
import todayLightSmall from "./assets/today-light-small.webp";
import todayListDark from "./assets/today-list-dark.webp";
import todayListLight from "./assets/today-list-light.webp";
import todayListDarkSmall from "./assets/today-list-small-dark.webp";
import todayListLightSmall from "./assets/today-list-small-light.webp";
import weekDark from "./assets/week-dark.webp";
import weekLight from "./assets/week-light.webp";
import writeDark from "./assets/write-dark.webp";
import writeDarkMid from "./assets/write-dark-mid.webp";
import writeDarkPhone from "./assets/write-dark-phone.webp";
import writeDarkSmall from "./assets/write-dark-small.webp";
import writeLight from "./assets/write-light.webp";
import writeLightMid from "./assets/write-light-mid.webp";
import writeLightPhone from "./assets/write-light-phone.webp";
import writeLightSmall from "./assets/write-light-small.webp";

type Themed = Record<"light" | "dark", string>;
export type Picture = { alt: string; width: number; height: number; wide: Themed; /** Half the size, for ordinary screens. */ mid?: Themed; /** A narrower app window, for phones. */ small?: Themed & { width: number; height: number }; /** The same at 800 pixels wide. */ phone?: Themed };
export type AppView = { id: "write" | "today" | "calendar"; label: string; picture: Picture };

const size = { width: 2240, height: 1400 };
const smallSize = { width: 1200, height: 1500 };

// Screenshots of the desktop app showing made-up notes. How to retake them: ASSETS.md.
export const appViews: readonly AppView[] = [
  { id: "write", label: "Write", picture: { ...size, alt: "A note called Kitchen garden open in takenotes, with headings, a short task list with dates, and a link to another note.",
    wide: { light: writeLight, dark: writeDark }, mid: { light: writeLightMid, dark: writeDarkMid }, small: { ...smallSize, light: writeLightSmall, dark: writeDarkSmall }, phone: { light: writeLightPhone, dark: writeDarkPhone } } },
  { id: "today", label: "Today", picture: { ...size, alt: "The Today page in takenotes, listing four planned events and tasks in time order, then two tasks due today.",
    wide: { light: todayLight, dark: todayDark }, mid: { light: todayLightMid, dark: todayDarkMid }, small: { ...smallSize, light: todayLightSmall, dark: todayDarkSmall }, phone: { light: todayLightPhone, dark: todayDarkPhone } } },
  { id: "calendar", label: "Calendar", picture: { ...size, alt: "The Calendar page in takenotes, with events such as Garden club and planned tasks placed on their hours.",
    wide: { light: calendarLight, dark: calendarDark }, mid: { light: calendarLightMid, dark: calendarDarkMid }, small: { ...smallSize, light: calendarLightSmall, dark: calendarDarkSmall }, phone: { light: calendarLightPhone, dark: calendarDarkPhone } } },
];

export const details = {
  noteTasks: { alt: "Four tasks in a note under the heading This month. Order tomato and basil seeds is due on January 2.", width: 800, height: 348, wide: { light: noteTasksLight, dark: noteTasksDark } },
  today: { alt: "The Today page on January 2. Order tomato and basil seeds is listed under Due today, beside the name of its note, Kitchen garden.", width: 1640, height: 720, wide: { light: todayListLight, dark: todayListDark }, small: { width: 1072, height: 864, light: todayListLightSmall, dark: todayListDarkSmall } },
  week: { alt: "The calendar, with events such as Garden club in green and two planned tasks in violet on Saturday, January 2.", width: 1880, height: 1352, wide: { light: weekLight, dark: weekDark }, small: { width: 1054, height: 1220, light: dayLight, dark: dayDark } },
  search: { alt: "A search for tomato, with four matches in three notes and the word marked in each line.", width: 486, height: 592, wide: { light: searchLight, dark: searchDark } },
  links: { alt: "The panel beside the Kitchen garden note, listing three notes that link to it and two that it links to.", width: 596, height: 428, wide: { light: linksLight, dark: linksDark } },
} satisfies Record<string, Picture>;
