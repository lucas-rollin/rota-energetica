import React, { useMemo, useState } from 'react';
import { calculateFleetEsg, type EsgTargetFuel } from '../../lib/calc/esg';
import { simulate } from '../../lib/calc/simulator';
import { useSharedSimulationParams } from '../../lib/calc/paramsStore';
import type { LocalPollutantsCatalog } from '../../lib/types/catalogs';
import type { AlternativeId, SimulationParameters } from '../../lib/types/parameters';
import { TransparencyDisclaimer } from '../common/TransparencyDisclaimer';
import { MethodologyNotes } from './MethodologyNotes';
import { PollutantsTable } from './PollutantsTable';
import { ResultStrip } from './ResultStrip';
import { ScenarioBar } from './ScenarioBar';
import { ScopeBreakdown } from './ScopeBreakdown';
import { WtwChart, type WtwRow } from './WtwChart';

interface EsgDashboardProps {
  parameters: SimulationParameters;
  pollutantsData: LocalPollutantsCatalog;
  showDisclaimer?: boolean;
}

export const EsgDashboard: React.FC<EsgDashboardProps> = ({
  parameters,
  pollutantsData,
  showDisclaimer = true,
}) => {
  const liveParameters = useSharedSimulationParams(parameters);
  const [fleetSize, setFleetSize] = useState<number>(45);
  const [monthlyMileage, setMonthlyMileage] = useState<number>(10000);
  const [targetFuel, setTargetFuel] = useState<EsgTargetFuel>('biometano');
  const [wtwUnit, setWtwUnit] = useState<'km' | 'mj'>('km');

  const cbioPrice = liveParameters.general.cbio_price?.value ?? 102;
  const cbioSourceId = liveParameters.general.cbio_price?.source_id ?? 'P11';
  const biodieselBlendPct = Math.round(
    liveParameters.general.biodiesel_blend.value * 100
  );
  const dieselBlendLabel = `Diesel B${biodieselBlendPct}`;

  const esg = useMemo(
    () =>
      calculateFleetEsg({
        parameters: liveParameters,
        targetFuel,
        fleetSize,
        monthlyMileage,
      }),
    [liveParameters, targetFuel, fleetSize, monthlyMileage]
  );

  const simResults = useMemo(() => simulate(liveParameters), [liveParameters]);

  const wtwRows: WtwRow[] = [
    {
      id: 'diesel',
      label: `${dieselBlendLabel} (Base)`,
      emissionsGPerKm: simResults.diesel.emissionsGPerKm,
      carbonIntensityGPerMj: simResults.diesel.effectiveCarbonIntensity,
      energyMjPerKm: simResults.diesel.energyMjPerKm,
      minWidthPct: 0,
      isBase: true,
    },
    {
      id: 'biometano',
      label: 'Biometano (CNPE 4/2026)',
      emissionsGPerKm: simResults.biometano.emissionsGPerKm,
      carbonIntensityGPerMj: simResults.biometano.effectiveCarbonIntensity,
      energyMjPerKm: simResults.biometano.energyMjPerKm,
      minWidthPct: 12,
    },
    {
      id: 'eletrico',
      label: 'Elétrico (SIN — MOVER/EPE)',
      emissionsGPerKm: simResults.eletrico.emissionsGPerKm,
      carbonIntensityGPerMj: simResults.eletrico.effectiveCarbonIntensity,
      energyMjPerKm: simResults.eletrico.energyMjPerKm,
      minWidthPct: 10,
    },
    {
      id: 'gnv',
      label: 'GNV (Gás Natural Fóssil)',
      emissionsGPerKm: simResults.gnv.emissionsGPerKm,
      carbonIntensityGPerMj: simResults.gnv.effectiveCarbonIntensity,
      energyMjPerKm: simResults.gnv.energyMjPerKm,
      minWidthPct: 0,
    },
  ];

  const energyMjPerKm: Record<AlternativeId, number> = {
    diesel: simResults.diesel.energyMjPerKm,
    biometano: simResults.biometano.energyMjPerKm,
    eletrico: simResults.eletrico.energyMjPerKm,
    gnv: simResults.gnv.energyMjPerKm,
  };

  const carbonIntensityGPerMj: Record<AlternativeId, number> = {
    diesel: simResults.diesel.effectiveCarbonIntensity,
    biometano: simResults.biometano.effectiveCarbonIntensity,
    eletrico: simResults.eletrico.effectiveCarbonIntensity,
    gnv: simResults.gnv.effectiveCarbonIntensity,
  };

  return (
    <div className="space-y-5">
      <ScenarioBar
        targetFuel={targetFuel}
        onTargetFuelChange={setTargetFuel}
        fleetSize={fleetSize}
        onFleetSizeChange={setFleetSize}
        monthlyMileage={monthlyMileage}
        onMonthlyMileageChange={setMonthlyMileage}
        dieselLitersAvoided={esg.dieselLitersAvoided}
        annualDistanceKm={esg.annualDistanceKm}
      />

      <ResultStrip
        targetFuel={targetFuel}
        dieselBlendLabel={dieselBlendLabel}
        reductionPercent={esg.reductionPercent}
        annualDieselTon={esg.annualDieselTon}
        annualAltTon={esg.annualAltTon}
        altEmissionsGPerKm={esg.altEmissionsGPerKm}
        tonsAvoided={esg.tonsAvoided}
        netEmissionsDeltaTon={esg.netEmissionsDeltaTon}
        cbioPrice={cbioPrice}
        cbioSourceId={cbioSourceId}
      />

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          <WtwChart
            rows={wtwRows}
            unit={wtwUnit}
            onUnitChange={setWtwUnit}
            dieselEnergyMjPerKm={simResults.diesel.energyMjPerKm}
            bevEnergyMjPerKm={simResults.eletrico.energyMjPerKm}
            gnvEnergyMjPerKm={simResults.gnv.energyMjPerKm}
          />

          <ScopeBreakdown
            targetFuel={targetFuel}
            dieselBlendLabel={dieselBlendLabel}
            annualDieselTon={esg.annualDieselTon}
            annualAltTon={esg.annualAltTon}
            scope1Ton={esg.scope1Ton}
            scope2Ton={esg.scope2Ton}
            scope3Ton={esg.scope3Ton}
          />
        </div>

        <PollutantsTable
          pollutantsData={pollutantsData}
          targetFuel={targetFuel}
          dieselBlendLabel={dieselBlendLabel}
        />
      </div>

      <MethodologyNotes
        parameters={liveParameters}
        dieselBlendLabel={dieselBlendLabel}
        energyMjPerKm={energyMjPerKm}
        carbonIntensityGPerMj={carbonIntensityGPerMj}
        pollutantsSourceId={pollutantsData.source_id}
      />

      {showDisclaimer && <TransparencyDisclaimer />}
    </div>
  );
};
