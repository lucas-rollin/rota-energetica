import React from 'react';
import type { EsgTargetFuel } from '../../lib/calc/esg';
import { ALTERNATIVE_FUEL_ORDER, FUEL_THEME } from '../../lib/theme/fuels';
import { formatFleetCount, SEGMENT_META } from '../../lib/theme/segments';
import type { VehicleSegmentId } from '../../lib/types/parameters';
import { formatNumber } from '../../lib/utils/format';
import { RangeSlider } from '../common/RangeSlider';

interface ScenarioBarProps {
  targetFuel: EsgTargetFuel;
  onTargetFuelChange: (fuel: EsgTargetFuel) => void;
  fleetSize: number;
  onFleetSizeChange: (size: number) => void;
  monthlyMileage: number;
  onMonthlyMileageChange: (km: number) => void;
  dieselLitersAvoided: number;
  annualDistanceKm: number;
  segment?: VehicleSegmentId;
  canSyncWithSimulator?: boolean;
  simFleetSize?: number;
  simMonthlyMileage?: number;
  onSyncWithSimulator?: () => void;
}

const FUEL_OPTIONS: { id: EsgTargetFuel; label: string }[] = ALTERNATIVE_FUEL_ORDER.map(
  (id) => ({
    id,
    label: FUEL_THEME[id].label,
  })
);

export const ScenarioBar: React.FC<ScenarioBarProps> = ({
  targetFuel,
  onTargetFuelChange,
  fleetSize,
  onFleetSizeChange,
  monthlyMileage,
  onMonthlyMileageChange,
  dieselLitersAvoided,
  annualDistanceKm,
  segment = 'truck',
  canSyncWithSimulator = false,
  simFleetSize = 1,
  simMonthlyMileage = 10000,
  onSyncWithSimulator,
}) => {
  const totalMillionKm = (annualDistanceKm * fleetSize) / 1_000_000;

  return (
    <section
      aria-label="Controles da simulação de frota ESG"
      className="bg-base-100/95 border-base-300/70 z-20 rounded-xl border p-3.5 shadow-xs backdrop-blur"
    >
      <div className="border-base-300/60 mb-3 flex flex-wrap items-center justify-between gap-2 border-b pb-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="badge badge-outline badge-sm border-primary/40 text-primary font-semibold">
            {SEGMENT_META[segment].label} · cenário ESG
          </span>
          <span className="text-base-content/70">
            Usa as premissas técnicas do simulador acima, com tamanho de frota e rodagem
            próprios desta seção.
          </span>
        </div>

        {canSyncWithSimulator && onSyncWithSimulator && (
          <button
            type="button"
            onClick={onSyncWithSimulator}
            className="btn btn-ghost btn-xs border-base-300 text-primary hover:bg-primary/10 shrink-0 border font-medium"
          >
            Igualar ao simulador ({formatFleetCount(simFleetSize, segment)} ·{' '}
            {formatNumber(simMonthlyMileage, 0)} km/mês)
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 items-center gap-4 md:grid-cols-[auto_1fr_1fr]">
        <div
          className="join flex-wrap"
          role="group"
          aria-label="Alternativa energética da frota"
        >
          {FUEL_OPTIONS.map((opt) => {
            const isActive = targetFuel === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => onTargetFuelChange(opt.id)}
                className={`join-item btn btn-xs sm:btn-sm gap-1.5 ${
                  isActive
                    ? FUEL_THEME[opt.id].activeButtonClass
                    : 'btn-outline border-base-300'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    isActive ? 'bg-white' : FUEL_THEME[opt.id].dotClass
                  }`}
                  aria-hidden="true"
                />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        <div>
          <RangeSlider
            id="esg-fleet-size"
            label="Frota convertida"
            valueLabel={formatFleetCount(fleetSize, segment)}
            value={fleetSize}
            min={1}
            max={300}
            step={1}
            onChange={onFleetSizeChange}
          />
        </div>

        <div>
          <RangeSlider
            id="esg-monthly-mileage"
            label="Rodagem mensal"
            valueLabel={`${formatNumber(monthlyMileage, 0)} km/mês`}
            valueClassName="text-base-content"
            value={monthlyMileage}
            min={2500}
            max={18000}
            step={250}
            onChange={onMonthlyMileageChange}
          />
        </div>
      </div>

      <p className="text-base-content/75 mt-2.5 text-xs">
        {formatNumber(dieselLitersAvoided, 0)} L/ano de diesel substituído ·{' '}
        {formatNumber(totalMillionKm, 2)}M km/ano rodados pela frota
      </p>
    </section>
  );
};
