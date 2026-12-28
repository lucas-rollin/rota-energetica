import React, { useRef, useState } from 'react';
import {
  BatteryWarning,
  Bus,
  Calculator,
  Info,
  TriangleAlert,
  Truck,
} from 'lucide-react';
import { DEFAULT_PARAMETERS } from '../../lib/data/parameters';
import { getDieselLabel } from '../../lib/theme/fuels';
import { SEGMENT_META, SEGMENT_ORDER } from '../../lib/theme/segments';
import type { SimulationParameters, VehicleSegmentId } from '../../lib/types/parameters';
import { useDebouncedValue } from '../../lib/utils/useDebouncedValue';
import { formatNumber } from '../../lib/utils/format';
import { withErrorBoundary } from '../common/ErrorBoundary';
import { SourceRef } from '../common/SourceRef';
import { DepotPowerStrip } from './DepotPowerStrip';
import { FleetImpactBanner } from './FleetImpactBanner';
import { FleetSetupWizardModal } from './wizard/FleetSetupWizardModal';
import { ResultCards } from './ResultCards';
import { ScenarioPresets } from './ScenarioPresets';
import { TcoCalculationModal } from './TcoCalculationModal';
import { TCO_METHODOLOGY_ID, TcoMethodologyNotes } from './TcoMethodologyNotes';
import { PaybackTimelineChart } from './charts/PaybackTimelineChart';
import { TcoComparisonChart } from './charts/TcoComparisonChart';
import { TcoSensitivityCard } from './charts/TcoSensitivityCard';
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
  const segmentRefs = useRef<Record<VehicleSegmentId, HTMLButtonElement | null>>({
    truck: null,
    bus: null,
  });
  const {
    segment,
    segmentDefaults,
    handleSegmentChange,
    params,
    effectiveParams,
    activePresetId,
    activePriceWindow,
    fleetSize,
    handleFleetSizeChange,
    residualScenario,
    setResidualScenario,
    payloadOptions,
    handlePayloadEnabledChange,
    handleDieselPayloadKgChange,
    alteredCount,
    results,
    residualBand,
    simulationWarnings,
    simulationError,
    hasInfrastructureCapex,
    handleApplyPreset,
    handleApplyElectricDepotReference,
    handleApplyCustomScenario,
    handleApplyHistoricalPrices,
    handleGeneralChange,
    handleGeneralReset,
    handleVehicleChange,
    handleVehicleReset,
    handleResetAll,
  } = useSimulationState(defaults);

  const isBus = segment === 'bus';
  const supportsPayloadPenalty = SEGMENT_META[segment].supportsPayloadPenalty;
  const FleetIcon = isBus ? Bus : Truck;
  const hasBusSegment = Boolean(defaults.segments?.bus);

  const handleSegmentKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const currentIndex = SEGMENT_ORDER.indexOf(segment);
    if (currentIndex === -1) return;
    let nextIndex: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      nextIndex = (currentIndex + 1) % SEGMENT_ORDER.length;
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      nextIndex = (currentIndex - 1 + SEGMENT_ORDER.length) % SEGMENT_ORDER.length;
    } else if (e.key === 'Home') {
      nextIndex = 0;
    } else if (e.key === 'End') {
      nextIndex = SEGMENT_ORDER.length - 1;
    }
    if (nextIndex === null) return;
    e.preventDefault();
    const nextSeg = SEGMENT_ORDER[nextIndex];
    handleSegmentChange(nextSeg);
    segmentRefs.current[nextSeg]?.focus();
  };

  const horizonYears = Math.max(
    1,
    Math.round(effectiveParams.general.horizon_years.value)
  );
  const totalDistanceKm = Math.round(
    effectiveParams.general.annual_distance_km.value * horizonYears
  );
  const showBatteryCaveat = horizonYears >= 7 || totalDistanceKm >= 800_000;
  const dieselLabel = getDieselLabel(effectiveParams.general.biodiesel_blend.value);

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
              onClick={() => setCalcModalOpen(true)}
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
            <FleetIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Configurar minha frota</span>
          </button>
        </div>
      </div>

      {hasBusSegment && (
        <div className="bg-base-100 border-base-300/70 flex flex-col gap-2 rounded-xl border px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <span
              id="segment-selector-label"
              className="text-base-content/75 text-xs font-bold tracking-wider uppercase"
            >
              Segmento
            </span>
            <span className="text-base-content/70 hidden text-xs md:inline">
              {SEGMENT_META[segment].subtitle}
            </span>
          </div>

          <div
            role="radiogroup"
            aria-labelledby="segment-selector-label"
            onKeyDown={handleSegmentKeyDown}
            className="grid grid-cols-2 gap-1.5 sm:inline-flex"
          >
            {SEGMENT_ORDER.map((segId) => {
              const meta = SEGMENT_META[segId];
              const isSelected = segment === segId;
              const Icon = segId === 'bus' ? Bus : Truck;
              return (
                <button
                  key={segId}
                  ref={(el) => {
                    segmentRefs.current[segId] = el;
                  }}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => handleSegmentChange(segId)}
                  className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors sm:py-1 ${
                    isSelected
                      ? 'border-primary bg-primary text-primary-content'
                      : 'border-base-300/80 bg-base-100 text-base-content/85 hover:bg-base-200/70'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{meta.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <section aria-label="Cenários Rápidos de Operação">
        <ScenarioPresets
          defaults={segmentDefaults}
          segment={segment}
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
            dieselLabel={dieselLabel}
            residualBand={residualBand}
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
              Baterias ({horizonYears} {horizonYears === 1 ? 'ano' : 'anos'} ·{' '}
              {formatNumber(totalDistanceKm, 0)} km):
            </strong>{' '}
            TCO base não inclui recondicionamento ou troca do pack; conforme química e
            recarga rápida, simule degradação no residual ou manutenção do Elétrico.{' '}
            <SourceRef
              id="V13"
              context="Limitação de fronteira de degradação/troca de baterias em TCO de pesados (NREL/TP-5400-71796, §2.3.2 e §6)"
              className="ml-0.5 align-middle"
            />
          </p>
        </div>
      )}

      <p className="text-base-content/75 -mt-2 flex items-start gap-1.5 text-xs leading-relaxed sm:items-center">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 sm:mt-0" aria-hidden="true" />
        <span>
          Estimativas educacionais, não recomendação de investimento.{' '}
          {hasInfrastructureCapex
            ? (effectiveParams.vehicles.eletrico.infrastructure_capex_base?.value ?? 0) >
              0
              ? 'Inclui infraestrutura e subestação/ramal na base; sem energia de compressão no GNV ou financiamento'
              : 'Inclui infraestrutura na base; sem energia de compressão no GNV, reforço de rede ou financiamento'
            : 'Sem infraestrutura própria, energia de compressão no GNV, reforço de rede ou financiamento'}
          {supportsPayloadPenalty && payloadOptions.enabled ? '; inclui carga útil' : ''}.{' '}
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
            segment={segment}
            fleetSize={fleetSize}
            onFleetSizeChange={handleFleetSizeChange}
            onGeneralChange={handleGeneralChange}
            onVehicleChange={handleVehicleChange}
            activePriceWindow={activePriceWindow}
            onApplyHistoricalPrices={handleApplyHistoricalPrices}
            residualScenario={residualScenario}
            onResidualScenarioChange={setResidualScenario}
            payloadOptions={supportsPayloadPenalty ? payloadOptions : undefined}
            onPayloadEnabledChange={
              supportsPayloadPenalty ? handlePayloadEnabledChange : undefined
            }
            onDieselPayloadKgChange={
              supportsPayloadPenalty ? handleDieselPayloadKgChange : undefined
            }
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
                segment={segment}
              />

              <DepotPowerStrip
                params={effectiveParams}
                fleetSize={fleetSize}
                segment={segment}
                onChargingWindowChange={(hours) =>
                  handleGeneralChange('depot_charging_window_hours', hours)
                }
                onApplyElectricDepotReference={handleApplyElectricDepotReference}
              />

              <TcoComparisonChart
                results={results}
                horizonYears={horizonYears}
                fleetSize={fleetSize}
                dieselLabel={dieselLabel}
                segment={segment}
              />

              <PaybackTimelineChart
                results={results}
                params={effectiveParams}
                fleetSize={fleetSize}
                segment={segment}
              />

              <TcoSensitivityCard
                params={effectiveParams}
                horizonYears={horizonYears}
                fleetSize={fleetSize}
                dieselLabel={dieselLabel}
                payloadOptions={payloadOptions}
                segment={segment}
              />
            </>
          )}
        </div>
      </div>

      <TcoMethodologyNotes parameters={effectiveParams} segment={segment} />

      {results && (
        <TcoCalculationModal
          open={calcModalOpen}
          onClose={() => setCalcModalOpen(false)}
          params={effectiveParams}
          results={results}
          fleetSize={fleetSize}
          segment={segment}
        />
      )}

      <FleetSetupWizardModal
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        currentParams={params}
        defaults={segmentDefaults}
        currentFleetSize={fleetSize}
        segment={segment}
        onApply={handleApplyCustomScenario}
      />

      <AdvancedParametersDialog
        open={advancedOpen}
        onClose={() => setAdvancedOpen(false)}
        params={params}
        defaults={segmentDefaults}
        segment={segment}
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
