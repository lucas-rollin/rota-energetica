import React, { useMemo, useState } from 'react';
import { calculateFleetEsg, type EsgTargetFuel } from '../../lib/calc/esg';
import {
  useSharedFleetSize,
  useSharedSegment,
  useSharedSimulationParams,
} from '../../lib/calc/paramsStore';
import { DEFAULT_PARAMETERS } from '../../lib/data/parameters';
import { LOCAL_POLLUTANTS_DATA } from '../../lib/data/pollutants';
import { getDieselLabel } from '../../lib/theme/fuels';
import { SEGMENT_META } from '../../lib/theme/segments';
import type { LocalPollutantsCatalog } from '../../lib/types/catalogs';
import type {
  AlternativeId,
  SimulationParameters,
  VehicleSegmentId,
} from '../../lib/types/parameters';
import { withErrorBoundary } from '../common/ErrorBoundary';
import { MethodologyNotes } from './MethodologyNotes';
import { PollutantsTable } from './PollutantsTable';
import { ResultStrip } from './ResultStrip';
import { ScenarioBar } from './ScenarioBar';
import { ScopeBreakdown } from './ScopeBreakdown';
import { WtwCalculationModal } from './WtwCalculationModal';
import { WtwChart, type WtwRow } from './WtwChart';

interface EsgDashboardProps {
  parameters?: SimulationParameters;
  pollutantsData?: LocalPollutantsCatalog;
}

const EsgDashboardContent: React.FC<EsgDashboardProps> = ({
  parameters = DEFAULT_PARAMETERS,
  pollutantsData = LOCAL_POLLUTANTS_DATA,
}) => {
  const liveParameters = useSharedSimulationParams(parameters);
  const simFleetSize = useSharedFleetSize(1);
  const activeSegment = useSharedSegment('truck');
  const [prevSegment, setPrevSegment] = useState<VehicleSegmentId>(activeSegment);
  const [fleetSize, setFleetSize] = useState<number>(
    SEGMENT_META[activeSegment].defaultEsgFleetSize
  );
  const [monthlyMileage, setMonthlyMileage] = useState<number>(
    SEGMENT_META[activeSegment].defaultEsgMonthlyKm
  );
  const [targetFuel, setTargetFuel] = useState<EsgTargetFuel>('biometano');
  const [wtwUnit, setWtwUnit] = useState<'km' | 'mj'>('km');
  const [calcModalOpen, setCalcModalOpen] = useState(false);

  const segmentChanged = activeSegment !== prevSegment;
  const effectiveFleetSize = segmentChanged
    ? SEGMENT_META[activeSegment].defaultEsgFleetSize
    : fleetSize;
  const effectiveMonthlyMileage = segmentChanged
    ? SEGMENT_META[activeSegment].defaultEsgMonthlyKm
    : monthlyMileage;

  if (segmentChanged) {
    setPrevSegment(activeSegment);
    setFleetSize(effectiveFleetSize);
    setMonthlyMileage(effectiveMonthlyMileage);
  }

  const simFleetSizeSynced = Math.min(300, Math.max(1, Math.round(simFleetSize)));
  const simMonthlyMileageSynced = Math.min(
    18000,
    Math.max(
      2500,
      Math.round(liveParameters.general.annual_distance_km.value / 12 / 250) * 250
    )
  );
  const canSyncWithSimulator =
    effectiveFleetSize !== simFleetSizeSynced ||
    effectiveMonthlyMileage !== simMonthlyMileageSynced;

  const handleSyncWithSimulator = () => {
    setFleetSize(simFleetSizeSynced);
    setMonthlyMileage(simMonthlyMileageSynced);
  };

  const cbioPrice = liveParameters.general.cbio_price?.value ?? 102;
  const cbioSourceId = liveParameters.general.cbio_price?.source_id ?? 'P11';
  const dieselBlendLabel = getDieselLabel(liveParameters.general.biodiesel_blend.value);

  const { esg, simResults, calcError } = useMemo(() => {
    try {
      const fleetEsg = calculateFleetEsg({
        parameters: liveParameters,
        targetFuel,
        fleetSize: effectiveFleetSize,
        monthlyMileage: effectiveMonthlyMileage,
      });
      return {
        esg: fleetEsg,
        simResults: fleetEsg.simulationResults,
        calcError: null as string | null,
      };
    } catch (err: unknown) {
      return {
        esg: null,
        simResults: null,
        calcError:
          err instanceof Error
            ? err.message
            : 'Erro ao calcular emissões ESG para os parâmetros informados.',
      };
    }
  }, [liveParameters, targetFuel, effectiveFleetSize, effectiveMonthlyMileage]);

  if (calcError || !esg || !simResults) {
    return (
      <div role="alert" className="alert alert-error rounded-xl text-xs">
        <span className="font-bold">Erro no cálculo ESG:</span>
        <span>{calcError ?? 'Parâmetros inválidos para cálculo de emissões.'}</span>
      </div>
    );
  }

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
      id: 'gnv',
      label: 'GNV (Gás Natural Fóssil)',
      emissionsGPerKm: simResults.gnv.emissionsGPerKm,
      carbonIntensityGPerMj: simResults.gnv.effectiveCarbonIntensity,
      energyMjPerKm: simResults.gnv.energyMjPerKm,
      minWidthPct: 0,
    },
    {
      id: 'biometano',
      label: 'Biometano (CNPE 4/2026)',
      emissionsGPerKm: simResults.biometano.emissionsGPerKm,
      carbonIntensityGPerMj: simResults.biometano.effectiveCarbonIntensity,
      energyMjPerKm: simResults.biometano.energyMjPerKm,
      minWidthPct: 0,
    },
    {
      id: 'eletrico',
      label: 'Elétrico (SIN — MOVER/EPE)',
      emissionsGPerKm: simResults.eletrico.emissionsGPerKm,
      carbonIntensityGPerMj: simResults.eletrico.effectiveCarbonIntensity,
      energyMjPerKm: simResults.eletrico.energyMjPerKm,
      minWidthPct: 0,
    },
  ];

  const energyMjPerKm: Record<AlternativeId, number> = {
    diesel: simResults.diesel.energyMjPerKm,
    gnv: simResults.gnv.energyMjPerKm,
    biometano: simResults.biometano.energyMjPerKm,
    eletrico: simResults.eletrico.energyMjPerKm,
  };

  const carbonIntensityGPerMj: Record<AlternativeId, number> = {
    diesel: simResults.diesel.effectiveCarbonIntensity,
    gnv: simResults.gnv.effectiveCarbonIntensity,
    biometano: simResults.biometano.effectiveCarbonIntensity,
    eletrico: simResults.eletrico.effectiveCarbonIntensity,
  };

  return (
    <div className="space-y-5">
      <ScenarioBar
        targetFuel={targetFuel}
        onTargetFuelChange={setTargetFuel}
        fleetSize={effectiveFleetSize}
        onFleetSizeChange={setFleetSize}
        monthlyMileage={effectiveMonthlyMileage}
        onMonthlyMileageChange={setMonthlyMileage}
        dieselLitersAvoided={esg.dieselLitersAvoided}
        annualDistanceKm={esg.annualDistanceKm}
        segment={activeSegment}
        canSyncWithSimulator={canSyncWithSimulator}
        simFleetSize={simFleetSizeSynced}
        simMonthlyMileage={simMonthlyMileageSynced}
        onSyncWithSimulator={handleSyncWithSimulator}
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

      <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-2">
        <WtwChart
          rows={wtwRows}
          unit={wtwUnit}
          onUnitChange={setWtwUnit}
          onOpenCalculation={() => setCalcModalOpen(true)}
          dieselEnergyMjPerKm={simResults.diesel.energyMjPerKm}
          bevEnergyMjPerKm={simResults.eletrico.energyMjPerKm}
          gnvEnergyMjPerKm={simResults.gnv.energyMjPerKm}
        />

        <PollutantsTable
          pollutantsData={pollutantsData}
          targetFuel={targetFuel}
          dieselBlendLabel={dieselBlendLabel}
        />
      </div>

      <ScopeBreakdown
        targetFuel={targetFuel}
        dieselBlendLabel={dieselBlendLabel}
        annualTonByFuel={esg.annualTonByFuel}
      />

      <MethodologyNotes
        parameters={liveParameters}
        segment={activeSegment}
        dieselBlendLabel={dieselBlendLabel}
        energyMjPerKm={energyMjPerKm}
        carbonIntensityGPerMj={carbonIntensityGPerMj}
        pollutantsSourceId={pollutantsData.source_id}
      />

      <WtwCalculationModal
        open={calcModalOpen}
        initialAlt={targetFuel}
        initialUnit={wtwUnit}
        onClose={() => setCalcModalOpen(false)}
        params={liveParameters}
        results={simResults}
        fleetSize={effectiveFleetSize}
        annualDistanceKm={esg.annualDistanceKm}
      />
    </div>
  );
};

export const EsgDashboard = withErrorBoundary(EsgDashboardContent, 'Emissões & ESG');
