import React from 'react';
import type { EsgTargetFuel } from '../../lib/calc/esg';
import { FUEL_THEME } from '../../lib/theme/fuels';
import { formatNumber } from '../../lib/utils/format';

interface ScenarioBarProps {
  targetFuel: EsgTargetFuel;
  onTargetFuelChange: (fuel: EsgTargetFuel) => void;
  fleetSize: number;
  onFleetSizeChange: (size: number) => void;
  monthlyMileage: number;
  onMonthlyMileageChange: (km: number) => void;
  dieselLitersAvoided: number;
  annualDistanceKm: number;
  canSyncWithSimulator?: boolean;
  simFleetSize?: number;
  simMonthlyMileage?: number;
  onSyncWithSimulator?: () => void;
}

const FUEL_OPTIONS: { id: EsgTargetFuel; label: string }[] = [
  { id: 'biometano', label: 'Biometano' },
  { id: 'eletrico', label: 'Elétrico (BEV)' },
  { id: 'gnv', label: 'GNV' },
];

export const ScenarioBar: React.FC<ScenarioBarProps> = ({
  targetFuel,
  onTargetFuelChange,
  fleetSize,
  onFleetSizeChange,
  monthlyMileage,
  onMonthlyMileageChange,
  dieselLitersAvoided,
  annualDistanceKm,
  canSyncWithSimulator = false,
  simFleetSize = 1,
  simMonthlyMileage = 10000,
  onSyncWithSimulator,
}) => {
  const totalMillionKm = (annualDistanceKm * fleetSize) / 1_000_000;

  return (
    <section
      aria-label="Controles da simulação de frota ESG"
      className="bg-base-100/95 border-base-300/70 z-20 rounded-xl border p-3.5 shadow-xs backdrop-blur lg:sticky lg:top-16"
    >
      <div className="border-base-300/60 mb-3 flex flex-wrap items-center justify-between gap-2 border-b pb-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="badge badge-outline badge-xs border-primary/40 text-primary font-semibold">
            Cenário independente de frota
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
            Igualar ao simulador ({simFleetSize}{' '}
            {simFleetSize === 1 ? 'caminhão' : 'caminhões'} ·{' '}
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
          <div className="mb-1 flex justify-between text-xs">
            <label htmlFor="esg-fleet-size" className="text-base-content font-semibold">
              Frota convertida
            </label>
            <span className="text-primary font-mono font-bold">
              {fleetSize} caminhões
            </span>
          </div>
          <input
            id="esg-fleet-size"
            type="range"
            min="1"
            max="250"
            step="1"
            value={fleetSize}
            onChange={(e) => onFleetSizeChange(parseInt(e.target.value, 10))}
            className="range range-xs range-primary w-full"
          />
        </div>

        <div>
          <div className="mb-1 flex justify-between text-xs">
            <label
              htmlFor="esg-monthly-mileage"
              className="text-base-content font-semibold"
            >
              Rodagem mensal
            </label>
            <span className="text-base-content font-mono font-bold">
              {formatNumber(monthlyMileage, 0)} km/mês
            </span>
          </div>
          <input
            id="esg-monthly-mileage"
            type="range"
            min="4000"
            max="18000"
            step="500"
            value={monthlyMileage}
            onChange={(e) => onMonthlyMileageChange(parseInt(e.target.value, 10))}
            className="range range-xs range-primary w-full"
          />
        </div>
      </div>

      <p className="text-base-content/65 mt-2.5 text-[11px]">
        {formatNumber(dieselLitersAvoided, 0)} L/ano de diesel substituído ·{' '}
        {formatNumber(totalMillionKm, 2)}M km/ano rodados pela frota
      </p>
    </section>
  );
};
