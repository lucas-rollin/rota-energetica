import React from 'react';
import { TriangleAlert } from 'lucide-react';
import { DEFAULT_PARAMETERS } from '../../lib/data/catalogs';
import { getDieselLabel } from '../../lib/theme/fuels';
import type { SimulationParameters } from '../../lib/types/parameters';
import { useDebouncedValue } from '../../lib/utils/useDebouncedValue';
import { TransparencyDisclaimer } from '../common/TransparencyDisclaimer';
import { withErrorBoundary } from '../common/ErrorBoundary';
import { FleetImpactBanner } from './FleetImpactBanner';
import { ResultCards } from './ResultCards';
import { ScenarioPresets } from './ScenarioPresets';
import { TcoMethodologyNotes } from './TcoMethodologyNotes';
import { PaybackTimelineChart } from './charts/PaybackTimelineChart';
import { TcoComparisonChart } from './charts/TcoComparisonChart';
import { AdvancedParametersDrawer } from './parameters/AdvancedParametersDrawer';
import { FleetTunerSidebar } from './tuner/FleetTunerSidebar';
import { useSimulationState } from './useSimulationState';

interface SimulatorProps {
  defaults?: SimulationParameters;
  showDisclaimer?: boolean;
}

const SimulatorContent: React.FC<SimulatorProps> = ({
  defaults = DEFAULT_PARAMETERS,
  showDisclaimer = true,
}) => {
  const {
    params,
    effectiveParams,
    activePresetId,
    activePriceWindow,
    fleetSize,
    setFleetSize,
    residualScenario,
    setResidualScenario,
    alteredCount,
    results,
    residualBand,
    simulationWarnings,
    simulationError,
    vehiclePurchasePrices,
    energyPrices,
    handleApplyPreset,
    handleApplyHistoricalPrices,
    handleGeneralChange,
    handleGeneralReset,
    handleVehicleChange,
    handleVehicleReset,
    handleResetAll,
  } = useSimulationState(defaults);

  const debouncedWarnings = useDebouncedValue(simulationWarnings, 600);
  const liveWarningsText =
    debouncedWarnings.length > 0
      ? `Cenário de sensibilidade: ${debouncedWarnings.join('; ')}`
      : '';

  return (
    <div className="mt-4 space-y-5">
      <section aria-label="Cenários Rápidos de Operação">
        <ScenarioPresets
          defaults={defaults}
          onApplyPreset={handleApplyPreset}
          activePresetId={activePresetId}
        />
      </section>

      <div className="sr-only" role="status" aria-live="polite">
        {liveWarningsText}
      </div>

      {simulationWarnings && simulationWarnings.length > 0 && (
        <div className="border-warning/40 bg-warning/10 flex items-start gap-2.5 rounded-xl border p-3 text-xs">
          <TriangleAlert
            className="text-warning mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <div className="space-y-0.5">
            <span className="text-base-content block font-semibold">
              Parâmetro fora da faixa de referência
            </span>
            <ul className="text-base-content/80 list-inside list-disc space-y-0.5 text-xs">
              {simulationWarnings.map((w, idx) => (
                <li key={idx}>{w}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {simulationError && (
        <div role="alert" className="alert alert-error rounded-xl text-xs">
          <span className="font-bold">Erro no cálculo:</span>
          <span>{simulationError}</span>
        </div>
      )}

      {results && (
        <section aria-label="Métricas Comparativas por Trem de Força">
          <ResultCards
            results={results}
            dieselPurchasePrice={vehiclePurchasePrices.diesel}
            vehiclePurchasePrices={vehiclePurchasePrices}
            energyPrices={energyPrices}
            residualBand={residualBand}
          />
        </section>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12 xl:items-start">
        <div className="min-w-0 xl:sticky xl:top-18 xl:col-span-4">
          <FleetTunerSidebar
            params={params}
            fleetSize={fleetSize}
            onFleetSizeChange={setFleetSize}
            onGeneralChange={handleGeneralChange}
            onVehicleChange={handleVehicleChange}
            activePriceWindow={activePriceWindow}
            onApplyHistoricalPrices={handleApplyHistoricalPrices}
            residualScenario={residualScenario}
            onResidualScenarioChange={setResidualScenario}
            onResetAll={handleResetAll}
            alteredCount={alteredCount}
          />
        </div>

        <div className="min-w-0 space-y-5 xl:col-span-8">
          {results && (
            <>
              <FleetImpactBanner
                results={results}
                params={effectiveParams}
                fleetSize={fleetSize}
              />

              <div className="space-y-5">
                <TcoComparisonChart
                  results={results}
                  horizonYears={Math.round(effectiveParams.general.horizon_years.value)}
                  fleetSize={fleetSize}
                  dieselLabel={getDieselLabel(
                    effectiveParams.general.biodiesel_blend.value
                  )}
                />

                <PaybackTimelineChart
                  results={results}
                  params={effectiveParams}
                  fleetSize={fleetSize}
                />

                <TcoMethodologyNotes parameters={effectiveParams} />
              </div>
            </>
          )}
        </div>
      </div>

      <AdvancedParametersDrawer
        params={params}
        defaults={defaults}
        effectiveDieselCarbonIntensity={results?.diesel.effectiveCarbonIntensity}
        onGeneralChange={handleGeneralChange}
        onGeneralReset={handleGeneralReset}
        onVehicleChange={handleVehicleChange}
        onVehicleReset={handleVehicleReset}
      />

      {showDisclaimer && (
        <section aria-label="Transparência e Limitações Metodológicas">
          <TransparencyDisclaimer />
        </section>
      )}
    </div>
  );
};

export const Simulator = withErrorBoundary(SimulatorContent, 'Simulador TCO');

export default Simulator;
