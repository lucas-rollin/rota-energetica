import React, { useState } from 'react';
import { ChevronRight, SlidersHorizontal } from 'lucide-react';
import type { ResidualScenarioId } from '../../../lib/calc/simulator';
import type {
  ActivePriceWindow,
  HistoricalFuelPricesResolution,
} from '../../../lib/data/pricesHistory';
import type {
  AlternativeId,
  GeneralParameters,
  SimulationParameters,
  VehicleParameters,
} from '../../../lib/types/parameters';
import { DecimalInput } from '../../common/DecimalInput';
import { EnergyPricesSection } from './EnergyPricesSection';
import { VehicleQuickEditor } from './VehicleQuickEditor';
import { RangeInput } from '../../common/RangeSlider';

interface FleetTunerSidebarProps {
  params: SimulationParameters;
  fleetSize: number;
  onFleetSizeChange: (size: number) => void;
  onGeneralChange: <K extends keyof GeneralParameters>(key: K, value: number) => void;
  onVehicleChange: <K extends keyof VehicleParameters>(
    alt: AlternativeId,
    key: K,
    value: number
  ) => void;
  activePriceWindow?: ActivePriceWindow | null;
  onApplyHistoricalPrices?: (resolution: HistoricalFuelPricesResolution) => void;
  residualScenario: ResidualScenarioId;
  onResidualScenarioChange: (scenario: ResidualScenarioId) => void;
  onResetAll: () => void;
  alteredCount: number;
  onOpenAdvanced: () => void;
}

export const FleetTunerSidebar: React.FC<FleetTunerSidebarProps> = ({
  params,
  fleetSize,
  onFleetSizeChange,
  onGeneralChange,
  onVehicleChange,
  activePriceWindow = null,
  onApplyHistoricalPrices,
  residualScenario,
  onResidualScenarioChange,
  onResetAll,
  alteredCount,
  onOpenAdvanced,
}) => {
  const horizonYears = Math.round(params.general.horizon_years.value);
  const annualDistance = params.general.annual_distance_km.value;
  const discountRate = params.general.discount_rate.value;
  const mileageMin = params.general.annual_distance_km.min ?? 20000;
  const mileageMax = params.general.annual_distance_km.max ?? 250000;

  const [fleetSizeInput, setFleetSizeInput] = useState(() => String(fleetSize));
  const [prevFleetSize, setPrevFleetSize] = useState(fleetSize);
  if (fleetSize !== prevFleetSize) {
    setPrevFleetSize(fleetSize);
    setFleetSizeInput(String(fleetSize));
  }

  const [mileageInput, setMileageInput] = useState(() => String(annualDistance));
  const [prevAnnualDistance, setPrevAnnualDistance] = useState(annualDistance);
  if (annualDistance !== prevAnnualDistance) {
    setPrevAnnualDistance(annualDistance);
    setMileageInput(String(annualDistance));
  }

  return (
    <aside
      aria-label="Painel de controle e ajuste de parâmetros da frota"
      className="card bg-base-100 border-base-300/70 overflow-hidden rounded-xl border"
    >
      <div className="border-base-300/60 bg-base-200/35 flex items-center justify-between border-b px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <SlidersHorizontal
            className="text-primary h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <h2 className="text-base-content text-sm font-bold">Parâmetros da Frota</h2>
        </div>

        <button
          type="button"
          onClick={onResetAll}
          disabled={
            alteredCount === 0 &&
            fleetSize === 1 &&
            residualScenario === 'base' &&
            activePriceWindow === null
          }
          aria-label="Padrão — restaurar parâmetros para os valores originais"
          className="btn btn-ghost btn-xs text-base-content/75 hover:text-base-content text-xs"
        >
          ↺ Padrão
        </button>
      </div>

      <div className="space-y-3 p-3.5 text-xs">
        <div className="bg-base-200/45 border-base-300/60 rounded-lg border p-2.5">
          <div className="mb-1.5 flex items-center justify-between">
            <label
              htmlFor="tuner-fleet-size"
              className="text-base-content text-xs font-semibold"
            >
              Tamanho da Frota
            </label>
            <div className="bg-base-100 border-base-300 flex items-center gap-1 rounded border px-2 py-0.5">
              <input
                id="tuner-fleet-size"
                type="number"
                min="1"
                max="300"
                value={fleetSizeInput}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (raw === '') {
                    setFleetSizeInput('');
                    return;
                  }
                  const val = parseInt(raw, 10);
                  if (isNaN(val) || val < 1) {
                    setPrevFleetSize(1);
                    setFleetSizeInput('1');
                    onFleetSizeChange(1);
                    return;
                  }
                  const clamped = Math.min(300, val);
                  setPrevFleetSize(clamped);
                  setFleetSizeInput(String(clamped));
                  onFleetSizeChange(clamped);
                }}
                onBlur={() => {
                  const parsed = parseInt(fleetSizeInput, 10);
                  const clamped = isNaN(parsed) ? 1 : Math.min(300, Math.max(1, parsed));
                  setFleetSizeInput(String(clamped));
                  setPrevFleetSize(clamped);
                  if (clamped !== fleetSize) {
                    onFleetSizeChange(clamped);
                  }
                }}
                className="text-base-content w-10 bg-transparent text-right font-mono font-bold focus:outline-none"
              />
              <span className="text-base-content/75 text-xs">un</span>
            </div>
          </div>
          <RangeInput
            min={1}
            max={100}
            value={fleetSize}
            onChange={onFleetSizeChange}
            aria-label="Tamanho da frota em número de cavalos mecânicos"
          />
        </div>

        <div className="bg-base-200/45 border-base-300/60 rounded-lg border p-2.5">
          <div className="mb-1.5 flex items-center justify-between gap-1">
            <label
              htmlFor="tuner-mileage"
              className="text-base-content text-xs font-semibold"
            >
              Distância Anual
            </label>
            <div className="bg-base-100 border-base-300 flex items-center gap-1 rounded border px-2 py-0.5">
              <input
                id="tuner-mileage"
                type="number"
                min={mileageMin}
                max={mileageMax}
                step="5000"
                value={mileageInput}
                onChange={(e) => {
                  const raw = e.target.value;
                  setMileageInput(raw);
                  const val = parseFloat(raw);
                  if (!isNaN(val) && val >= mileageMin && val <= mileageMax) {
                    setPrevAnnualDistance(val);
                    onGeneralChange('annual_distance_km', val);
                  }
                }}
                onBlur={() => {
                  const parsed = parseFloat(mileageInput);
                  const clamped = isNaN(parsed)
                    ? annualDistance
                    : Math.min(mileageMax, Math.max(mileageMin, parsed));
                  setMileageInput(String(clamped));
                  setPrevAnnualDistance(clamped);
                  if (clamped !== annualDistance) {
                    onGeneralChange('annual_distance_km', clamped);
                  }
                }}
                className="text-base-content w-16 bg-transparent text-right font-mono font-bold focus:outline-none"
              />
              <span className="text-base-content/75 text-xs">km</span>
            </div>
          </div>
          <RangeInput
            min={mileageMin}
            max={mileageMax}
            step={5000}
            value={Math.min(mileageMax, Math.max(mileageMin, annualDistance))}
            onChange={(km) => onGeneralChange('annual_distance_km', km)}
            aria-label="Quilometragem média anual por caminhão"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="bg-base-200/45 border-base-300/60 rounded-lg border p-2.5">
            <div className="mb-1.5 flex items-center justify-between gap-1">
              <span className="text-base-content/75 text-xs font-semibold">
                Horizonte
              </span>
            </div>
            <div className="flex gap-1" role="group" aria-label="Horizonte de análise">
              {[5, 7, 10].map((h) => (
                <button
                  key={h}
                  type="button"
                  aria-pressed={horizonYears === h}
                  onClick={() => onGeneralChange('horizon_years', h)}
                  className={`flex-1 cursor-pointer rounded py-1 font-mono text-xs font-bold transition-colors ${
                    horizonYears === h
                      ? 'bg-primary text-primary-content'
                      : 'bg-base-100 text-base-content/75 hover:bg-base-200'
                  }`}
                >
                  {h}a
                </button>
              ))}
            </div>
          </div>

          <div className="bg-base-200/45 border-base-300/60 flex flex-col justify-between rounded-lg border p-2.5">
            <div className="mb-1 flex items-center justify-between gap-1">
              <span className="text-base-content/75 text-xs font-semibold">Desconto</span>
            </div>
            <div className="bg-base-100 border-base-300 flex items-center justify-end gap-1 rounded border px-2 py-1">
              <DecimalInput
                step={0.5}
                decimals={1}
                min={0}
                max={(params.general.discount_rate.max ?? 0.3) * 100}
                value={discountRate * 100}
                onChange={(pct) => {
                  const maxFrac = params.general.discount_rate.max ?? 0.3;
                  const clamped = Math.min(maxFrac, Math.max(0, pct / 100));
                  onGeneralChange('discount_rate', clamped);
                }}
                className="text-base-content min-w-0 flex-1 bg-transparent text-right font-mono font-bold focus:outline-none"
                aria-label="Taxa de desconto anual real (% a.a.)"
              />
              <span className="text-base-content/75 shrink-0 text-xs">% a.a.</span>
            </div>
          </div>
        </div>

        <div className="bg-base-200/45 border-base-300/60 rounded-lg border p-2.5">
          <div className="mb-1.5 flex items-center justify-between gap-1">
            <span className="text-base-content/80 text-xs font-semibold">
              Cenário Residual
            </span>
          </div>
          <div
            className="grid grid-cols-3 gap-1"
            role="group"
            aria-label="Cenário de valor residual"
          >
            {(
              [
                { id: 'low', label: 'Baixo (-15pp)' },
                { id: 'base', label: 'Base' },
                { id: 'high', label: 'Alto (+15pp)' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onResidualScenarioChange(opt.id)}
                aria-pressed={residualScenario === opt.id}
                className={`cursor-pointer rounded py-1 text-xs font-bold transition-colors ${
                  residualScenario === opt.id
                    ? 'bg-primary text-primary-content'
                    : 'bg-base-100 text-base-content/75 hover:bg-base-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <EnergyPricesSection
          params={params}
          onVehicleChange={onVehicleChange}
          activePriceWindow={activePriceWindow}
          onApplyHistoricalPrices={onApplyHistoricalPrices}
        />

        <VehicleQuickEditor
          params={params}
          onGeneralChange={onGeneralChange}
          onVehicleChange={onVehicleChange}
        />

        <button
          type="button"
          onClick={onOpenAdvanced}
          aria-haspopup="dialog"
          className="btn btn-outline btn-sm border-base-300 hover:border-primary/50 hover:bg-primary/5 w-full justify-between gap-2 font-semibold"
        >
          <span className="flex items-center gap-2">
            <SlidersHorizontal className="text-primary h-3.5 w-3.5" aria-hidden="true" />
            Todos os parâmetros e fontes
          </span>
          <span className="flex items-center gap-1.5">
            {alteredCount > 0 && (
              <span className="badge badge-primary badge-sm font-mono">
                {alteredCount}
                <span className="sr-only">
                  {alteredCount === 1 ? ' parâmetro alterado' : ' parâmetros alterados'}
                </span>
              </span>
            )}
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </span>
        </button>
      </div>
    </aside>
  );
};
