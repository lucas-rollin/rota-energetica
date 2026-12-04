import React from 'react';
import {
  calculateCrankshaftMetrics,
  REFERENCE_DIESEL_THERMAL_EFFICIENCY,
} from '../../lib/calc/crankshaft';
import { useSharedSimulationParams } from '../../lib/calc/paramsStore';
import type { GlobalBenchmarksCatalog, RegionBenchmark } from '../../lib/types/catalogs';
import type { SimulationParameters } from '../../lib/types/parameters';
import { TransparencyDisclaimer } from '../common/TransparencyDisclaimer';
import { CrankshaftCostGrid } from './CrankshaftCostGrid';
import { GlobalKpiStrip } from './GlobalKpiStrip';
import { GlobalMethodologyNotes } from './GlobalMethodologyNotes';
import { GlobalWtwBars } from './GlobalWtwBars';
import { RegionalMatrixTable } from './RegionalMatrixTable';

interface GlobalBenchmarkDashboardProps {
  benchmarksData: GlobalBenchmarksCatalog;
  parameters: SimulationParameters;
  showDisclaimer?: boolean;
}

export const GlobalBenchmarkDashboard: React.FC<GlobalBenchmarkDashboardProps> = ({
  benchmarksData,
  parameters,
  showDisclaimer = true,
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

  const br = regions.brasil;
  const foreignRegions = regionList.filter((r) => r.code !== 'BR');
  const foreignMinRenewablePct = Math.min(
    ...foreignRegions.map((r) => r.renewable_grid_share_percent)
  );
  const foreignMaxRenewablePct = Math.max(
    ...foreignRegions.map((r) => r.renewable_grid_share_percent)
  );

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
    cheapestBrIsElec,
    cheapestBrMwhEq,
  } = calculateCrankshaftMetrics(liveParameters);

  return (
    <div className="space-y-5">
      <GlobalKpiStrip
        brRenewableSharePct={br.renewable_grid_share_percent}
        foreignMinRenewablePct={foreignMinRenewablePct}
        foreignMaxRenewablePct={foreignMaxRenewablePct}
        bioWtWCnpe={liveParameters.vehicles.biometano.carbon_intensity?.value ?? 8.55}
        bioVinasseTkm={br.wtw_emissions_g_co2eq_tkm.biomethane_vinasse}
        cheapestBrIsElec={cheapestBrIsElec}
        cheapestBrMwhEq={cheapestBrMwhEq}
        brCapexSubsidyUsd={br.capex_subsidy_max_usd}
      />

      <RegionalMatrixTable
        regionList={regionList}
        dieselPriceBrl={dieselPriceBrl}
        elecPriceBrl={elecPriceBrl}
        payloadPenaltyAbsKg={payloadPenaltyAbsKg}
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <GlobalWtwBars regions={regions} />

        <CrankshaftCostGrid
          dieselThermalEfficiency={REFERENCE_DIESEL_THERMAL_EFFICIENCY}
          bioImpliedEfficiency={bioImpliedEfficiency}
          elecGridToShaftEff={elecGridToShaftEff}
          elecMwhEq={elecMwhEq}
          bioMwhEq={bioMwhEq}
          dieselMwhEq={dieselMwhEq}
          euHpcMwhEq={
            regions.uniao_europeia.energy_cost_levelized_mwh_eq.hpc_electricity ?? 0
          }
          elecPriceBrl={elecPriceBrl}
          bioPriceBrl={bioPriceBrl}
          dieselPriceBrl={dieselPriceBrl}
          euElecPriceUsd={regions.uniao_europeia.electricity_price_usd_per_kwh}
          cheapestBrIsElec={cheapestBrIsElec}
        />
      </div>

      <GlobalMethodologyNotes
        benchmarkSourceIds={benchmarksData.source_ids}
        parameters={liveParameters}
        dieselThermalEfficiency={REFERENCE_DIESEL_THERMAL_EFFICIENCY}
        bioImpliedEfficiency={bioImpliedEfficiency}
        elecGridToShaftEff={elecGridToShaftEff}
      />

      {showDisclaimer && <TransparencyDisclaimer />}
    </div>
  );
};
