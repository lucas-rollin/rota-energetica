import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calculator, ExternalLink, X } from 'lucide-react';
import { FUEL_ORDER, FUEL_THEME, getDieselLabel } from '../../lib/theme/fuels';
import type { AlternativeId, SimulationParameters } from '../../lib/types/parameters';
import type { SimulationResults } from '../../lib/types/scenario';
import { formatNumber } from '../../lib/utils/format';
import { SourceRef } from '../common/SourceRef';
import { buildWtwCalculationBreakdown } from './wtwCalculationModel';

export type WtwUnit = 'km' | 'mj';

interface WtwCalculationModalProps {
  open: boolean;
  initialAlt?: AlternativeId;
  initialUnit?: WtwUnit;
  onClose: () => void;
  params: SimulationParameters;
  results: SimulationResults;
  fleetSize: number;
  annualDistanceKm: number;
}

const METHODOLOGY_DOC_URL =
  'https://github.com/lucas-rollin/rota-energetica/blob/main/docs/metodologia.md';

const NON_DIESEL_INTENSITY_NOTES: Record<
  Exclude<AlternativeId, 'diesel'>,
  { label: string; note: string }
> = {
  gnv: {
    label: 'Fator WtW combinado (GNV fóssil)',
    note: 'Combina extração, compressão/transporte (WtT) e combustão no motor ciclo Otto (TtW) conforme base harmonizada MOVER / CNPE.',
  },
  biometano: {
    label: 'Fator WtW (Biometano — CNPE 4/2026)',
    note: 'O CO₂ da combustão é biogênico e neutro no inventário; o fator reflete a cadeia upstream (produção, purificação e compressão).',
  },
  eletrico: {
    label: 'Fator WtW da rede SIN (MOVER / EPE)',
    note: 'Reflete a intensidade média da matriz elétrica brasileira (SIN) incluindo geração e perdas de transmissão e distribuição (TtW = 0).',
  },
};

export const WtwCalculationModal: React.FC<WtwCalculationModalProps> = ({
  open,
  initialAlt = 'diesel',
  initialUnit = 'km',
  onClose,
  params,
  results,
  fleetSize,
  annualDistanceKm,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const [selectedAlt, setSelectedAlt] = useState<AlternativeId>(initialAlt);
  const [unit, setUnit] = useState<WtwUnit>(initialUnit);

  // Sync selected fuel & unit each time the modal opens
  const [prevOpen, setPrevOpen] = useState(false);
  if (open && !prevOpen) {
    setPrevOpen(true);
    setSelectedAlt(initialAlt);
    setUnit(initialUnit);
  } else if (!open && prevOpen) {
    setPrevOpen(false);
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (
        !previousFocusRef.current &&
        typeof document !== 'undefined' &&
        document.activeElement instanceof HTMLElement
      ) {
        previousFocusRef.current = document.activeElement;
      }
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  const restoreFocus = () => {
    const target = previousFocusRef.current;
    previousFocusRef.current = null;
    if (target && target.isConnected && document.activeElement !== target) {
      target.focus();
    }
  };

  const requestClose = () => {
    const dialog = dialogRef.current;
    if (dialog?.open) {
      dialog.close();
    } else {
      restoreFocus();
      onClose();
    }
  };

  const handleNativeClose = () => {
    restoreFocus();
    onClose();
  };

  const breakdown = useMemo(() => {
    if (!results[selectedAlt]) return null;
    try {
      return buildWtwCalculationBreakdown(
        params,
        results,
        selectedAlt,
        fleetSize,
        annualDistanceKm
      );
    } catch {
      return null;
    }
  }, [params, results, selectedAlt, fleetSize, annualDistanceKm]);

  const dieselLabel = getDieselLabel(params.general.biodiesel_blend.value);
  const theme = FUEL_THEME[selectedAlt];

  const baseUrl = import.meta.env.BASE_URL.endsWith('/')
    ? import.meta.env.BASE_URL
    : `${import.meta.env.BASE_URL}/`;

  const formatSignedPct = (pct: number, decimals = 1) =>
    `${pct > 0 ? '+' : ''}${formatNumber(pct, decimals)}%`;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="wtw-calculation-modal-title"
      onClose={handleNativeClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) requestClose();
      }}
      className="bg-base-100 text-base-content border-base-300 m-auto max-h-[90dvh] w-[min(95vw,46rem)] max-w-none overflow-hidden overscroll-contain rounded-2xl border p-0 shadow-2xl backdrop:bg-black/55 backdrop:backdrop-blur-[2px]"
    >
      <div className="flex max-h-[90dvh] flex-col">
        {/* Header */}
        <header className="border-base-300/70 bg-base-200/40 flex shrink-0 items-start justify-between gap-3 border-b px-5 py-3.5">
          <div className="flex min-w-0 items-start gap-2.5">
            <span className="bg-primary/10 text-primary mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg">
              <Calculator className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="wtw-calculation-modal-title"
                className="text-base-content text-sm font-extrabold tracking-tight sm:text-base"
              >
                Memória de cálculo de emissões WtW
              </h2>
              {breakdown && (
                <p className="text-base-content/75 mt-0.5 font-mono text-xs">
                  Poço à Roda (WtT + TtW) · {formatNumber(breakdown.annualDistanceKm, 0)}{' '}
                  km/ano
                  {breakdown.fleetSize > 1
                    ? ` · frota ${breakdown.fleetSize} un`
                    : ' · por veículo'}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={requestClose}
            aria-label="Fechar memória de cálculo WtW"
            className="btn btn-ghost btn-xs btn-circle shrink-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>

        {/* Fuel selector + Por km / Por MJ toggle */}
        <div className="border-base-300/60 bg-base-100 flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-b px-5 py-2.5">
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Selecionar combustível para inspeção do cálculo WtW"
          >
            {FUEL_ORDER.map((alt) => {
              const isActive = selectedAlt === alt;
              const altLabel = alt === 'diesel' ? dieselLabel : FUEL_THEME[alt].label;
              return (
                <button
                  key={alt}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setSelectedAlt(alt)}
                  className={`btn btn-xs gap-1.5 font-semibold ${
                    isActive
                      ? FUEL_THEME[alt].activeButtonClass
                      : 'btn-outline border-base-300 text-base-content/80'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      isActive ? 'bg-white' : FUEL_THEME[alt].dotClass
                    }`}
                    aria-hidden="true"
                  />
                  <span>{altLabel}</span>
                </button>
              );
            })}
          </div>

          <div className="join" role="group" aria-label="Base de cálculo da memória WtW">
            <button
              type="button"
              aria-pressed={unit === 'km'}
              onClick={() => setUnit('km')}
              className={`join-item btn btn-xs font-semibold ${
                unit === 'km' ? 'btn-primary' : 'btn-outline border-base-300'
              }`}
            >
              Por km
            </button>
            <button
              type="button"
              aria-pressed={unit === 'mj'}
              onClick={() => setUnit('mj')}
              className={`join-item btn btn-xs font-semibold ${
                unit === 'mj' ? 'btn-primary' : 'btn-outline border-base-300'
              }`}
            >
              Por MJ
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 space-y-3.5 overflow-y-auto overscroll-contain px-5 py-4 text-xs">
          {breakdown ? (
            unit === 'km' ? (
              <>
                {/* Step 1: Energy demand per km */}
                <section className="bg-base-200/35 border-base-300/60 space-y-2 rounded-xl border p-3.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-base-content font-bold">
                      <span className="text-primary mr-1.5 font-mono">1.</span>
                      Demanda energética por km (E)
                    </h3>
                    <span className="text-base-content font-mono text-sm font-extrabold">
                      {formatNumber(breakdown.energyMjPerKm, 2)} MJ/km
                    </span>
                  </div>

                  <div className="bg-base-100 border-base-300/60 space-y-1.5 rounded-lg border px-3 py-2 font-mono text-xs">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                      <span className="text-base-content/80">
                        PCI ÷ C<sub>efetivo</sub>:{' '}
                        {formatNumber(breakdown.energyDensity, 2)} {breakdown.lhvUnit} ÷{' '}
                        {formatNumber(breakdown.effectiveConsumption, 2)}{' '}
                        {breakdown.consumptionUnit}
                      </span>
                      <span className="text-base-content font-semibold">
                        = {formatNumber(breakdown.energyMjPerKm, 2)} MJ/km
                      </span>
                    </div>

                    {breakdown.dieselBlend && (
                      <div className="text-base-content/75 font-sans text-[11px]">
                        PCI ponderado do {breakdown.label}:{' '}
                        <span className="font-mono">
                          {formatNumber(breakdown.dieselBlend.fossilVolumeShare * 100, 0)}
                          % × {formatNumber(breakdown.dieselBlend.fossilLhv, 2)} +{' '}
                          {formatNumber(
                            breakdown.dieselBlend.biodieselVolumeShare * 100,
                            0
                          )}
                          % × {formatNumber(breakdown.dieselBlend.biodieselLhv, 2)} ={' '}
                          {formatNumber(breakdown.dieselBlend.blendedLhv, 2)} MJ/L
                        </span>
                        {breakdown.sources.energyDensity && (
                          <SourceRef
                            id={breakdown.sources.energyDensity}
                            context="Poderes caloríficos inferiores (PCI) BEN/EPE"
                            className="ml-1.5 align-middle"
                          />
                        )}
                      </div>
                    )}

                    {breakdown.biomethaneDerivation && (
                      <div className="text-base-content/75 font-sans text-[11px]">
                        Rendimento derivado do GNV: C<sub>bio</sub> ={' '}
                        <span className="font-mono">
                          {formatNumber(breakdown.biomethaneDerivation.gnvConsumption, 2)}{' '}
                          × ({formatNumber(breakdown.biomethaneDerivation.bioLhv, 1)} /{' '}
                          {formatNumber(breakdown.biomethaneDerivation.gnvLhv, 1)}) ={' '}
                          {formatNumber(breakdown.rawConsumption, 2)} km/m³
                        </span>{' '}
                        (mesmo MJ/km no motor ciclo Otto).
                      </div>
                    )}

                    {breakdown.chargingEfficiency !== undefined && (
                      <div className="text-base-content/75 font-sans text-[11px]">
                        Ajuste de perdas na recarga (η): C<sub>rede</sub> ={' '}
                        <span className="font-mono">
                          {formatNumber(breakdown.rawConsumption, 2)} ×{' '}
                          {Math.round(breakdown.chargingEfficiency * 100)}% ={' '}
                          {formatNumber(breakdown.effectiveConsumption, 2)} km/kWh
                        </span>
                        .
                      </div>
                    )}
                  </div>

                  {breakdown.alt !== 'diesel' && (
                    <p className="text-base-content/75">
                      {breakdown.energyVsDieselPct < 0 ? (
                        <>
                          Demanda{' '}
                          <strong className="text-base-content font-mono">
                            ~{formatNumber(breakdown.efficiencyMultipleVsDiesel, 1)}×
                          </strong>{' '}
                          menor que o {dieselLabel} (
                          <span className="font-mono">
                            {formatSignedPct(breakdown.energyVsDieselPct, 0)}
                          </span>{' '}
                          em MJ/km) pela maior eficiência do trem de força elétrico.
                        </>
                      ) : (
                        <>
                          Demanda{' '}
                          <strong className="text-base-content font-mono">
                            {formatSignedPct(breakdown.energyVsDieselPct, 0)}
                          </strong>{' '}
                          em MJ/km frente ao {dieselLabel} (
                          {formatNumber(breakdown.dieselEnergyMjPerKm, 2)} MJ/km) pela
                          eficiência térmica do ciclo Otto a gás.
                        </>
                      )}
                    </p>
                  )}
                </section>

                {/* Step 2: WtW carbon intensity */}
                <section className="bg-base-200/35 border-base-300/60 space-y-2 rounded-xl border p-3.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-base-content font-bold">
                      <span className="text-primary mr-1.5 font-mono">2.</span>
                      Intensidade de carbono WtW (I<sub>WtW</sub>)
                    </h3>
                    <span className="text-base-content font-mono text-sm font-extrabold">
                      {formatNumber(breakdown.carbonIntensityGPerMj, 1)} gCO₂eq/MJ
                    </span>
                  </div>

                  {breakdown.dieselBlend ? (
                    <>
                      <div className="bg-base-100 border-base-300/60 space-y-1.5 rounded-lg border px-3 py-2 font-mono text-xs">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                          <span className="text-base-content/80">
                            Diesel A (fóssil):{' '}
                            {formatNumber(
                              breakdown.dieselBlend.fossilEnergyShare * 100,
                              1
                            )}
                            % energ. ×{' '}
                            {formatNumber(breakdown.dieselBlend.fossilCarbonIntensity, 1)}{' '}
                            g/MJ
                          </span>
                          <span className="text-base-content font-semibold">
                            {formatNumber(
                              breakdown.dieselBlend.fossilWeightedIntensity,
                              2
                            )}{' '}
                            g/MJ
                          </span>
                        </div>
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                          <span className="text-base-content/80">
                            Biodiesel B100:{' '}
                            {formatNumber(
                              breakdown.dieselBlend.biodieselEnergyShare * 100,
                              1
                            )}
                            % energ. ×{' '}
                            {formatNumber(
                              breakdown.dieselBlend.biodieselCarbonIntensity,
                              1
                            )}{' '}
                            g/MJ
                          </span>
                          <span className="text-base-content font-semibold">
                            +{' '}
                            {formatNumber(
                              breakdown.dieselBlend.biodieselWeightedIntensity,
                              2
                            )}{' '}
                            g/MJ
                          </span>
                        </div>
                      </div>
                      <p className="text-base-content/75 leading-relaxed">
                        Mandato de{' '}
                        <span className="text-base-content font-mono font-semibold">
                          {Math.round(breakdown.dieselBlend.biodieselBlend * 100)}% v/v
                        </span>{' '}
                        convertido em fração energética pelos PCIs BEN/EPE (
                        {formatNumber(
                          breakdown.dieselBlend.biodieselEnergyShare * 100,
                          1
                        )}
                        % B100 ·{' '}
                        {formatNumber(breakdown.dieselBlend.fossilEnergyShare * 100, 1)}%
                        Diesel A).
                        {breakdown.sources.biodieselBlend && (
                          <SourceRef
                            id={breakdown.sources.biodieselBlend}
                            context="Mandato de biodiesel no diesel comercial"
                            className="ml-1.5 align-middle"
                          />
                        )}
                        {breakdown.sources.dieselFossilIntensity && (
                          <SourceRef
                            id={breakdown.sources.dieselFossilIntensity}
                            context="Intensidade WtW do diesel fóssil (Diesel A)"
                            className="ml-1 align-middle"
                          />
                        )}
                        {breakdown.sources.biodieselIntensity && (
                          <SourceRef
                            id={breakdown.sources.biodieselIntensity}
                            context="Intensidade WtW do biodiesel B100 (MOVER / EPE)"
                            className="ml-1 align-middle"
                          />
                        )}
                      </p>
                    </>
                  ) : (
                    <>
                      <div className="bg-base-100 border-base-300/60 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 font-mono text-xs">
                        <span className="text-base-content/80 flex flex-wrap items-center gap-1.5 font-sans">
                          <span>
                            {
                              NON_DIESEL_INTENSITY_NOTES[
                                breakdown.alt as Exclude<AlternativeId, 'diesel'>
                              ].label
                            }
                          </span>
                          {breakdown.sources.carbonIntensity && (
                            <SourceRef
                              id={breakdown.sources.carbonIntensity}
                              context={`Intensidade de carbono WtW — ${breakdown.label}`}
                            />
                          )}
                        </span>
                        <span className="text-base-content font-semibold">
                          {formatNumber(breakdown.carbonIntensityGPerMj, 1)} gCO₂eq/MJ
                        </span>
                      </div>
                      <p className="text-base-content/75 leading-relaxed">
                        {
                          NON_DIESEL_INTENSITY_NOTES[
                            breakdown.alt as Exclude<AlternativeId, 'diesel'>
                          ].note
                        }
                      </p>
                    </>
                  )}
                </section>

                {/* Step 3: Emissions per km (Result) */}
                <section
                  className={`space-y-2 rounded-xl border p-3.5 ${theme.surfaceCardClass}`}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-base-content font-bold">
                      <span className={`mr-1.5 font-mono ${theme.textClass}`}>3.</span>
                      Emissões WtW por quilômetro ({breakdown.label})
                    </h3>
                    <span className={`font-mono text-base font-black ${theme.textClass}`}>
                      {formatNumber(breakdown.emissionsGPerKm, 0)} gCO₂eq/km
                    </span>
                  </div>

                  <div className="bg-base-100/90 border-base-300/60 space-y-1.5 rounded-lg border px-3 py-2 font-mono text-xs">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-base-content/80">
                        E × I<sub>WtW</sub>: {formatNumber(breakdown.energyMjPerKm, 2)}{' '}
                        MJ/km × {formatNumber(breakdown.carbonIntensityGPerMj, 2)}{' '}
                        gCO₂eq/MJ
                      </span>
                      <span className="text-base-content font-bold">
                        = {formatNumber(breakdown.emissionsGPerKm, 0)} gCO₂eq/km
                      </span>
                    </div>

                    {breakdown.dieselBlend && (
                      <div className="text-base-content/75 flex flex-wrap items-baseline justify-between gap-2 font-sans text-[11px]">
                        <span>Composição por km da mistura</span>
                        <span className="font-mono">
                          Fóssil:{' '}
                          {formatNumber(breakdown.dieselBlend.fossilEmissionsGPerKm, 0)}{' '}
                          g/km · Biodiesel:{' '}
                          {formatNumber(
                            breakdown.dieselBlend.biodieselEmissionsGPerKm,
                            0
                          )}{' '}
                          g/km
                        </span>
                      </div>
                    )}

                    {breakdown.alt !== 'diesel' && (
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="text-base-content/80 font-sans">
                          Diferença frente ao {dieselLabel} (
                          {formatNumber(breakdown.dieselEmissionsGPerKm, 0)} g/km)
                        </span>
                        <span
                          className={`font-semibold ${
                            breakdown.emissionsDeltaVsDieselGPerKm <= 0
                              ? 'text-success'
                              : 'text-warning'
                          }`}
                        >
                          {breakdown.emissionsDeltaVsDieselGPerKm > 0 ? '+' : ''}
                          {formatNumber(breakdown.emissionsDeltaVsDieselGPerKm, 0)} g/km (
                          {formatSignedPct(breakdown.emissionsDeltaVsDieselPct, 1)})
                        </span>
                      </div>
                    )}
                  </div>

                  <p className="text-base-content/75">
                    Em{' '}
                    <span className="font-mono font-semibold">
                      {formatNumber(breakdown.annualDistanceKm, 0)} km/ano
                    </span>
                    :{' '}
                    <strong className="text-base-content font-mono">
                      {formatNumber(breakdown.annualEmissionsPerVehicleTon, 1)} tCO₂eq/ano
                    </strong>{' '}
                    por veículo
                    {breakdown.fleetSize > 1 && (
                      <>
                        {' '}
                        ·{' '}
                        <strong className="text-base-content font-mono">
                          {formatNumber(breakdown.annualEmissionsFleetTon, 0)} tCO₂eq/ano
                        </strong>{' '}
                        na frota ({breakdown.fleetSize} un)
                      </>
                    )}
                    .
                  </p>
                </section>
              </>
            ) : (
              <>
                {/* Per MJ view — Step 1: Energy base / blend shares */}
                <section className="bg-base-200/35 border-base-300/60 space-y-2 rounded-xl border p-3.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-base-content font-bold">
                      <span className="text-primary mr-1.5 font-mono">1.</span>
                      {breakdown.dieselBlend
                        ? `Conversão volumétrica → energética (${breakdown.label})`
                        : `Base energética e origem do fator (${breakdown.label})`}
                    </h3>
                    <span className="text-base-content font-mono text-sm font-extrabold">
                      {formatNumber(breakdown.energyDensity, 2)} {breakdown.lhvUnit}
                    </span>
                  </div>

                  {breakdown.dieselBlend ? (
                    <>
                      <div className="bg-base-100 border-base-300/60 space-y-1.5 rounded-lg border px-3 py-2 font-mono text-xs">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="text-base-content/80">
                            PCI mistura:{' '}
                            {formatNumber(
                              breakdown.dieselBlend.fossilVolumeShare * 100,
                              0
                            )}
                            % × {formatNumber(breakdown.dieselBlend.fossilLhv, 2)} +{' '}
                            {formatNumber(
                              breakdown.dieselBlend.biodieselVolumeShare * 100,
                              0
                            )}
                            % × {formatNumber(breakdown.dieselBlend.biodieselLhv, 2)}
                          </span>
                          <span className="text-base-content font-semibold">
                            = {formatNumber(breakdown.dieselBlend.blendedLhv, 2)} MJ/L
                          </span>
                        </div>
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="text-base-content/80">
                            Fração energética B100 (e<sub>B100</sub>): (
                            {formatNumber(
                              breakdown.dieselBlend.biodieselVolumeShare * 100,
                              0
                            )}
                            % × {formatNumber(breakdown.dieselBlend.biodieselLhv, 2)}) ÷{' '}
                            {formatNumber(breakdown.dieselBlend.blendedLhv, 2)}
                          </span>
                          <span className="text-base-content font-semibold">
                            {formatNumber(
                              breakdown.dieselBlend.biodieselEnergyShare * 100,
                              1
                            )}
                            %
                          </span>
                        </div>
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="text-base-content/80">
                            Fração energética Diesel A (e<sub>fóssil</sub> = 1 − e
                            <sub>B100</sub>)
                          </span>
                          <span className="text-base-content font-semibold">
                            {formatNumber(
                              breakdown.dieselBlend.fossilEnergyShare * 100,
                              1
                            )}
                            %
                          </span>
                        </div>
                      </div>
                      <p className="text-base-content/75 leading-relaxed">
                        Como o biodiesel B100 tem PCI inferior ao Diesel A (
                        {formatNumber(breakdown.dieselBlend.biodieselLhv, 2)} vs.{' '}
                        {formatNumber(breakdown.dieselBlend.fossilLhv, 2)} MJ/L), o
                        mandato volumétrico de{' '}
                        <span className="font-mono font-semibold">
                          {Math.round(breakdown.dieselBlend.biodieselBlend * 100)}% v/v
                        </span>{' '}
                        corresponde a{' '}
                        <span className="font-mono font-semibold">
                          {formatNumber(
                            breakdown.dieselBlend.biodieselEnergyShare * 100,
                            1
                          )}
                          %
                        </span>{' '}
                        da energia do litro.
                        {breakdown.sources.energyDensity && (
                          <SourceRef
                            id={breakdown.sources.energyDensity}
                            context="PCIs de referência BEN/EPE"
                            className="ml-1.5 align-middle"
                          />
                        )}
                        {breakdown.sources.biodieselBlend && (
                          <SourceRef
                            id={breakdown.sources.biodieselBlend}
                            context="Mandato de biodiesel no diesel comercial"
                            className="ml-1 align-middle"
                          />
                        )}
                      </p>
                    </>
                  ) : (
                    <>
                      <div className="bg-base-100 border-base-300/60 space-y-1.5 rounded-lg border px-3 py-2 font-mono text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-base-content/80 flex items-center gap-1.5 font-sans">
                            <span>Poder calorífico / equivalência (PCI)</span>
                            {breakdown.sources.energyDensity && (
                              <SourceRef
                                id={breakdown.sources.energyDensity}
                                context={`Poder calorífico / equivalência energética — ${breakdown.label}`}
                              />
                            )}
                          </span>
                          <span className="text-base-content font-semibold">
                            {formatNumber(breakdown.energyDensity, 2)} {breakdown.lhvUnit}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-base-content/80 flex items-center gap-1.5 font-sans">
                            <span>
                              {
                                NON_DIESEL_INTENSITY_NOTES[
                                  breakdown.alt as Exclude<AlternativeId, 'diesel'>
                                ].label
                              }
                            </span>
                            {breakdown.sources.carbonIntensity && (
                              <SourceRef
                                id={breakdown.sources.carbonIntensity}
                                context={`Intensidade de carbono WtW — ${breakdown.label}`}
                              />
                            )}
                          </span>
                          <span className="text-base-content font-semibold">
                            {formatNumber(breakdown.carbonIntensityGPerMj, 1)} gCO₂eq/MJ
                          </span>
                        </div>
                      </div>
                      <p className="text-base-content/75 leading-relaxed">
                        {
                          NON_DIESEL_INTENSITY_NOTES[
                            breakdown.alt as Exclude<AlternativeId, 'diesel'>
                          ].note
                        }
                      </p>
                    </>
                  )}
                </section>

                {/* Per MJ view — Step 2: Result intensity */}
                <section
                  className={`space-y-2 rounded-xl border p-3.5 ${theme.surfaceCardClass}`}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-base-content font-bold">
                      <span className={`mr-1.5 font-mono ${theme.textClass}`}>2.</span>
                      Intensidade WtW por energia ({breakdown.label})
                    </h3>
                    <span className={`font-mono text-base font-black ${theme.textClass}`}>
                      {formatNumber(breakdown.carbonIntensityGPerMj, 1)} gCO₂eq/MJ
                    </span>
                  </div>

                  <div className="bg-base-100/90 border-base-300/60 space-y-1.5 rounded-lg border px-3 py-2 font-mono text-xs">
                    {breakdown.dieselBlend ? (
                      <>
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="text-base-content/80">
                            Diesel A:{' '}
                            {formatNumber(
                              breakdown.dieselBlend.fossilEnergyShare * 100,
                              1
                            )}
                            % ×{' '}
                            {formatNumber(breakdown.dieselBlend.fossilCarbonIntensity, 1)}{' '}
                            g/MJ
                          </span>
                          <span className="text-base-content font-semibold">
                            {formatNumber(
                              breakdown.dieselBlend.fossilWeightedIntensity,
                              2
                            )}{' '}
                            g/MJ
                          </span>
                        </div>
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="text-base-content/80">
                            Biodiesel B100:{' '}
                            {formatNumber(
                              breakdown.dieselBlend.biodieselEnergyShare * 100,
                              1
                            )}
                            % ×{' '}
                            {formatNumber(
                              breakdown.dieselBlend.biodieselCarbonIntensity,
                              1
                            )}{' '}
                            g/MJ
                          </span>
                          <span className="text-base-content font-semibold">
                            +{' '}
                            {formatNumber(
                              breakdown.dieselBlend.biodieselWeightedIntensity,
                              2
                            )}{' '}
                            g/MJ
                          </span>
                        </div>
                        <div className="border-base-300/60 flex flex-wrap items-baseline justify-between gap-2 border-t pt-1.5">
                          <span className="text-base-content/80">
                            I<sub>{breakdown.label}</sub> ponderada
                          </span>
                          <span className="text-base-content font-bold">
                            = {formatNumber(breakdown.carbonIntensityGPerMj, 1)} gCO₂eq/MJ
                          </span>
                        </div>
                      </>
                    ) : (
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="text-base-content/80 font-sans">
                          Variação frente ao {dieselLabel} (
                          {formatNumber(breakdown.dieselCarbonIntensityGPerMj, 1)} g/MJ)
                        </span>
                        <span
                          className={`font-semibold ${
                            breakdown.intensityDeltaVsDieselPct <= 0
                              ? 'text-success'
                              : 'text-warning'
                          }`}
                        >
                          {formatSignedPct(breakdown.intensityDeltaVsDieselPct, 1)}
                        </span>
                      </div>
                    )}
                  </div>

                  <p className="text-base-content/75 leading-relaxed">
                    A base por MJ compara apenas o combustível (sem eficiência do motor).
                    Multiplicando pela demanda do veículo (
                    <span className="text-base-content font-mono font-semibold">
                      {formatNumber(breakdown.energyMjPerKm, 2)} MJ/km
                    </span>
                    {breakdown.alt !== 'diesel' && (
                      <>
                        ,{' '}
                        <span className="font-mono">
                          {formatSignedPct(breakdown.energyVsDieselPct, 0)}
                        </span>{' '}
                        vs. {dieselLabel}
                      </>
                    )}
                    ), o resultado por quilômetro é{' '}
                    <strong className="text-base-content font-mono">
                      {formatNumber(breakdown.emissionsGPerKm, 0)} gCO₂eq/km
                    </strong>
                    .
                  </p>
                </section>
              </>
            )
          ) : (
            <p className="text-base-content/75">
              Não foi possível montar a memória de cálculo para os parâmetros atuais.
            </p>
          )}
        </div>

        {/* Footer */}
        <footer className="border-base-300/70 bg-base-200/35 flex shrink-0 flex-wrap items-center justify-between gap-2 border-t px-5 py-3">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <a
              href={METHODOLOGY_DOC_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="link link-primary inline-flex items-center gap-1 font-semibold"
            >
              <span>Metodologia completa (GitHub)</span>
              <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="sr-only"> (abre em nova aba)</span>
            </a>
            <a href={`${baseUrl}fontes/`} className="link link-primary font-semibold">
              Catálogo de fontes
            </a>
          </div>

          <button
            type="button"
            onClick={requestClose}
            className="btn btn-sm btn-primary font-semibold"
          >
            Fechar
          </button>
        </footer>
      </div>
    </dialog>
  );
};
