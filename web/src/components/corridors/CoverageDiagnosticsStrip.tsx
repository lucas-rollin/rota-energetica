import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { formatNumber } from '../../lib/utils/format';
import {
  DEFAULT_CORRIDOR_DETOUR_KM,
  OPERATIONAL_DESERT_MIN_GAP_KM,
  type CorridorCoverageStats,
  type CorridorCoverageTier,
} from '../../lib/utils/geo';

interface CoverageDiagnosticsStripProps {
  coverageStats: CorridorCoverageStats;
  corridorStationsCount: number;
  effectiveRadiusKm: number;
}

const TIER_STYLES: Record<
  CorridorCoverageTier,
  {
    barClass: string;
    cardClass: string;
    Icon: typeof CheckCircle2;
  }
> = {
  continuous: {
    barClass: 'bg-success',
    cardClass: 'border-success/35 bg-success/10 text-success',
    Icon: CheckCircle2,
  },
  partial: {
    barClass: 'bg-warning',
    cardClass: 'border-warning/40 bg-warning/10 text-warning',
    Icon: AlertCircle,
  },
  desert: {
    barClass: 'bg-error',
    cardClass: 'border-error/35 bg-error/10 text-error',
    Icon: AlertTriangle,
  },
};

export const CoverageDiagnosticsStrip: React.FC<CoverageDiagnosticsStripProps> = ({
  coverageStats,
  corridorStationsCount,
  effectiveRadiusKm,
}) => {
  const { coverageTier, maxUncoveredSpanKm } = coverageStats;
  const { barClass, cardClass, Icon } = TIER_STYLES[coverageTier];

  const statusHeading =
    coverageTier === 'desert'
      ? `Deserto (≥${OPERATIONAL_DESERT_MIN_GAP_KM} km)`
      : coverageTier === 'partial'
        ? `Lacuna Parcial (<${OPERATIONAL_DESERT_MIN_GAP_KM} km)`
        : 'Cobertura Contínua';

  const statusDetail =
    coverageTier === 'continuous'
      ? maxUncoveredSpanKm > 0
        ? `Vão residual: ~${formatNumber(maxUncoveredSpanKm, 0)} km`
        : 'Sem vãos descobertos'
      : `Vão máx.: ~${formatNumber(maxUncoveredSpanKm, 0)} km`;

  return (
    <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-3">
      <div className="bg-base-200/45 border-base-300/60 flex items-center justify-between rounded-lg border p-3">
        <div>
          <span className="text-base-content/65 block text-[11px]">
            Hubs na Rota (≤{DEFAULT_CORRIDOR_DETOUR_KM} km)
          </span>
          <span className="text-base-content font-mono text-sm font-bold">
            {coverageStats.onRouteStationsCount} elegíveis{' '}
            <span className="text-base-content/60 font-sans text-[11px] font-normal">
              ({corridorStationsCount} no eixo)
            </span>
          </span>
        </div>
        <span className="text-base-content/70 font-mono text-[11px]">
          R: {formatNumber(effectiveRadiusKm, 0)} km
        </span>
      </div>

      <div className="bg-base-200/45 border-base-300/60 flex items-center justify-between rounded-lg border p-3">
        <div>
          <span className="text-base-content/65 block text-[11px]">
            Cobertura no Traçado
          </span>
          <span className="text-base-content font-mono text-sm font-bold">
            {formatNumber(coverageStats.coveredPercent, 0)}%
          </span>
        </div>
        <div className="bg-base-300 h-2 w-20 overflow-hidden rounded-full">
          <div
            className={`h-full ${barClass}`}
            style={{ width: `${Math.min(100, coverageStats.coveredPercent)}%` }}
          />
        </div>
      </div>

      <div className={`flex items-center gap-2.5 rounded-lg border p-3 ${cardClass}`}>
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <div>
          <span className="block text-[11px] font-bold tracking-wider uppercase">
            {statusHeading}
          </span>
          <span className="font-mono text-xs font-semibold">{statusDetail}</span>
        </div>
      </div>
    </div>
  );
};
