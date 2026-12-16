import React from 'react';
import { resolveBiomethaneConsumption } from '../../../lib/calc';
import { FUEL_THEME, getDieselLabel } from '../../../lib/theme/fuels';
import type {
  AlternativeId,
  SimulationParameters,
  VehicleParameters,
} from '../../../lib/types/parameters';
import { formatNumber, resolveStepDecimals } from '../../../lib/utils/format';
import { DecimalInput } from '../../common/DecimalInput';
import { SourceRef } from '../../common/SourceRef';

const CONSUMPTION_ROWS: {
  alt: AlternativeId;
  label: string;
  unit: string;
  dotColor: string;
  step: number;
  derived?: boolean;
}[] = [
  {
    alt: 'diesel',
    label: FUEL_THEME.diesel.label,
    unit: 'km/L',
    dotColor: FUEL_THEME.diesel.dotClass,
    step: 0.1,
  },
  {
    alt: 'gnv',
    label: 'GNV',
    unit: 'km/m³',
    dotColor: FUEL_THEME.gnv.dotClass,
    step: 0.1,
  },
  {
    alt: 'biometano',
    label: 'Biometano',
    unit: 'km/m³',
    dotColor: FUEL_THEME.biometano.dotClass,
    step: 0.1,
    derived: true,
  },
  {
    alt: 'eletrico',
    label: 'Elétrico',
    unit: 'km/kWh',
    dotColor: FUEL_THEME.eletrico.dotClass,
    step: 0.05,
  },
];

interface ConsumptionSectionProps {
  params: SimulationParameters;
  onVehicleChange: <K extends keyof VehicleParameters>(
    alt: AlternativeId,
    key: K,
    value: number
  ) => void;
}

export const ConsumptionSection: React.FC<ConsumptionSectionProps> = ({
  params,
  onVehicleChange,
}) => {
  let derivedBioConsumption = 0;
  try {
    derivedBioConsumption = resolveBiomethaneConsumption(params);
  } catch {
    derivedBioConsumption = 0;
  }

  const chargeEff = params.vehicles.eletrico.charging_efficiency?.value ?? 0.9;
  const eletricoVal = params.vehicles.eletrico.consumption?.value ?? 0.8;
  const eletricoGridVal = eletricoVal * chargeEff;

  return (
    <div className="border-base-300/60 space-y-2 border-t pt-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-base-content/75 text-xs font-bold tracking-wider uppercase">
          Rendimento / Consumo
        </span>
        <span className="text-base-content/75 font-mono text-xs">editável</span>
      </div>

      <div className="space-y-1.5">
        {CONSUMPTION_ROWS.map((row) => {
          const vehicle = params.vehicles[row.alt];
          const consumptionObj = vehicle.consumption;
          const label =
            row.alt === 'diesel'
              ? getDieselLabel(params.general.biodiesel_blend.value)
              : row.label;

          if (row.derived) {
            return (
              <div
                key={row.alt}
                className="border-base-300/50 bg-base-200/30 flex items-center justify-between gap-1.5 rounded-lg border px-2.5 py-1.5"
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${row.dotColor}`} />
                  <span className="text-base-content/85 truncate text-xs font-medium">
                    {label}
                  </span>
                  <span
                    className="text-base-content/75 text-[11px]"
                    title="Derivado automaticamente de GNV × (PCI_biometano / PCI_gnv)"
                  >
                    (via GNV)
                  </span>
                </div>

                <div
                  className="bg-base-100/70 border-base-300/70 flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5"
                  title="Calculado automaticamente para preservar MJ/km do motor a gás"
                >
                  <span className="text-base-content/85 w-15 text-right font-mono text-xs font-semibold">
                    {formatNumber(derivedBioConsumption, 2)}
                  </span>
                  <span className="text-base-content/70 font-mono text-xs">
                    {row.unit}
                  </span>
                </div>
              </div>
            );
          }

          const currentVal = consumptionObj?.value ?? 0;
          const minVal = consumptionObj?.min;
          const maxVal = consumptionObj?.max;
          const isOutOfRange =
            (minVal !== undefined && currentVal < minVal) ||
            (maxVal !== undefined && currentVal > maxVal);

          const stepDecimals = resolveStepDecimals(row.step);

          return (
            <div
              key={row.alt}
              className={`flex flex-col gap-1 rounded-lg border px-2.5 py-1.5 transition-colors ${
                isOutOfRange
                  ? 'border-warning/50 bg-warning/10'
                  : 'border-base-300/60 bg-base-200/40 hover:bg-base-200/70'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${row.dotColor}`} />
                  <span className="text-base-content truncate text-xs font-medium">
                    {label}
                  </span>
                  {consumptionObj && (
                    <SourceRef
                      id={consumptionObj.source_id}
                      context={`Consumo — ${label}`}
                    />
                  )}
                </div>

                <div className="bg-base-100 border-base-300 flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5">
                  <DecimalInput
                    step={row.step}
                    min={0.05}
                    value={currentVal}
                    onChange={(val) => {
                      if (val > 0) {
                        onVehicleChange(row.alt, 'consumption', val);
                      }
                    }}
                    className="text-base-content w-16 bg-transparent text-right font-mono text-xs font-bold focus:outline-none"
                    aria-label={`Consumo (${row.unit}) — ${label}`}
                  />
                  <span className="text-base-content/75 font-mono text-xs">
                    {row.unit}
                  </span>
                </div>
              </div>

              {row.alt === 'eletrico' && (
                <div className="text-base-content/75 flex items-center justify-between text-[11px]">
                  <span>Na tomada (η = {Math.round(chargeEff * 100)}%)</span>
                  <span className="font-mono">
                    {formatNumber(eletricoGridVal, 2)} km/kWh
                  </span>
                </div>
              )}

              {isOutOfRange && (
                <div className="border-warning/30 text-warning flex items-center justify-between border-t pt-0.5 font-mono text-xs">
                  <span>Fora da ref. ilustrativa</span>
                  <span>
                    [{minVal !== undefined ? formatNumber(minVal, stepDecimals) : '—'} –{' '}
                    {maxVal !== undefined ? formatNumber(maxVal, stepDecimals) : '—'}]
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
