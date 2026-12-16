import React from 'react';
import { resolveBiomethaneConsumption } from '../../../lib/calc';
import type {
  ActivePriceWindow,
  HistoricalFuelPricesResolution,
} from '../../../lib/data/pricesHistory';
import { FUEL_THEME, getDieselLabel } from '../../../lib/theme/fuels';
import type {
  AlternativeId,
  SimulationParameters,
  VehicleParameters,
} from '../../../lib/types/parameters';
import { formatNumber, resolveStepDecimals } from '../../../lib/utils/format';
import { DecimalInput } from '../../common/DecimalInput';
import { SourceRef } from '../../common/SourceRef';
import { HistoricalPricePicker } from './HistoricalPricePicker';

const FUEL_ROWS: {
  alt: AlternativeId;
  label: string;
  dotColor: string;
  priceUnitSuffix: string;
  priceStep: number;
  consumptionUnit: string;
  consumptionStep: number;
  derivedConsumption?: boolean;
}[] = [
  {
    alt: 'diesel',
    label: FUEL_THEME.diesel.label,
    dotColor: FUEL_THEME.diesel.dotClass,
    priceUnitSuffix: '/L',
    priceStep: 0.05,
    consumptionUnit: 'km/L',
    consumptionStep: 0.1,
  },
  {
    alt: 'gnv',
    label: 'GNV',
    dotColor: FUEL_THEME.gnv.dotClass,
    priceUnitSuffix: '/m³',
    priceStep: 0.05,
    consumptionUnit: 'km/m³',
    consumptionStep: 0.1,
  },
  {
    alt: 'biometano',
    label: 'Biometano',
    dotColor: FUEL_THEME.biometano.dotClass,
    priceUnitSuffix: '/m³',
    priceStep: 0.05,
    consumptionUnit: 'km/m³',
    consumptionStep: 0.1,
    derivedConsumption: true,
  },
  {
    alt: 'eletrico',
    label: 'Elétrico',
    dotColor: FUEL_THEME.eletrico.dotClass,
    priceUnitSuffix: '/kWh',
    priceStep: 0.02,
    consumptionUnit: 'km/kWh',
    consumptionStep: 0.05,
  },
];

interface FuelParametersSectionProps {
  params: SimulationParameters;
  onVehicleChange: <K extends keyof VehicleParameters>(
    alt: AlternativeId,
    key: K,
    value: number
  ) => void;
  activePriceWindow?: ActivePriceWindow | null;
  onApplyHistoricalPrices?: (resolution: HistoricalFuelPricesResolution) => void;
}

export const FuelParametersSection: React.FC<FuelParametersSectionProps> = ({
  params,
  onVehicleChange,
  activePriceWindow = null,
  onApplyHistoricalPrices,
}) => {
  let derivedBioConsumption = 0;
  try {
    derivedBioConsumption = resolveBiomethaneConsumption(params);
  } catch {
    derivedBioConsumption = 0;
  }

  const chargeEff = params.vehicles.eletrico.charging_efficiency?.value ?? 0.9;
  const chargeEffPct = Math.round(chargeEff * 100);
  const eletricoVal = params.vehicles.eletrico.consumption?.value ?? 0.8;
  const eletricoGridVal = eletricoVal * chargeEff;

  return (
    <div className="border-base-300/60 space-y-1.5 border-t pt-2">
      <HistoricalPricePicker
        activePriceWindow={activePriceWindow}
        onApplyHistoricalPrices={onApplyHistoricalPrices}
      />

      <div
        className="text-base-content/75 grid grid-cols-2 gap-1.5 px-1 text-[11px] font-semibold"
        aria-hidden="true"
      >
        <span>Preço de energia</span>
        <span>Rendimento</span>
      </div>

      <div className="space-y-1.5">
        {FUEL_ROWS.map((row) => {
          const vehicle = params.vehicles[row.alt];
          const priceObj = vehicle.energy_price;
          const consumptionObj = vehicle.consumption;
          const label =
            row.alt === 'diesel'
              ? getDieselLabel(params.general.biodiesel_blend.value)
              : row.label;

          const priceVal = priceObj.value;
          const priceOutOfRange =
            (priceObj.min !== undefined && priceVal < priceObj.min) ||
            (priceObj.max !== undefined && priceVal > priceObj.max);
          const priceStepDecimals = resolveStepDecimals(row.priceStep);

          const consumptionVal = consumptionObj?.value ?? 0;
          const consumptionOutOfRange =
            !row.derivedConsumption &&
            ((consumptionObj?.min !== undefined && consumptionVal < consumptionObj.min) ||
              (consumptionObj?.max !== undefined && consumptionVal > consumptionObj.max));
          const consumptionStepDecimals = resolveStepDecimals(row.consumptionStep);

          const isAnyOutOfRange = priceOutOfRange || consumptionOutOfRange;

          return (
            <div
              key={row.alt}
              className={`flex flex-col gap-1 rounded-lg border px-2 py-1.5 transition-colors ${
                isAnyOutOfRange
                  ? 'border-warning/50 bg-warning/10'
                  : 'border-base-300/60 bg-base-200/40 hover:bg-base-200/70'
              }`}
            >
              {/* Line 1: Fuel identity + inline helpers + aligned source chips */}
              <div className="grid grid-cols-2 items-center gap-1.5">
                <div className="flex min-w-0 items-center justify-between gap-1">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${row.dotColor}`}
                      aria-hidden="true"
                    />
                    <span className="text-base-content truncate text-xs font-medium">
                      {label}
                    </span>
                  </div>
                  <SourceRef
                    id={priceObj.source_id}
                    context={`Preço — ${label}`}
                    note={priceObj.notes}
                  />
                </div>

                <div className="flex min-w-0 items-center justify-end gap-1">
                  {row.derivedConsumption && (
                    <span
                      className="text-base-content/75 truncate text-[11px]"
                      title="Derivado automaticamente de GNV × (PCI_biometano / PCI_gnv)"
                    >
                      (via GNV)
                    </span>
                  )}

                  {row.alt === 'eletrico' && (
                    <span
                      className="text-base-content/75 truncate font-mono text-[11px]"
                      title={`Na tomada (η = ${chargeEffPct}%): ${formatNumber(eletricoGridVal, 2)} km/kWh`}
                    >
                      η{chargeEffPct}% · {formatNumber(eletricoGridVal, 2)}
                    </span>
                  )}

                  {!row.derivedConsumption && consumptionObj && (
                    <SourceRef
                      id={consumptionObj.source_id}
                      context={`Consumo — ${label}`}
                      note={consumptionObj.notes}
                    />
                  )}
                </div>
              </div>

              {/* Line 2: Price input (left) + Consumption input or derived value (right) */}
              <div className="grid grid-cols-2 gap-1.5">
                <div
                  className={`bg-base-100 flex min-w-0 items-center justify-between gap-1 rounded border px-1.5 py-0.5 ${
                    priceOutOfRange ? 'border-warning/60' : 'border-base-300'
                  }`}
                >
                  <span className="text-base-content/75 shrink-0 font-mono text-xs">
                    R$
                  </span>
                  <DecimalInput
                    step={row.priceStep}
                    min={0.01}
                    value={priceVal}
                    onChange={(val) => {
                      if (val > 0) {
                        onVehicleChange(row.alt, 'energy_price', val);
                      }
                    }}
                    className="text-base-content min-w-0 flex-1 bg-transparent text-right font-mono text-xs font-bold focus:outline-none"
                    aria-label={`Preço do ${label}`}
                  />
                  <span className="text-base-content/75 shrink-0 font-mono text-xs">
                    {row.priceUnitSuffix}
                  </span>
                </div>

                {row.derivedConsumption ? (
                  <div
                    className="bg-base-100/70 border-base-300/70 flex min-w-0 items-center justify-end gap-1 rounded border px-1.5 py-0.5"
                    title="Calculado automaticamente para preservar MJ/km do motor a gás"
                  >
                    <span className="text-base-content/85 font-mono text-xs font-semibold">
                      {formatNumber(derivedBioConsumption, 2)}
                    </span>
                    <span className="text-base-content/75 shrink-0 font-mono text-xs">
                      {row.consumptionUnit}
                    </span>
                  </div>
                ) : (
                  <div
                    className={`bg-base-100 flex min-w-0 items-center justify-between gap-1 rounded border px-1.5 py-0.5 ${
                      consumptionOutOfRange ? 'border-warning/60' : 'border-base-300'
                    }`}
                  >
                    <DecimalInput
                      step={row.consumptionStep}
                      min={0.05}
                      value={consumptionVal}
                      onChange={(val) => {
                        if (val > 0) {
                          onVehicleChange(row.alt, 'consumption', val);
                        }
                      }}
                      className="text-base-content min-w-0 flex-1 bg-transparent text-right font-mono text-xs font-bold focus:outline-none"
                      aria-label={`Consumo (${row.consumptionUnit}) — ${label}`}
                    />
                    <span className="text-base-content/75 shrink-0 font-mono text-xs">
                      {row.consumptionUnit}
                    </span>
                  </div>
                )}
              </div>

              {priceOutOfRange && (
                <div className="border-warning/30 text-warning flex items-center justify-between border-t pt-0.5 font-mono text-xs">
                  <span>Preço fora da ref. ANP/ANEEL</span>
                  <span>
                    [
                    {priceObj.min !== undefined
                      ? formatNumber(priceObj.min, priceStepDecimals)
                      : '—'}{' '}
                    –{' '}
                    {priceObj.max !== undefined
                      ? formatNumber(priceObj.max, priceStepDecimals)
                      : '—'}
                    ]
                  </span>
                </div>
              )}

              {consumptionOutOfRange && (
                <div className="border-warning/30 text-warning flex items-center justify-between border-t pt-0.5 font-mono text-xs">
                  <span>Consumo fora da ref.</span>
                  <span>
                    [
                    {consumptionObj?.min !== undefined
                      ? formatNumber(consumptionObj.min, consumptionStepDecimals)
                      : '—'}{' '}
                    –{' '}
                    {consumptionObj?.max !== undefined
                      ? formatNumber(consumptionObj.max, consumptionStepDecimals)
                      : '—'}
                    ]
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
