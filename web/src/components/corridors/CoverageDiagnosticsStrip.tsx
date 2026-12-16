import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { formatNumber } from '../../lib/utils/format';
import {
  DEFAULT_CORRIDOR_DETOUR_KM,
  OPERATIONAL_DESERT_MAX_COVERED_PERCENT,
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
  edge_gap: {
    barClass: 'bg-warning',
    cardClass: 'border-warning/40 bg-warning/10 text-warning',
    Icon: AlertCircle,
  },
  interior_gap: {
    barClass: 'bg-warning',
    cardClass: 'border-warning/40 bg-warning/10 text-warning',
    Icon: AlertTriangle,
  },
  desert: {
    barClass: 'bg-error',
    cardClass: 'border-error/35 bg-error/10 text-error',
    Icon: AlertTriangle,
  },
};

const formatCoveragePercent = (
  coveredPercent: number,
  coverageTier: CorridorCoverageTier
): string => {
  // Avoid rounding 99.5%–99.9% up to "100%" when uncovered points remain
  if (coverageTier !== 'continuous' && coveredPercent > 99) {
    return formatNumber(coveredPercent, 1);
  }
  return formatNumber(coveredPercent, 0);
};

export const CoverageDiagnosticsStrip: React.FC<CoverageDiagnosticsStripProps> = ({
  coverageStats,
  corridorStationsCount,
  effectiveRadiusKm,
}) => {
  const { coverageTier, coveredPercent, maxUncoveredSpanKm } = coverageStats;
  const { barClass, cardClass, Icon } = TIER_STYLES[coverageTier];

  const statusHeading =
    coverageTier === 'desert'
      ? `Deserto (<${OPERATIONAL_DESERT_MAX_COVERED_PERCENT}%)`
      : coverageTier === 'interior_gap'
        ? 'Descontinuidade no Traçado'
        : coverageTier === 'edge_gap'
          ? 'Lacuna nas Extremidades'
          : 'Cobertura Contínua';

  const statusDetail =
    coverageTier === 'continuous'
      ? '100% do traçado coberto'
      : coveredPercent === 0
        ? 'Sem cobertura no traçado'
        : `Vão máx.: ~${formatNumber(maxUncoveredSpanKm, 0)} km`;

  return (
    <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-3">
      <div className="bg-base-200/45 border-base-300/60 flex items-center justify-between rounded-lg border p-3">
        <div>
          <span className="text-base-content/75 block text-xs">
            Hubs na Rota (≤{DEFAULT_CORRIDOR_DETOUR_KM} km)
          </span>
          <span className="text-base-content font-mono text-sm font-bold">
            {coverageStats.onRouteStationsCount} elegíveis{' '}
            <span className="text-base-content/75 font-sans text-xs font-normal">
              ({corridorStationsCount} no eixo)
            </span>
          </span>
        </div>
        <div className="text-right font-mono text-xs">
          <span className="text-base-content/75 block">
            R: {formatNumber(effectiveRadiusKm, 0)} km
          </span>
          <span className="text-base-content/75 block">
            Salto ≤ {formatNumber(effectiveRadiusKm * 2, 0)} km
          </span>
        </div>
      </div>

      <div className="bg-base-200/45 border-base-300/60 flex items-center justify-between rounded-lg border p-3">
        <div>
          <span className="text-base-content/75 block text-xs">Cobertura no Traçado</span>
          <span className="text-base-content font-mono text-sm font-bold">
            {formatCoveragePercent(coveredPercent, coverageTier)}%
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
          <span className="block text-xs font-bold tracking-wider uppercase">
            {statusHeading}
          </span>
          <span className="font-mono text-xs font-semibold">{statusDetail}</span>
        </div>
      </div>
    </div>
  );
};
