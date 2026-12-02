import React from 'react';
import { DollarSign, Globe, Leaf, Zap } from 'lucide-react';
import { FUEL_THEME } from '../../lib/theme/fuels';
import { formatNumber } from '../../lib/utils/format';

interface GlobalKpiStripProps {
  brRenewableSharePct: number;
  foreignMinRenewablePct: number;
  foreignMaxRenewablePct: number;
  bioWtWCnpe: number;
  bioVinasseTkm: number;
  cheapestBrIsElec: boolean;
  cheapestBrMwhEq: number;
  brCapexSubsidyUsd: number;
}

export const GlobalKpiStrip: React.FC<GlobalKpiStripProps> = ({
  brRenewableSharePct,
  foreignMinRenewablePct,
  foreignMaxRenewablePct,
  bioWtWCnpe,
  bioVinasseTkm,
  cheapestBrIsElec,
  cheapestBrMwhEq,
  brCapexSubsidyUsd,
}) => {
  const cheapestFuelTheme = cheapestBrIsElec ? FUEL_THEME.eletrico : FUEL_THEME.biometano;

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <div className="bg-base-100 border-base-300/70 rounded-xl border p-3.5">
        <div className="text-base-content/70 mb-1 flex items-center gap-1.5 text-[11px] font-bold tracking-wider uppercase">
          <Leaf className="text-primary h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Matriz Elétrica BR</span>
        </div>
        <div className="text-base-content font-mono text-2xl font-black">
          {formatNumber(brRenewableSharePct, 1)}%
        </div>
        <p className="text-base-content/65 mt-0.5 text-[11px]">
          Renovável vs. {formatNumber(foreignMinRenewablePct, 0)}–
          {formatNumber(foreignMaxRenewablePct, 0)}% exterior
        </p>
      </div>

      <div className="bg-base-100 border-base-300/70 rounded-xl border p-3.5">
        <div className="text-base-content/70 mb-1 flex items-center gap-1.5 text-[11px] font-bold tracking-wider uppercase">
          <Globe
            className={`h-3.5 w-3.5 shrink-0 ${FUEL_THEME.biometano.iconClass}`}
            aria-hidden="true"
          />
          <span>WtW Biometano</span>
        </div>
        <div
          className={`font-mono text-2xl font-black ${FUEL_THEME.biometano.textClass}`}
        >
          {formatNumber(bioWtWCnpe, 2)}{' '}
          <span className="text-base-content/65 text-xs font-normal">g/MJ</span>
        </div>
        <p className="text-base-content/65 mt-0.5 text-[11px]">
          CNPE 4/2026 (vinhaça: {formatNumber(bioVinasseTkm, 1)} g/t·km)
        </p>
      </div>

      <div className="bg-base-100 border-base-300/70 rounded-xl border p-3.5">
        <div className="text-base-content/70 mb-1 flex items-center gap-1.5 text-[11px] font-bold tracking-wider uppercase">
          <Zap
            className={`h-3.5 w-3.5 shrink-0 ${cheapestFuelTheme.iconClass}`}
            aria-hidden="true"
          />
          <span>Menor Custo Eixo BR</span>
        </div>
        <div className={`font-mono text-2xl font-black ${cheapestFuelTheme.textClass}`}>
          R$ {formatNumber(cheapestBrMwhEq, 0)}{' '}
          <span className="text-base-content/65 text-xs font-normal">/MWh-eq</span>
        </div>
        <p className="text-base-content/65 mt-0.5 text-[11px]">
          {cheapestBrIsElec ? 'Eletricidade A4 (pátio)' : 'Biometano Brasil'}
        </p>
      </div>

      <div className="bg-base-100 border-base-300/70 rounded-xl border p-3.5">
        <div className="text-base-content/70 mb-1 flex items-center gap-1.5 text-[11px] font-bold tracking-wider uppercase">
          <DollarSign
            className="text-base-content/60 h-3.5 w-3.5 shrink-0"
            aria-hidden="true"
          />
          <span>Subsídio CAPEX BR</span>
        </div>
        <div className="text-base-content font-mono text-2xl font-black">
          US$ {formatNumber(brCapexSubsidyUsd, 0)}
        </div>
        <p className="text-base-content/65 mt-0.5 text-[11px]">
          Sem aporte direto a fundo perdido
        </p>
      </div>
    </div>
  );
};
