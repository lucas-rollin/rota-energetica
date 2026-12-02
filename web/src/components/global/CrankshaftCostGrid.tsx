import React from 'react';
import { FUEL_THEME } from '../../lib/theme/fuels';
import { formatNumber } from '../../lib/utils/format';

interface CrankshaftCostGridProps {
  dieselThermalEfficiency: number;
  bioImpliedEfficiency: number;
  elecGridToShaftEff: number;
  elecMwhEq: number;
  bioMwhEq: number;
  dieselMwhEq: number;
  euHpcMwhEq: number;
  elecPriceBrl: number;
  bioPriceBrl: number;
  dieselPriceBrl: number;
  euElecPriceUsd: number;
  cheapestBrIsElec: boolean;
}

export const CrankshaftCostGrid: React.FC<CrankshaftCostGridProps> = ({
  dieselThermalEfficiency,
  bioImpliedEfficiency,
  elecGridToShaftEff,
  elecMwhEq,
  bioMwhEq,
  dieselMwhEq,
  euHpcMwhEq,
  elecPriceBrl,
  bioPriceBrl,
  dieselPriceBrl,
  euElecPriceUsd,
  cheapestBrIsElec,
}) => {
  return (
    <div className="bg-base-100 border-base-300/70 flex flex-col justify-between rounded-xl border p-4 lg:col-span-5">
      <div>
        <h3 className="text-base-content text-sm font-bold">
          Custo no Virabrequim (R$/MWh-eq)
        </h3>
        <p className="text-base-content/65 mt-0.5 mb-3 text-[11px]">
          Eficiência: Diesel {formatNumber(dieselThermalEfficiency * 100, 0)}% · Otto gás{' '}
          {formatNumber(bioImpliedEfficiency * 100, 0)}% · BEV{' '}
          {formatNumber(elecGridToShaftEff * 100, 0)}%
        </p>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div
            className={`rounded-lg border p-3 ${FUEL_THEME.eletrico.surfaceCardClass}`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className={`text-xs font-bold ${FUEL_THEME.eletrico.textClass}`}>
                🇧🇷 Eletricidade A4
              </span>
              {cheapestBrIsElec && (
                <span className="badge badge-xs badge-success">Menor BR</span>
              )}
            </div>
            <div
              className={`mt-1.5 font-mono text-lg font-black ${FUEL_THEME.eletrico.textClass}`}
            >
              R$ {formatNumber(elecMwhEq, 0)}
            </div>
            <span className="text-base-content/65 text-[11px]">
              R$ {formatNumber(elecPriceBrl, 2)}/kWh
            </span>
          </div>

          <div
            className={`rounded-lg border p-3 ${FUEL_THEME.biometano.surfaceCardClass}`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className={`text-xs font-bold ${FUEL_THEME.biometano.textClass}`}>
                🇧🇷 Biometano BR
              </span>
              {!cheapestBrIsElec && (
                <span className="badge badge-xs badge-success">Menor BR</span>
              )}
            </div>
            <div
              className={`mt-1.5 font-mono text-lg font-black ${FUEL_THEME.biometano.textClass}`}
            >
              R$ {formatNumber(bioMwhEq, 0)}
            </div>
            <span className="text-base-content/65 text-[11px]">
              R$ {formatNumber(bioPriceBrl, 2)}/m³
            </span>
          </div>

          <div className={`rounded-lg border p-3 ${FUEL_THEME.diesel.surfaceCardClass}`}>
            <span className={`text-xs font-bold ${FUEL_THEME.diesel.textClass}`}>
              🇧🇷 Diesel B15
            </span>
            <div
              className={`mt-1.5 font-mono text-lg font-black ${FUEL_THEME.diesel.textClass}`}
            >
              R$ {formatNumber(dieselMwhEq, 0)}
            </div>
            <span className="text-base-content/65 text-[11px]">
              R$ {formatNumber(dieselPriceBrl, 2)}/L
            </span>
          </div>

          <div className="bg-base-200/50 border-base-300/70 rounded-lg border p-3">
            <span className="text-base-content text-xs font-bold">🇪🇺 Europa MCS</span>
            <div className="text-base-content mt-1.5 font-mono text-lg font-black">
              R$ {formatNumber(euHpcMwhEq, 0)}
            </div>
            <span className="text-base-content/65 text-[11px]">
              US$ {formatNumber(euElecPriceUsd, 2)}/kWh
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
