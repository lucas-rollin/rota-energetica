import React, { useMemo, useState } from 'react';
import { Calendar } from 'lucide-react';
import {
  getAnpDateBounds,
  resolveHistoricalFuelPrices,
  type ActivePriceWindow,
  type HistoricalFuelPricesResolution,
} from '../../../lib/data/pricesHistory';
import { usePricesHistory } from '../../../lib/data/usePricesHistory';

interface HistoricalPricePickerProps {
  activePriceWindow?: ActivePriceWindow | null;
  onApplyHistoricalPrices?: (resolution: HistoricalFuelPricesResolution) => void;
}

export const HistoricalPricePicker: React.FC<HistoricalPricePickerProps> = ({
  activePriceWindow = null,
  onApplyHistoricalPrices,
}) => {
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [dateMode, setDateMode] = useState<'range' | 'single'>('range');
  const {
    history: loadedHistory,
    failed: loadFailed,
    retry: retryLoad,
  } = usePricesHistory(showDatePicker);
  const [startDateInput, setStartDateInput] = useState<string>('');
  const [endDateInput, setEndDateInput] = useState<string>('');
  const windowKey = activePriceWindow
    ? `${activePriceWindow.startDate}:${activePriceWindow.endDate}`
    : null;
  const [prevWindowKey, setPrevWindowKey] = useState<string | null>(windowKey);

  if (windowKey !== prevWindowKey) {
    setPrevWindowKey(windowKey);
    setStartDateInput(activePriceWindow?.startDate ?? '');
    setEndDateInput(activePriceWindow?.endDate ?? '');
  }

  const dateBounds = useMemo(
    () => (loadedHistory ? getAnpDateBounds(loadedHistory) : null),
    [loadedHistory]
  );

  const effectiveStartDate =
    startDateInput || activePriceWindow?.startDate || dateBounds?.defaultStartDate || '';
  const effectiveEndDate =
    endDateInput || activePriceWindow?.endDate || dateBounds?.defaultEndDate || '';

  const applyDateSelection = (
    nextStart: string,
    nextEnd?: string,
    opts?: { label?: string; isDefault?: boolean }
  ) => {
    if (!loadedHistory || !onApplyHistoricalPrices || !nextStart) return;
    const resolution = resolveHistoricalFuelPrices(
      loadedHistory,
      nextStart,
      nextEnd,
      opts?.label
    );
    if (!resolution) return;
    if (opts?.isDefault) {
      resolution.window.isDefault = true;
    }
    onApplyHistoricalPrices(resolution);
  };

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-base-content/75 block text-xs font-bold tracking-wider uppercase">
          Energia &amp; Rendimento
        </span>

        {onApplyHistoricalPrices && (
          <button
            type="button"
            onClick={() => setShowDatePicker((prev) => !prev)}
            aria-expanded={showDatePicker}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold transition-colors ${
              activePriceWindow || showDatePicker
                ? 'border-primary/40 bg-primary/10 text-primary'
                : 'border-base-300/80 bg-base-100 text-base-content/75 hover:bg-base-200/70'
            }`}
          >
            <Calendar className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>{showDatePicker ? 'Fechar data' : 'Por período'}</span>
          </button>
        )}
      </div>

      {activePriceWindow && (
        <div className="border-primary/30 bg-primary/8 flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1 text-xs">
          <span className="text-base-content/85 truncate font-mono">
            {activePriceWindow.label}
            {activePriceWindow.weeksCount > 1
              ? ` (${activePriceWindow.weeksCount} sem.)`
              : activePriceWindow.isSnapped
                ? ' (mais próx.)'
                : ''}
          </span>
          <a
            href="#historico"
            className="text-primary shrink-0 font-semibold hover:underline"
          >
            Ver gráfico
          </a>
        </div>
      )}

      {showDatePicker && onApplyHistoricalPrices && (
        <div className="bg-base-200/45 border-base-300/70 space-y-2 rounded-lg border p-2.5">
          {!dateBounds && loadFailed ? (
            <div role="alert" className="flex items-center justify-between gap-2 text-xs">
              <span className="text-base-content/85">
                Não foi possível carregar a série histórica.
              </span>
              <button
                type="button"
                className="btn btn-outline btn-xs"
                onClick={retryLoad}
              >
                Tentar novamente
              </button>
            </div>
          ) : !dateBounds ? (
            <p className="text-base-content/75 text-xs">
              Carregando série histórica ANP/ANEEL...
            </p>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-base-content/75 text-xs font-semibold">
                  Modo de seleção
                </span>
                <div className="join" role="group" aria-label="Modo de data dos preços">
                  <button
                    type="button"
                    onClick={() => {
                      setDateMode('range');
                      const nextEnd =
                        effectiveEndDate >= effectiveStartDate
                          ? effectiveEndDate
                          : dateBounds.defaultEndDate;
                      setStartDateInput(effectiveStartDate);
                      setEndDateInput(nextEnd);
                      applyDateSelection(effectiveStartDate, nextEnd);
                    }}
                    aria-pressed={dateMode === 'range'}
                    className={`join-item btn btn-xs px-2 text-xs ${
                      dateMode === 'range'
                        ? 'btn-primary'
                        : 'btn-ghost text-base-content/75'
                    }`}
                  >
                    Intervalo
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDateMode('single');
                      setStartDateInput(effectiveStartDate);
                      setEndDateInput(effectiveStartDate);
                      applyDateSelection(effectiveStartDate, effectiveStartDate);
                    }}
                    aria-pressed={dateMode === 'single'}
                    className={`join-item btn btn-xs px-2 text-xs ${
                      dateMode === 'single'
                        ? 'btn-primary'
                        : 'btn-ghost text-base-content/75'
                    }`}
                  >
                    Data única
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-1">
                {(
                  [
                    {
                      id: 'default12',
                      label: 'Últimas 12 sem.',
                      start: dateBounds.defaultStartDate,
                      end: dateBounds.defaultEndDate,
                      isDefault: true,
                    },
                    {
                      id: 'peak2022',
                      label: 'Pico 2022',
                      start: '2022-05-01',
                      end: '2022-07-31',
                      isDefault: false,
                    },
                    {
                      id: 'y2024',
                      label: '2024',
                      start: '2024-01-01',
                      end: '2024-12-31',
                      isDefault: false,
                    },
                    {
                      id: 'y2020',
                      label: '2020',
                      start: '2020-01-01',
                      end: '2020-12-31',
                      isDefault: false,
                    },
                    {
                      id: 'y2015',
                      label: '2015',
                      start: '2015-01-01',
                      end: '2015-12-31',
                      isDefault: false,
                    },
                  ] as const
                ).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setDateMode('range');
                      setStartDateInput(preset.start);
                      setEndDateInput(preset.end);
                      applyDateSelection(preset.start, preset.end, {
                        isDefault: preset.isDefault,
                      });
                    }}
                    className="border-base-300/80 bg-base-100 text-base-content/80 hover:border-primary/40 hover:text-primary cursor-pointer rounded border px-1.5 py-0.5 text-xs font-medium transition-colors"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {dateMode === 'single' ? (
                <label className="block space-y-1">
                  <span className="text-base-content/75 block text-xs">
                    Data de referência
                  </span>
                  <input
                    type="date"
                    min={dateBounds.minDate}
                    max={dateBounds.maxDate}
                    value={effectiveStartDate}
                    onChange={(e) => {
                      const v = e.target.value;
                      setStartDateInput(v);
                      setEndDateInput(v);
                      if (v) applyDateSelection(v, v);
                    }}
                    className="input input-xs bg-base-100 border-base-300 w-full font-mono text-xs"
                    aria-label="Data histórica para preços de combustíveis"
                  />
                </label>
              ) : (
                <div className="grid grid-cols-2 gap-1.5">
                  <label className="block space-y-1">
                    <span className="text-base-content/75 block text-xs">Início</span>
                    <input
                      type="date"
                      min={dateBounds.minDate}
                      max={dateBounds.maxDate}
                      value={effectiveStartDate}
                      onChange={(e) => {
                        const v = e.target.value;
                        setStartDateInput(v);
                        if (v) applyDateSelection(v, effectiveEndDate || v);
                      }}
                      className="input input-xs bg-base-100 border-base-300 w-full font-mono text-xs"
                      aria-label="Data inicial do intervalo de preços"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-base-content/75 block text-xs">Fim</span>
                    <input
                      type="date"
                      min={dateBounds.minDate}
                      max={dateBounds.maxDate}
                      value={effectiveEndDate}
                      onChange={(e) => {
                        const v = e.target.value;
                        setEndDateInput(v);
                        if (v) applyDateSelection(effectiveStartDate || v, v);
                      }}
                      className="input input-xs bg-base-100 border-base-300 w-full font-mono text-xs"
                      aria-label="Data final do intervalo de preços"
                    />
                  </label>
                </div>
              )}

              <p className="text-base-content/75 text-xs leading-snug">
                Aplica a mediana semanal de Diesel e GNV em bomba (ANP) e Eletricidade (A4
                Verde) no período, substituindo eventual tarifa de garagem TG6. Biometano
                permanece manual (sem série histórica).
              </p>
            </>
          )}
        </div>
      )}
    </>
  );
};
