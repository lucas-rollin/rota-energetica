import React, { useState } from 'react';
import { Info, TriangleAlert } from 'lucide-react';
import { DEFAULT_PARAMETERS } from '../../lib/data/parameters';
import { getDieselLabel } from '../../lib/theme/fuels';
import type { SimulationParameters } from '../../lib/types/parameters';
import { useDebouncedValue } from '../../lib/utils/useDebouncedValue';
import { withErrorBoundary } from '../common/ErrorBoundary';
import { FleetImpactBanner } from './FleetImpactBanner';
import { ResultCards } from './ResultCards';
import { ScenarioPresets } from './ScenarioPresets';
import { TCO_METHODOLOGY_ID, TcoMethodologyNotes } from './TcoMethodologyNotes';
import { PaybackTimelineChart } from './charts/PaybackTimelineChart';
import { TcoComparisonChart } from './charts/TcoComparisonChart';
import { AdvancedParametersDialog } from './parameters/AdvancedParametersDialog';
import { FleetTunerSidebar } from './tuner/FleetTunerSidebar';
import { useSimulationState } from './useSimulationState';

interface SimulatorProps {
  defaults?: SimulationParameters;
}

/** Expands the collapsed methodology block and brings it into view. */
const revealMethodology = (event: React.MouseEvent<HTMLAnchorElement>) => {
  const target = document.getElementById(TCO_METHODOLOGY_ID);
  if (!(target instanceof HTMLDetailsElement)) return;
  event.preventDefault();
  target.open = true;
  const prefersReducedMotion = window.matchMedia(
    '(prefers-reduced-motion: reduce)'
  ).matches;
  target.scrollIntoView({
    behavior: prefersReducedMotion ? 'auto' : 'smooth',
    block: 'start',
  });
  target.querySelector('summary')?.focus({ preventScroll: true });
};

const SimulatorContent: React.FC<SimulatorProps> = ({
  defaults = DEFAULT_PARAMETERS,
}) => {
  const [advancedOpen, setAdvancedOpen] = useState(false);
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
            dieselLabel={getDieselLabel(effectiveParams.general.biodiesel_blend.value)}
            vehiclePurchasePrices={vehiclePurchasePrices}
            energyPrices={energyPrices}
            residualBand={residualBand}
          />
        </section>
      )}

      <p className="text-base-content/75 -mt-2 flex items-start gap-1.5 text-xs leading-relaxed">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>
          Estimativas educacionais e ilustrativas, não recomendação de investimento.
          Excluem infraestrutura própria, reforço de rede e financiamento.{' '}
          <a
            href={`#${TCO_METHODOLOGY_ID}`}
            onClick={revealMethodology}
            className="link link-primary font-semibold"
          >
            Ver limitações
          </a>
        </span>
      </p>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12 xl:items-start">
        <div className="min-w-0 xl:sticky xl:top-18 xl:col-span-4 xl:max-h-[calc(100vh-5.5rem)] xl:overflow-y-auto">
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
            onOpenAdvanced={() => setAdvancedOpen(true)}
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

              <TcoComparisonChart
                results={results}
                params={effectiveParams}
                horizonYears={Math.max(
                  1,
                  Math.round(effectiveParams.general.horizon_years.value)
                )}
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
            </>
          )}
        </div>
      </div>

      <TcoMethodologyNotes parameters={effectiveParams} />

      <AdvancedParametersDialog
        open={advancedOpen}
        onClose={() => setAdvancedOpen(false)}
        params={params}
        defaults={defaults}
        effectiveDieselCarbonIntensity={results?.diesel.effectiveCarbonIntensity}
        onGeneralChange={handleGeneralChange}
        onGeneralReset={handleGeneralReset}
        onVehicleChange={handleVehicleChange}
        onVehicleReset={handleVehicleReset}
      />
    </div>
  );
};

export const Simulator = withErrorBoundary(SimulatorContent, 'Simulador TCO');

export default Simulator;
