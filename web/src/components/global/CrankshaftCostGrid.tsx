import React from 'react';
import type { CrankshaftBrId } from '../../lib/calc/crankshaft';
import { FUEL_THEME } from '../../lib/theme/fuels';
import { formatNumber } from '../../lib/utils/format';

interface CrankshaftCostGridProps {
  dieselThermalEfficiency: number;
  bioImpliedEfficiency: number;
  elecGridToShaftEff: number;
  elecMwhEq: number;
  bioMwhEq: number;
  dieselMwhEq: number;
  elecPriceBrl: number;
  bioPriceBrl: number;
  dieselPriceBrl: number;
  cheapestBrId: CrankshaftBrId;
  dieselLabel?: string;
}

export const CrankshaftCostGrid: React.FC<CrankshaftCostGridProps> = ({
  dieselThermalEfficiency,
  bioImpliedEfficiency,
  elecGridToShaftEff,
  elecMwhEq,
  bioMwhEq,
  dieselMwhEq,
  elecPriceBrl,
  bioPriceBrl,
  dieselPriceBrl,
  cheapestBrId,
  dieselLabel = FUEL_THEME.diesel.label,
}) => {
  return (
    <div className="bg-base-100 border-base-300/70 flex flex-col justify-between rounded-xl border p-4 lg:col-span-5">
      <div>
        <h3 className="text-base-content text-sm font-bold">
          Custo no Virabrequim Brasil (R$/MWh-eq)
        </h3>
        <p className="text-base-content/75 mt-0.5 mb-3 text-xs">
          Eficiência: Diesel {formatNumber(dieselThermalEfficiency * 100, 0)}% · Otto gás{' '}
          {formatNumber(bioImpliedEfficiency * 100, 0)}% · BEV{' '}
          {formatNumber(elecGridToShaftEff * 100, 0)}%
        </p>

        <div className="grid grid-cols-1 gap-2.5">
          <div
            className={`rounded-lg border p-3 ${FUEL_THEME.eletrico.surfaceCardClass}`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className={`text-xs font-bold ${FUEL_THEME.eletrico.textClass}`}>
                🇧🇷 Eletricidade A4 (pátio multi-frota)
              </span>
              {cheapestBrId === 'eletrico' && (
                <span className="badge badge-sm badge-success">Menor BR</span>
              )}
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span
                className={`font-mono text-lg font-black ${FUEL_THEME.eletrico.textClass}`}
              >
                R$ {formatNumber(elecMwhEq, 0)}
              </span>
              <span className="text-base-content/75 text-xs">
                R$ {formatNumber(elecPriceBrl, 2)}/kWh
              </span>
            </div>
          </div>

          <div
            className={`rounded-lg border p-3 ${FUEL_THEME.biometano.surfaceCardClass}`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className={`text-xs font-bold ${FUEL_THEME.biometano.textClass}`}>
                🇧🇷 Biometano BR
              </span>
              {cheapestBrId === 'biometano' && (
                <span className="badge badge-sm badge-success">Menor BR</span>
              )}
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span
                className={`font-mono text-lg font-black ${FUEL_THEME.biometano.textClass}`}
              >
                R$ {formatNumber(bioMwhEq, 0)}
              </span>
              <span className="text-base-content/75 text-xs">
                R$ {formatNumber(bioPriceBrl, 2)}/m³
              </span>
            </div>
          </div>

          <div className={`rounded-lg border p-3 ${FUEL_THEME.diesel.surfaceCardClass}`}>
            <div className="flex items-center justify-between gap-1">
              <span className={`text-xs font-bold ${FUEL_THEME.diesel.textClass}`}>
                🇧🇷 {dieselLabel}
              </span>
              {cheapestBrId === 'diesel' && (
                <span className="badge badge-sm badge-success">Menor BR</span>
              )}
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span
                className={`font-mono text-lg font-black ${FUEL_THEME.diesel.textClass}`}
              >
                R$ {formatNumber(dieselMwhEq, 0)}
              </span>
              <span className="text-base-content/75 text-xs">
                R$ {formatNumber(dieselPriceBrl, 2)}/L
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
