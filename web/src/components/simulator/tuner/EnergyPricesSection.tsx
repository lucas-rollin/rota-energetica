import React from 'react';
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

const FUEL_PRICE_ROWS: {
  alt: AlternativeId;
  label: string;
  unit: string;
  dotColor: string;
  step: number;
}[] = [
  {
    alt: 'diesel',
    label: FUEL_THEME.diesel.label,
    unit: 'R$/L',
    dotColor: FUEL_THEME.diesel.dotClass,
    step: 0.05,
  },
  {
    alt: 'biometano',
    label: 'Biometano',
    unit: 'R$/m³',
    dotColor: FUEL_THEME.biometano.dotClass,
    step: 0.05,
  },
  {
    alt: 'eletrico',
    label: 'Energia Elétrica',
    unit: 'R$/kWh',
    dotColor: FUEL_THEME.eletrico.dotClass,
    step: 0.02,
  },
  {
    alt: 'gnv',
    label: 'GNV',
    unit: 'R$/m³',
    dotColor: FUEL_THEME.gnv.dotClass,
    step: 0.05,
  },
];

interface EnergyPricesSectionProps {
  params: SimulationParameters;
  onVehicleChange: <K extends keyof VehicleParameters>(
    alt: AlternativeId,
    key: K,
    value: number
  ) => void;
  activePriceWindow?: ActivePriceWindow | null;
  onApplyHistoricalPrices?: (resolution: HistoricalFuelPricesResolution) => void;
}

export const EnergyPricesSection: React.FC<EnergyPricesSectionProps> = ({
  params,
  onVehicleChange,
  activePriceWindow = null,
  onApplyHistoricalPrices,
}) => {
  return (
    <div className="border-base-300/60 space-y-2 border-t pt-2">
      <HistoricalPricePicker
        activePriceWindow={activePriceWindow}
        onApplyHistoricalPrices={onApplyHistoricalPrices}
      />

      <div className="space-y-1.5">
        {FUEL_PRICE_ROWS.map((fuel) => {
          const priceObj = params.vehicles[fuel.alt].energy_price;
          const currentVal = priceObj.value;
          const label =
            fuel.alt === 'diesel'
              ? getDieselLabel(params.general.biodiesel_blend.value)
              : fuel.label;
          const minVal = priceObj.min;
          const maxVal = priceObj.max;
          const isOutOfRange =
            (minVal !== undefined && currentVal < minVal) ||
            (maxVal !== undefined && currentVal > maxVal);

          const stepDecimals = resolveStepDecimals(fuel.step);

          return (
            <div
              key={fuel.alt}
              className={`flex flex-col gap-1 rounded-lg border px-2.5 py-1.5 transition-colors ${
                isOutOfRange
                  ? 'border-warning/50 bg-warning/10'
                  : 'border-base-300/60 bg-base-200/40 hover:bg-base-200/70'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${fuel.dotColor}`} />
                  <span className="text-base-content truncate text-xs font-medium">
                    {label}
                  </span>
                  <SourceRef id={priceObj.source_id} context={label} />
                </div>

                <div className="bg-base-100 border-base-300 flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5">
                  <span className="text-base-content/75 font-mono text-xs">R$</span>
                  <DecimalInput
                    step={fuel.step}
                    min={0.01}
                    value={currentVal}
                    onChange={(val) => {
                      if (val > 0) {
                        onVehicleChange(fuel.alt, 'energy_price', val);
                      }
                    }}
                    className="text-base-content w-16 bg-transparent text-right font-mono text-xs font-bold focus:outline-none"
                    aria-label={`Preço do ${label}`}
                  />
                  <span className="text-base-content/75 font-mono text-xs">
                    {fuel.unit.replace('R$', '')}
                  </span>
                </div>
              </div>

              {isOutOfRange && (
                <div className="border-warning/30 text-warning flex items-center justify-between border-t pt-0.5 font-mono text-xs">
                  <span>Fora da ref. ANP/ANEEL</span>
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
