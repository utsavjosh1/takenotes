import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ConfirmDialog } from "./dialogs";

export type Question = {
  title: string;
  /** Exactly what will happen, in plain words. */
  body: ReactNode;
  /** What the deciding button says, never "OK". */
  confirm: string;
  /** Can't be undone: red button, and focus starts on Cancel. */
  destructive?: boolean;
};
/** True when the person went ahead. Closing it in any way is a no. */
export type Ask = (question: Question) => Promise<boolean>;

const AskContext = createContext<Ask | null>(null);

export function useAsk(): Ask {
  const ask = useContext(AskContext);
  if (!ask) throw new Error("useAsk needs an AskProvider above it.");
  return ask;
}

/** Yes-or-no questions from code that has no screen of its own. */
export function AskProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<{ id: number; question: Question } | null>(null);
  const waiting = useRef<((yes: boolean) => void) | null>(null);
  const id = useRef(0);
  const answer = useCallback((yes: boolean) => {
    const done = waiting.current;
    waiting.current = null;
    setOpen(null);
    done?.(yes);
  }, []);
  const ask = useCallback<Ask>((question) => new Promise((resolve) => {
    // One question at a time: a newer one means the older was left unanswered.
    waiting.current?.(false);
    waiting.current = resolve;
    setOpen({ id: ++id.current, question });
  }), []);
  useEffect(() => () => waiting.current?.(false), []);
  return <AskContext.Provider value={ask}>
    {children}
    {open && <ConfirmDialog key={open.id} title={open.question.title} confirmLabel={open.question.confirm} destructive={open.question.destructive ?? false}
      onConfirm={() => answer(true)} onCancel={() => answer(false)}>{open.question.body}</ConfirmDialog>}
  </AskContext.Provider>;
}
