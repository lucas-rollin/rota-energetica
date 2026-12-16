import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import {
  formatEditableDecimal,
  parseDecimalDraft,
  resolveStepDecimals,
  stepDecimalValue,
} from '../../lib/utils/format';

interface NumberSteppersProps {
  onStepUp: () => void;
  onStepDown: () => void;
  label?: string;
}

export const NumberSteppers: React.FC<NumberSteppersProps> = ({
  onStepUp,
  onStepDown,
  label,
}) => {
  const targetSuffix = label ? ` (${label})` : '';
  return (
    <div className="border-base-300/60 absolute inset-y-0.5 right-0.5 flex flex-col justify-center border-l pl-0.5">
      <button
        type="button"
        tabIndex={-1}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onStepUp}
        aria-label={`Aumentar${targetSuffix}`}
        className="text-base-content/70 hover:text-primary hover:bg-base-200/80 flex h-1/2 w-4 cursor-pointer items-center justify-center rounded-t transition-colors"
      >
        <ChevronUp className="h-2.5 w-2.5" aria-hidden="true" />
      </button>
      <button
        type="button"
        tabIndex={-1}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onStepDown}
        aria-label={`Diminuir${targetSuffix}`}
        className="text-base-content/70 hover:text-primary hover:bg-base-200/80 flex h-1/2 w-4 cursor-pointer items-center justify-center rounded-b transition-colors"
      >
        <ChevronDown className="h-2.5 w-2.5" aria-hidden="true" />
      </button>
    </div>
  );
};

interface DecimalInputProps {
  id?: string;
  value: number;
  onChange: (value: number) => void;
  decimals?: number;
  step?: number;
  min?: number;
  max?: number;
  integer?: boolean;
  className?: string;
  'aria-label'?: string;
}

/**
 * Locale-consistent (`pt-BR` comma) numeric input with exact fixed-point `▲ / ▼`
 * steppers and `ArrowUp` / `ArrowDown` keyboard support. Formats decimals
 * consistently with `step` (or locks to whole integers when `integer` is set).
 */
export const DecimalInput: React.FC<DecimalInputProps> = ({
  id,
  value,
  onChange,
  decimals,
  step = 1,
  min,
  max,
  integer = false,
  className = '',
  'aria-label': ariaLabel,
}) => {
  const [isFocused, setIsFocused] = useState(false);
  const [draft, setDraft] = useState('');

  const displayDecimals = integer ? 0 : resolveStepDecimals(step, value, decimals);
  const formattedValue = formatEditableDecimal(value, displayDecimals);

  const normalize = (n: number): number =>
    integer ? Math.round(n) : Number(n.toFixed(Math.max(displayDecimals, 4)));

  const clamp = (n: number): number => {
    let result = n;
    if (min !== undefined) result = Math.max(min, result);
    if (max !== undefined) result = Math.min(max, result);
    return result;
  };

  const handleFocus = () => {
    setDraft(formattedValue);
    setIsFocused(true);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setDraft(raw);
    const parsed = parseDecimalDraft(raw);
    if (Number.isFinite(parsed)) {
      const normalized = normalize(parsed);
      if (
        (!integer || Number.isInteger(parsed)) &&
        (min === undefined || normalized >= min) &&
        (max === undefined || normalized <= max)
      ) {
        onChange(normalized);
      }
    }
  };

  const handleBlur = () => {
    const parsed = parseDecimalDraft(draft);
    if (draft !== formattedValue && Number.isFinite(parsed)) {
      const clamped = clamp(normalize(parsed));
      onChange(clamped);
    }
    setIsFocused(false);
  };

  const handleStep = (direction: 1 | -1) => {
    const draftVal = isFocused ? parseDecimalDraft(draft) : Number.NaN;
    const base = Number.isFinite(draftVal) ? normalize(draftVal) : value;
    const next = normalize(
      stepDecimalValue(base, direction * step, displayDecimals, min, max)
    );
    onChange(next);
    if (isFocused) {
      const nextDecimals = integer ? 0 : resolveStepDecimals(step, next, decimals);
      setDraft(formatEditableDecimal(next, nextDecimals));
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      handleStep(1);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      handleStep(-1);
    }
  };

  const wrapperLayout = [
    'relative inline-flex items-center',
    className.includes('w-full') ? 'w-full' : '',
    className.includes('flex-1') ? 'flex-1 min-w-0' : '',
    className.includes('shrink-0') ? 'shrink-0' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <span className={wrapperLayout}>
      <input
        id={id}
        type="text"
        inputMode={integer ? 'numeric' : 'decimal'}
        role="spinbutton"
        aria-valuenow={Number.isFinite(value) ? value : undefined}
        aria-valuemin={min}
        aria-valuemax={max}
        value={isFocused ? draft : formattedValue}
        onFocus={handleFocus}
        onChange={handleChange}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        className={`${className} pr-5`}
        aria-label={ariaLabel}
      />
      <NumberSteppers
        onStepUp={() => handleStep(1)}
        onStepDown={() => handleStep(-1)}
        label={ariaLabel}
      />
    </span>
  );
};
