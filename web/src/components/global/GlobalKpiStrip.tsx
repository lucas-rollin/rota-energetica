import React from 'react';
import { Banknote, Globe, Leaf, Zap } from 'lucide-react';
import type { CrankshaftBrId } from '../../lib/calc/crankshaft';
import { FUEL_THEME } from '../../lib/theme/fuels';
import { formatNumber } from '../../lib/utils/format';

interface GlobalKpiStripProps {
  brRenewableSharePct: number;
  brGridReferenceYear: number;
  foreignMinRenewablePct: number;
  foreignMaxRenewablePct: number;
  bioWtWCnpe: number;
  cheapestBrId: CrankshaftBrId;
  cheapestBrMwhEq: number;
  dieselLabel?: string;
}

export const GlobalKpiStrip: React.FC<GlobalKpiStripProps> = ({
  brRenewableSharePct,
  brGridReferenceYear,
  foreignMinRenewablePct,
  foreignMaxRenewablePct,
  bioWtWCnpe,
  cheapestBrId,
  cheapestBrMwhEq,
  dieselLabel = FUEL_THEME.diesel.label,
}) => {
  const cheapestFuelTheme = FUEL_THEME[cheapestBrId];
  const cheapestFuelSubtitle =
    cheapestBrId === 'eletrico'
      ? 'Eletricidade A4 (pátio)'
      : cheapestBrId === 'biometano'
        ? 'Biometano Brasil'
        : dieselLabel;

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <div className="bg-base-100 border-base-300/70 rounded-xl border p-3.5">
        <div className="text-base-content/75 mb-1 flex items-center gap-1.5 text-xs font-bold tracking-wider uppercase">
          <Leaf className="text-primary h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Matriz Elétrica BR</span>
        </div>
        <div className="text-base-content font-mono text-2xl font-black">
          {formatNumber(brRenewableSharePct, 1)}%
        </div>
        <p className="text-base-content/75 mt-0.5 text-xs">
          Renovável ({brGridReferenceYear}) vs. {formatNumber(foreignMinRenewablePct, 0)}–
          {formatNumber(foreignMaxRenewablePct, 0)}% exterior
        </p>
      </div>

      <div className="bg-base-100 border-base-300/70 rounded-xl border p-3.5">
        <div className="text-base-content/75 mb-1 flex items-center gap-1.5 text-xs font-bold tracking-wider uppercase">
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
          <span className="text-base-content/70 text-xs font-normal">gCO₂eq/MJ</span>
        </div>
        <p className="text-base-content/75 mt-0.5 text-xs">
          Fator regulatório CNPE nº 4/2026 (fronteira WtW)
        </p>
      </div>

      <div className="bg-base-100 border-base-300/70 rounded-xl border p-3.5">
        <div className="text-base-content/75 mb-1 flex items-center gap-1.5 text-xs font-bold tracking-wider uppercase">
          <Zap
            className={`h-3.5 w-3.5 shrink-0 ${cheapestFuelTheme.iconClass}`}
            aria-hidden="true"
          />
          <span>Menor Custo Eixo BR</span>
        </div>
        <div className={`font-mono text-2xl font-black ${cheapestFuelTheme.textClass}`}>
          R$ {formatNumber(cheapestBrMwhEq, 0)}{' '}
          <span className="text-base-content/70 text-xs font-normal">/MWh-eq</span>
        </div>
        <p className="text-base-content/75 mt-0.5 text-xs">{cheapestFuelSubtitle}</p>
      </div>

      <div className="bg-base-100 border-base-300/70 rounded-xl border p-3.5">
        <div className="text-base-content/75 mb-1 flex items-center gap-1.5 text-xs font-bold tracking-wider uppercase">
          <Banknote
            className="text-base-content/75 h-3.5 w-3.5 shrink-0"
            aria-hidden="true"
          />
          <span>Subsídio CAPEX BR</span>
        </div>
        <div className="text-base-content font-mono text-2xl font-black">R$ 0</div>
        <p className="text-base-content/75 mt-0.5 text-xs">
          Sem subsídio direto (BNDES Finame)
        </p>
      </div>
    </div>
  );
};
