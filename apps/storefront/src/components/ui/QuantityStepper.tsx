import { Minus, Plus } from 'lucide-react';

type Props = {
  value: number;
  min: number;
  step: number;
  max?: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  label: string;
};

/** Quantity control that moves in pack-size steps and never goes below the MOQ. */
export function QuantityStepper({ value, min, step, max, onChange, disabled, label }: Props) {
  const clamp = (n: number) => Math.max(min, max !== undefined ? Math.min(n, max) : n);
  return (
    <div className="inline-flex h-11 items-center rounded-full bg-surface-2" role="group" aria-label={label}>
      <button
        type="button"
        className="flex size-11 items-center justify-center rounded-full disabled:opacity-40"
        onClick={() => onChange(clamp(value - step))}
        disabled={disabled || value - step < min}
        aria-label="Decrease quantity"
      >
        <Minus className="size-4" />
      </button>
      <input
        inputMode="numeric"
        className="w-16 bg-transparent text-center font-semibold tabular-nums outline-none"
        value={value}
        aria-label={label}
        disabled={disabled}
        onChange={(e) => {
          const n = Number(e.target.value.replace(/\D/g, ''));
          if (Number.isFinite(n) && n > 0) onChange(n);
        }}
        onBlur={(e) => {
          // Snap a typed quantity to a valid pack multiple at or above MOQ.
          const n = Number(e.target.value) || min;
          onChange(clamp(Math.max(min, Math.ceil(n / step) * step)));
        }}
      />
      <button
        type="button"
        className="flex size-11 items-center justify-center rounded-full disabled:opacity-40"
        onClick={() => onChange(clamp(value + step))}
        disabled={disabled || (max !== undefined && value + step > max)}
        aria-label="Increase quantity"
      >
        <Plus className="size-4" />
      </button>
    </div>
  );
}
