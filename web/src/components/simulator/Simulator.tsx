import React, { useState } from 'react';
import { BatteryWarning, Calculator, Info, Sparkles, TriangleAlert } from 'lucide-react';
import { DEFAULT_PARAMETERS } from '../../lib/data/parameters';
import { getDieselLabel } from '../../lib/theme/fuels';
import type { AlternativeId, SimulationParameters } from '../../lib/types/parameters';
import { useDebouncedValue } from '../../lib/utils/useDebouncedValue';
import { formatNumber } from '../../lib/utils/format';
import { withErrorBoundary } from '../common/ErrorBoundary';
import { SourceRef } from '../common/SourceRef';
import { FleetImpactBanner } from './FleetImpactBanner';
import { FleetSetupWizardModal } from './wizard/FleetSetupWizardModal';
import { ResultCards } from './ResultCards';
import { ScenarioPresets } from './ScenarioPresets';
import { TcoCalculationModal } from './TcoCalculationModal';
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
  const [wizardOpen, setWizardOpen] = useState(false);
  const [calcModalOpen, setCalcModalOpen] = useState(false);
  const [calcModalAlt, setCalcModalAlt] = useState<AlternativeId>('diesel');

  const openCalculationModal = (alt: AlternativeId = 'diesel') => {
    setCalcModalAlt(alt);
    setCalcModalOpen(true);
  };
  const {
    params,
    effectiveParams,
    activePresetId,
    activePriceWindow,
    fleetSize,
    handleFleetSizeChange,
    residualScenario,
    setResidualScenario,
    alteredCount,
    results,
    residualBand,
    simulationWarnings,
    simulationError,
    vehiclePurchasePrices,
    energyPrices,
    consumptions,
    hasInfrastructureCapex,
    handleApplyPreset,
    handleApplyCustomScenario,
    handleApplyHistoricalPrices,
    handleGeneralChange,
    handleGeneralReset,
    handleVehicleChange,
    handleVehicleReset,
    handleResetAll,
  } = useSimulationState(defaults);

  const horizonYears = Math.max(
    1,
    Math.round(effectiveParams.general.horizon_years.value)
  );
  const totalDistanceKm = Math.round(
    effectiveParams.general.annual_distance_km.value * horizonYears
  );
  const showBatteryCaveat = horizonYears >= 7 || totalDistanceKm >= 800_000;

  const debouncedWarnings = useDebouncedValue(simulationWarnings, 600);
  const liveWarningsText =
    debouncedWarnings.length > 0
      ? `Cenário de sensibilidade: ${debouncedWarnings.join('; ')}`
      : '';

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="text-primary text-xs font-bold tracking-wider uppercase">
            02 · Simulador TCO
          </span>
          <h2
            id="simulador-heading"
            className="text-base-content text-xl font-extrabold tracking-tight sm:text-2xl"
          >
            Custos, Payback e Premissas de Frota
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {results && (
            <button
              type="button"
              onClick={() => openCalculationModal('diesel')}
              aria-haspopup="dialog"
              className="btn btn-outline border-base-300 btn-sm gap-1.5 font-semibold"
            >
              <Calculator className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Como calculamos</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setWizardOpen(true)}
            aria-haspopup="dialog"
            className="btn btn-primary btn-sm gap-2 font-semibold"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Configurar minha frota</span>
          </button>
        </div>
      </div>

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
            consumptions={consumptions}
            residualBand={residualBand}
            onInspectCalculation={openCalculationModal}
          />
        </section>
      )}

      {showBatteryCaveat && (
        <div
          role="note"
          className="border-info/35 bg-info/10 flex items-start gap-2.5 rounded-xl border p-3 text-xs"
        >
          <BatteryWarning
            className="text-info mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <p className="text-base-content/85 leading-relaxed">
            <strong>
              Ressalva para baterias ({horizonYears} {horizonYears === 1 ? 'ano' : 'anos'}{' '}
              · {formatNumber(totalDistanceKm, 0)} km acumulados):
            </strong>{' '}
            em horizontes longos (≥ 7 anos) ou alta quilometragem (≥ 800 mil km), o
            desgaste do pack elétrico pode superar garantias típicas de fábrica e exigir
            recondicionamento ou troca (não modelado), dependendo da química (LFP vs. NMC)
            e do regime de recarga rápida. Teste o impacto ajustando o valor residual ou a
            manutenção do Elétrico (BEV).{' '}
            <SourceRef
              id="V13"
              context="Limitação de fronteira de degradação/troca de baterias em TCO de pesados (NREL/TP-5400-71796, §2.3.2 e §6)"
              className="ml-0.5 align-middle"
            />
          </p>
        </div>
      )}

      <p className="text-base-content/75 -mt-2 flex items-start gap-1.5 text-xs leading-relaxed">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>
          Estimativas educacionais e ilustrativas, não recomendação de investimento.{' '}
          {hasInfrastructureCapex
            ? 'Inclui o CAPEX de infraestrutura na base informado (diluído na frota); exclui energia elétrica de compressão no GNV, reforço de rede e financiamento.'
            : 'Excluem infraestrutura própria (disponível como campo opcional), reforço de rede e financiamento.'}{' '}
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
            onFleetSizeChange={handleFleetSizeChange}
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

      {results && (
        <TcoCalculationModal
          open={calcModalOpen}
          initialAlt={calcModalAlt}
          onClose={() => setCalcModalOpen(false)}
          params={effectiveParams}
          results={results}
          fleetSize={fleetSize}
        />
      )}

      <FleetSetupWizardModal
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        currentParams={params}
        defaults={defaults}
        currentFleetSize={fleetSize}
        onApply={handleApplyCustomScenario}
      />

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
