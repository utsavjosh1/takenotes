import type { Question } from "@takenotes/ui/dom";

/** Today's note is never created without asking. */
export const CREATE_TODAY: Question = {
  title: "Create today’s note?",
  body: "There is no note for today yet. It goes in the Daily folder.",
  confirm: "Create note",
};
