export type SegmentProps<T extends string> = {
  /** What the choice is about, for screen readers. */
  label: string;
  options: { id: T; label: string; disabled?: boolean; title?: string }[];
  value: T;
  onChange: (id: T) => void;
};

/** One of a few, all in sight: Day, Week, Month. More than four belong in a Select. */
export function Segment<T extends string>({ label, options, value, onChange }: SegmentProps<T>) {
  return <div className="ui-segment" role="group" aria-label={label}>
    {options.map((o) => <button key={o.id} type="button" aria-pressed={o.id === value} disabled={o.disabled} title={o.title}
      onClick={() => onChange(o.id)}>{o.label}</button>)}
  </div>;
}
