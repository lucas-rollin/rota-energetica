import React, { useId } from 'react';

type Tone = 'primary' | 'secondary' | 'accent' | 'success' | 'warning' | 'error';
type Size = 'xs' | 'sm';

// Full class strings so Tailwind can detect them at build time.
const TONE_CLASS: Record<Tone, string> = {
  primary: '', // default in .sync-range
  secondary: '[--fill-color:var(--color-secondary)]',
  accent: '[--fill-color:var(--color-accent)]',
  success: '[--fill-color:var(--color-success)]',
  warning: '[--fill-color:var(--color-warning)]',
  error: '[--fill-color:var(--color-error)]',
};

const SIZE_CLASS: Record<Size, string> = {
  xs: '', // default in .sync-range
  sm: 'sync-range-sm',
};

const toRatio = (value: number, min: number, max: number, step?: number | 'any') => {
  if (max <= min) return 0;
  const clamped = Math.min(max, Math.max(min, value));
  // Native range inputs snap the thumb to `min + k * step`; match that for --pct.
  const snapped =
    typeof step === 'number' && Number.isFinite(step) && step > 0
      ? Math.min(max, Math.max(min, min + Math.round((clamped - min) / step) * step))
      : clamped;
  return (snapped - min) / (max - min);
};

/* ------------------------------------------------------------------ */
/* RangeInput: the bare slider. Use it when you build your own header. */
/* ------------------------------------------------------------------ */

export interface RangeInputProps extends Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  'type' | 'value' | 'min' | 'max' | 'step' | 'onChange' | 'size'
> {
  value: number;
  min: number;
  max: number;
  step?: number | 'any';
  onChange: (value: number) => void;
  tone?: Tone;
  size?: Size;
}

export const RangeInput: React.FC<RangeInputProps> = ({
  value,
  min,
  max,
  step = 1,
  onChange,
  tone = 'primary',
  size = 'xs',
  className,
  style,
  ...rest
}) => {
  const classes = ['sync-range', SIZE_CLASS[size], TONE_CLASS[tone], className]
    .filter(Boolean)
    .join(' ');

  return (
    <input
      {...rest}
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className={classes}
      style={{ ...style, '--pct': toRatio(value, min, max, step) } as React.CSSProperties}
    />
  );
};

/* ------------------------------------------------------------------ */
/* RangeSlider: label + value on one row, slider below.               */
/* ------------------------------------------------------------------ */

export interface RangeSliderProps extends Omit<RangeInputProps, 'style'> {
  label: React.ReactNode;
  valueLabel?: React.ReactNode;
  valueClassName?: string;
  /** Classes for the outer wrapper (the input's own classes go in `inputClassName`). */
  className?: string;
  style?: React.CSSProperties;
  inputClassName?: string;
  inputStyle?: React.CSSProperties;
}

export const RangeSlider: React.FC<RangeSliderProps> = ({
  label,
  valueLabel,
  valueClassName = 'text-primary',
  className,
  style,
  inputClassName,
  inputStyle,
  id,
  ...inputProps
}) => {
  const autoId = useId();
  const inputId = id ?? autoId;

  return (
    <div className={className} style={style}>
      <div className="mb-1 flex justify-between text-xs">
        <label htmlFor={inputId} className="text-base-content font-semibold">
          {label}
        </label>
        {valueLabel !== undefined && (
          <span className={`font-mono font-bold ${valueClassName}`}>{valueLabel}</span>
        )}
      </div>
      <RangeInput
        id={inputId}
        className={inputClassName}
        style={inputStyle}
        {...inputProps}
      />
    </div>
  );
};
