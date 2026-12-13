import React, { useMemo } from 'react';
import {
  calculateCrankshaftMetrics,
  calculateGlobalGridWtw,
  REFERENCE_DIESEL_THERMAL_EFFICIENCY,
} from '../../lib/calc';
import { GLOBAL_BENCHMARKS_DATA } from '../../lib/data/benchmarks';
import { DEFAULT_PARAMETERS } from '../../lib/data/parameters';
import { useSharedSimulationParams } from '../../lib/calc/paramsStore';
import { getDieselLabel } from '../../lib/theme/fuels';
import type { GlobalBenchmarksCatalog, RegionBenchmark } from '../../lib/types/catalogs';
import type { SimulationParameters } from '../../lib/types/parameters';
import { withErrorBoundary } from '../common/ErrorBoundary';
import { CrankshaftCostGrid } from './CrankshaftCostGrid';
import { GlobalKpiStrip } from './GlobalKpiStrip';
import { GlobalMethodologyNotes } from './GlobalMethodologyNotes';
import { GlobalWtwBars } from './GlobalWtwBars';
import { RegionalMatrixTable } from './RegionalMatrixTable';

interface GlobalBenchmarkDashboardProps {
  benchmarksData?: GlobalBenchmarksCatalog;
  parameters?: SimulationParameters;
}

const GlobalBenchmarkDashboardContent: React.FC<GlobalBenchmarkDashboardProps> = ({
  benchmarksData = GLOBAL_BENCHMARKS_DATA,
  parameters = DEFAULT_PARAMETERS,
}) => {
  const liveParameters = useSharedSimulationParams(parameters);
  const { regions } = benchmarksData;
  const regionKeys: (keyof typeof regions)[] = [
    'brasil',
    'uniao_europeia',
    'estados_unidos',
    'china',
  ];
  const regionList = regionKeys
    .map((k) => regions[k])
    .filter(Boolean) as RegionBenchmark[];

  const br = regions.brasil ?? regionList[0];
  const foreignRegions = regionList.filter((r) => r.code !== 'BR');
  const foreignShares = foreignRegions.map((r) => r.renewable_grid_share_percent);
  const foreignMinRenewablePct =
    foreignShares.length > 0 ? Math.min(...foreignShares) : 0;
  const foreignMaxRenewablePct =
    foreignShares.length > 0 ? Math.max(...foreignShares) : 0;

  const { crankshaftMetrics, wtwComparison, calcError } = useMemo(() => {
    if (!br) {
      return {
        crankshaftMetrics: null,
        wtwComparison: null,
        calcError: 'Catálogo de regiões indisponível.',
      };
    }
    try {
      return {
        crankshaftMetrics: calculateCrankshaftMetrics(liveParameters),
        wtwComparison: calculateGlobalGridWtw(regions, liveParameters),
        calcError: null as string | null,
      };
    } catch (err: unknown) {
      return {
        crankshaftMetrics: null,
        wtwComparison: null,
        calcError:
          err instanceof Error
            ? err.message
            : 'Erro ao calcular métricas para comparação global.',
      };
    }
  }, [br, liveParameters, regions]);

  if (!br || calcError || !crankshaftMetrics || !wtwComparison) {
    return (
      <div role="alert" className="alert alert-error rounded-xl text-xs">
        <span className="font-bold">Erro no benchmark global:</span>
        <span>{calcError ?? 'Parâmetros inválidos para comparação global.'}</span>
      </div>
    );
  }

  const {
    dieselPriceBrl,
    bioPriceBrl,
    elecPriceBrl,
    payloadPenaltyAbsKg,
    bioImpliedEfficiency,
    elecGridToShaftEff,
    dieselMwhEq,
    bioMwhEq,
    elecMwhEq,
    cheapestBrId,
    cheapestBrMwhEq,
  } = crankshaftMetrics;
  const dieselLabel = getDieselLabel(liveParameters.general.biodiesel_blend.value);

  return (
    <div className="space-y-5">
      <GlobalKpiStrip
        brRenewableSharePct={br.renewable_grid_share_percent}
        brGridReferenceYear={br.grid_reference_year}
        foreignMinRenewablePct={foreignMinRenewablePct}
        foreignMaxRenewablePct={foreignMaxRenewablePct}
        bioWtWCnpe={liveParameters.vehicles.biometano.carbon_intensity?.value ?? 8.55}
        cheapestBrId={cheapestBrId}
        cheapestBrMwhEq={cheapestBrMwhEq}
        dieselLabel={dieselLabel}
      />

      <RegionalMatrixTable
        regionList={regionList}
        payloadPenaltyAbsKg={payloadPenaltyAbsKg}
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <GlobalWtwBars comparison={wtwComparison} dieselLabel={dieselLabel} />

        <CrankshaftCostGrid
          dieselThermalEfficiency={REFERENCE_DIESEL_THERMAL_EFFICIENCY}
          bioImpliedEfficiency={bioImpliedEfficiency}
          elecGridToShaftEff={elecGridToShaftEff}
          elecMwhEq={elecMwhEq}
          bioMwhEq={bioMwhEq}
          dieselMwhEq={dieselMwhEq}
          elecPriceBrl={elecPriceBrl}
          bioPriceBrl={bioPriceBrl}
          dieselPriceBrl={dieselPriceBrl}
          cheapestBrId={cheapestBrId}
          dieselLabel={dieselLabel}
        />
      </div>

      <GlobalMethodologyNotes
        benchmarkSourceIds={benchmarksData.source_ids}
        parameters={liveParameters}
        dieselThermalEfficiency={REFERENCE_DIESEL_THERMAL_EFFICIENCY}
        bioImpliedEfficiency={bioImpliedEfficiency}
        elecGridToShaftEff={elecGridToShaftEff}
      />
    </div>
  );
};

export const GlobalBenchmarkDashboard = withErrorBoundary(
  GlobalBenchmarkDashboardContent,
  'Contexto Internacional'
);
