import React, { useId, useState } from 'react';
import type { ParameterItem } from '../../../lib/types/parameters';
import {
  formatEditableDecimal,
  formatNumber,
  resolveStepDecimals,
  stepDecimalValue,
} from '../../../lib/utils/format';
import { NumberSteppers } from '../../common/DecimalInput';
import { RangeInput } from '../../common/RangeSlider';
import { SourceRef } from '../../common/SourceRef';
import {
  getInvalidDraftMessage,
  getParameterOutOfBounds,
  getParameterValidationContext,
  isAcceptableParameterValue,
  parseParameterDraft,
} from './parameterValidation';

interface ParameterControlProps {
  id?: string;
  label: string;
  item: ParameterItem;
  defaultItem: ParameterItem;
  mustBePositive?: boolean;
  onChange: (value: number) => void;
  onReset?: () => void;
}

const formatSliderBound = (value: number, decimals: number): string => {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) {
    const millions = value / 1_000_000;
    return `${formatNumber(millions, Number.isInteger(millions) ? 0 : 1)}M`;
  }
  return formatNumber(value, decimals);
};

export const ParameterControl: React.FC<ParameterControlProps> = ({
  id,
  label,
  item,
  defaultItem,
  mustBePositive = false,
  onChange,
  onReset,
}) => {
  const generatedId = useId();
  const inputId = id || generatedId;
  const sliderId = `${inputId}-slider`;
  const numberId = `${inputId}-number`;

  const [isFocused, setIsFocused] = useState(false);
  const [draft, setDraft] = useState('');

  const validationCtx = getParameterValidationContext(item, mustBePositive);
  const { min, max, hasHardLimit } = validationCtx;
  const step = item.step && item.step > 0 ? item.step : 1;
  const stepDecimals = resolveStepDecimals(step);
  const displayDecimals = resolveStepDecimals(step, item.value);
  const formattedValue = formatEditableDecimal(item.value, displayDecimals);
  const isEditable = min < max;
  const isAcceptable = (val: number) => isAcceptableParameterValue(val, validationCtx);

  const isModified = Math.abs(item.value - defaultItem.value) > 1e-6;
  const isOutOfBounds = getParameterOutOfBounds(item);

  const parsedDraft = parseParameterDraft(draft);
  const isDraftInvalid =
    isFocused && hasHardLimit && draft.trim() !== '' && !isAcceptable(parsedDraft);

  const handleSliderChange = (val: number) => {
    if (isAcceptable(val)) {
      onChange(val);
    }
  };

  const handleNumberFocus = () => {
    setDraft(formattedValue);
    setIsFocused(true);
  };

  const handleNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setDraft(raw);
    const val = parseParameterDraft(raw);
    if (isAcceptable(val)) {
      onChange(val);
    }
  };

  const handleNumberBlur = () => {
    // Invalid or unchanged drafts revert to the current value instead of being committed.
    const val = parseParameterDraft(draft);
    if (draft !== formattedValue && isAcceptable(val) && val !== item.value) {
      onChange(Number(val.toFixed(Math.max(displayDecimals, 4))));
    }
    setIsFocused(false);
  };

  const handleStep = (direction: 1 | -1) => {
    if (!isEditable) return;
    const draftVal = isFocused ? parseParameterDraft(draft) : Number.NaN;
    const base =
      Number.isFinite(draftVal) && isAcceptable(draftVal) ? draftVal : item.value;
    const next = stepDecimalValue(base, direction * step, displayDecimals, min, max);
    if (isAcceptable(next)) {
      onChange(next);
      if (isFocused) {
        setDraft(formatEditableDecimal(next, resolveStepDecimals(step, next)));
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isEditable) return;
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      handleStep(1);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      handleStep(-1);
    }
  };

  const badgeColorClass =
    item.badge === 'Primária'
      ? 'badge-success'
      : item.badge === 'Adaptada'
        ? 'badge-info'
        : 'badge-ghost border-base-300 text-base-content/75';

  return (
    <div
      className={`rounded-xl border p-3.5 transition-all ${
        isModified
          ? 'bg-primary/5 border-primary/30 shadow-xs'
          : 'bg-base-100 border-base-200 hover:border-base-300'
      }`}
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <label
          htmlFor={numberId}
          className="text-base-content flex cursor-pointer items-center gap-1.5 text-sm font-semibold"
        >
          <span>{label}</span>
          <span className="text-base-content/75 text-xs font-normal">({item.unit})</span>
        </label>

        <div className="flex flex-wrap items-center gap-1.5">
          {isModified && (
            <div className="flex items-center gap-1">
              <span className="badge badge-primary badge-sm px-2 py-1 font-medium tracking-tight">
                alterado
              </span>
              {onReset && (
                <button
                  type="button"
                  onClick={onReset}
                  title="Restaurar valor padrão"
                  aria-label={`Restaurar ${label} para padrão`}
                  className="btn btn-ghost btn-xs text-base-content/75 hover:text-primary px-1"
                >
                  ↺
                </button>
              )}
            </div>
          )}

          <span
            className={`badge badge-sm px-2 py-1 font-medium ${badgeColorClass}`}
            title={`Qualidade do dado: ${item.badge}`}
          >
            {item.badge}
          </span>

          <SourceRef id={item.source_id} context={label} note={item.notes} />
        </div>
      </div>

      {item.notes && (
        <p className="text-base-content/75 mb-2 text-xs leading-relaxed">{item.notes}</p>
      )}

      <div className="flex items-center gap-3">
        {isEditable ? (
          <div className="flex-1">
            <RangeInput
              id={sliderId}
              size="sm"
              min={min}
              max={max}
              step={step}
              value={item.value}
              onChange={handleSliderChange}
              aria-label={`Controle deslizante de ${label}`}
              aria-valuemin={min}
              aria-valuemax={max}
              aria-valuenow={item.value}
            />
            <div className="text-base-content/75 mt-0.5 flex justify-between px-0.5 font-mono text-xs">
              <span>{formatSliderBound(min, stepDecimals)}</span>
              <span>{formatSliderBound(max, stepDecimals)}</span>
            </div>
          </div>
        ) : (
          <div className="text-base-content/75 flex-1 text-xs">
            Constante física / referência fixa ({formatNumber(min, displayDecimals)}{' '}
            {item.unit})
          </div>
        )}

        <div className="relative w-32 shrink-0 sm:w-36">
          <input
            id={numberId}
            type="text"
            inputMode="decimal"
            role={isEditable ? 'spinbutton' : undefined}
            aria-valuenow={
              isEditable && Number.isFinite(item.value) ? item.value : undefined
            }
            aria-valuemin={isEditable ? min : undefined}
            aria-valuemax={isEditable ? max : undefined}
            value={isFocused ? draft : formattedValue}
            readOnly={!isEditable}
            onFocus={handleNumberFocus}
            onChange={handleNumberChange}
            onBlur={handleNumberBlur}
            onKeyDown={handleKeyDown}
            aria-label={`Valor numérico de ${label}`}
            className={`input input-bordered input-sm focus:input-primary w-full text-right font-mono text-xs ${
              isEditable ? 'pr-6' : ''
            } ${isOutOfBounds || isDraftInvalid ? 'input-error text-error font-bold' : ''}`}
          />
          {isEditable && (
            <NumberSteppers
              onStepUp={() => handleStep(1)}
              onStepDown={() => handleStep(-1)}
              label={label}
            />
          )}
        </div>
      </div>

      {isDraftInvalid ? (
        <p className="text-error mt-1 text-xs font-medium" role="alert">
          {getInvalidDraftMessage(validationCtx)}
        </p>
      ) : (
        isOutOfBounds && (
          <p className="text-error mt-1 text-xs font-medium" role="alert">
            Valor fora dos limites permitidos ({formatNumber(min, stepDecimals)} a{' '}
            {formatNumber(max, stepDecimals)}).
          </p>
        )
      )}
    </div>
  );
};
