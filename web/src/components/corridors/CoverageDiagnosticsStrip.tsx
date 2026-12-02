import React from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { formatNumber } from '../../lib/utils/format';
import {
  DEFAULT_CORRIDOR_DETOUR_KM,
  OPERATIONAL_DESERT_MIN_GAP_KM,
  type CorridorCoverageStats,
} from '../../lib/utils/geo';

interface CoverageDiagnosticsStripProps {
  coverageStats: CorridorCoverageStats;
  corridorStationsCount: number;
  effectiveRadiusKm: number;
}

export const CoverageDiagnosticsStrip: React.FC<CoverageDiagnosticsStripProps> = ({
  coverageStats,
  corridorStationsCount,
  effectiveRadiusKm,
}) => {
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
            className={`h-full ${
              coverageStats.coveredPercent >= 90
                ? 'bg-success'
                : coverageStats.coveredPercent >= 60
                  ? 'bg-warning'
                  : 'bg-error'
            }`}
            style={{ width: `${Math.min(100, coverageStats.coveredPercent)}%` }}
          />
        </div>
      </div>

      <div
        className={`flex items-center gap-2.5 rounded-lg border p-3 ${
          coverageStats.hasOperationalDesert
            ? 'border-error/35 bg-error/10 text-error'
            : 'border-success/35 bg-success/10 text-success'
        }`}
      >
        {coverageStats.hasOperationalDesert ? (
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
        ) : (
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
        )}
        <div>
          <span className="block text-[11px] font-bold tracking-wider uppercase">
            {coverageStats.hasOperationalDesert
              ? `Deserto (≥${OPERATIONAL_DESERT_MIN_GAP_KM} km)`
              : 'Cobertura Contínua'}
          </span>
          <span className="font-mono text-xs font-semibold">
            {coverageStats.hasOperationalDesert
              ? `Vão máx.: ~${formatNumber(coverageStats.maxUncoveredSpanKm, 0)} km`
              : 'Sem vãos descobertos'}
          </span>
        </div>
      </div>
    </div>
  );
};
