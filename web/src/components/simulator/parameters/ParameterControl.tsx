import React, { useId, useState } from 'react';
import type { ParameterItem } from '../../../lib/types/parameters';
import { RangeInput } from '../../common/RangeSlider';
import { SourceRef } from '../../common/SourceRef';

interface ParameterControlProps {
  id?: string;
  label: string;
  item: ParameterItem;
  defaultItem: ParameterItem;
  mustBePositive?: boolean;
  onChange: (value: number) => void;
  onReset?: () => void;
}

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

  const min = item.min ?? 0;
  const max = item.max ?? 100;
  const step = item.step ?? 1;
  const isSigned = item.min !== undefined && item.min < 0;
  // Ratios are physically bounded to [0, 1]; typing a percent (e.g. 15 for 15%) would break the math.
  const isFraction = item.unit.startsWith('fração') || item.unit === 'L/L';
  const hasHardLimit = mustBePositive || isFraction || !isSigned;
  const isAcceptable = (val: number) =>
    Number.isFinite(val) &&
    (mustBePositive ? val > 0 : isSigned || val >= 0) &&
    (!isFraction || (val >= 0 && val <= 1));

  const isModified = Math.abs(item.value - defaultItem.value) > 1e-6;
  const isOutOfBounds =
    item.min !== undefined && item.value < item.min
      ? 'below'
      : item.max !== undefined && item.value > item.max
        ? 'above'
        : null;

  const parsedDraft = parseFloat(draft.replace(',', '.'));
  const isDraftInvalid =
    isFocused && hasHardLimit && draft.trim() !== '' && !isAcceptable(parsedDraft);

  const handleSliderChange = (val: number) => {
    if (isAcceptable(val)) {
      onChange(val);
    }
  };

  const handleNumberFocus = () => {
    setDraft(String(item.value));
    setIsFocused(true);
  };

  const handleNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setDraft(raw);
    const val = parseFloat(raw.replace(',', '.'));
    if (isAcceptable(val)) {
      onChange(val);
    }
  };

  const handleNumberBlur = () => {
    // Invalid or unchanged drafts revert to the current value instead of being committed.
    const val = parseFloat(draft.replace(',', '.'));
    if (isAcceptable(val) && val !== item.value) {
      onChange(val);
    }
    setIsFocused(false);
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

          <SourceRef id={item.source_id} context={label} />
        </div>
      </div>

      {item.notes && (
        <p className="text-base-content/75 mb-2 text-xs leading-relaxed">{item.notes}</p>
      )}

      <div className="flex items-center gap-3">
        {min < max ? (
          <div className="flex-1">
            <RangeInput
              id={sliderId}
              size="sm"
              min={min}
              max={max}
              step={step > 0 ? step : 'any'}
              value={item.value}
              onChange={handleSliderChange}
              aria-label={`Controle deslizante de ${label}`}
              aria-valuemin={min}
              aria-valuemax={max}
              aria-valuenow={item.value}
            />
            <div className="text-base-content/75 mt-0.5 flex justify-between px-0.5 font-mono text-xs">
              <span>{min}</span>
              <span>{max}</span>
            </div>
          </div>
        ) : (
          <div className="text-base-content/75 flex-1 text-xs">
            Constante física / referência fixa ({min} {item.unit})
          </div>
        )}

        <div className="w-24 shrink-0 sm:w-28">
          <input
            id={numberId}
            type="number"
            min={min}
            max={max}
            step={step > 0 ? step : 'any'}
            value={isFocused ? draft : item.value}
            readOnly={min >= max}
            onFocus={handleNumberFocus}
            onChange={handleNumberChange}
            onBlur={handleNumberBlur}
            aria-label={`Valor numérico de ${label}`}
            className={`input input-bordered input-sm focus:input-primary w-full text-right font-mono text-xs ${
              isOutOfBounds || isDraftInvalid ? 'input-error text-error font-bold' : ''
            }`}
          />
        </div>
      </div>

      {isDraftInvalid ? (
        <p className="text-error mt-1 text-xs font-medium" role="alert">
          {isFraction
            ? `Informe uma fração ${mustBePositive ? 'maior que 0 até 1' : 'entre 0 e 1'}, ex.: 0,15 para 15% (faixa recomendada: ${min} a ${max}).`
            : mustBePositive
              ? `Valor deve ser maior que zero (faixa recomendada: ${min} a ${max}).`
              : `Valor não pode ser negativo (faixa recomendada: ${min} a ${max}).`}
        </p>
      ) : (
        isOutOfBounds && (
          <p className="text-error mt-1 text-xs font-medium" role="alert">
            Valor fora dos limites permitidos ({min} a {max}).
          </p>
        )
      )}
    </div>
  );
};
