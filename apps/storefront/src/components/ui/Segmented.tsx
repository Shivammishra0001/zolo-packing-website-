import { cn } from '@/lib/format';

/** A small set of mutually exclusive options shown as one pill (radio buttons underneath). */
export function Segmented<T extends string>({
  name,
  label,
  value,
  options,
  onChange,
}: {
  name: string;
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 block text-sm font-medium text-ink">{label}</legend>
      <div className="grid auto-cols-fr grid-flow-col gap-1 rounded-full bg-surface-2 p-1">
        {options.map((o) => (
          <label
            key={o.value}
            className={cn(
              'flex h-10 cursor-pointer items-center justify-center rounded-full px-3 text-sm font-medium has-focus-visible:outline-2 has-focus-visible:outline-ink',
              value === o.value ? 'bg-accent text-on-accent' : 'text-ink',
            )}
          >
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="sr-only" />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
