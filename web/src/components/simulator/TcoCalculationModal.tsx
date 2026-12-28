import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calculator, ExternalLink, X } from 'lucide-react';
import { FUEL_ORDER, FUEL_THEME, getDieselLabel } from '../../lib/theme/fuels';
import { formatFleetCount, SEGMENT_META } from '../../lib/theme/segments';
import type {
  AlternativeId,
  SimulationParameters,
  VehicleSegmentId,
} from '../../lib/types/parameters';
import type { SimulationResults } from '../../lib/types/scenario';
import { formatCurrency, formatNumber } from '../../lib/utils/format';
import { buildTcoCalculationBreakdown } from './tcoCalculationModel';

type DetailMode = 'compact' | 'detailed';

interface TcoCalculationModalProps {
  open: boolean;
  initialAlt?: AlternativeId;
  onClose: () => void;
  params: SimulationParameters;
  results: SimulationResults;
  fleetSize: number;
  segment?: VehicleSegmentId;
}

const METHODOLOGY_DOC_URL =
  'https://github.com/lucas-rollin/rota-energetica/blob/main/docs/metodologia.md';

export const TcoCalculationModal: React.FC<TcoCalculationModalProps> = ({
  open,
  initialAlt = 'diesel',
  onClose,
  params,
  results,
  fleetSize,
  segment = 'truck',
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const [selectedAlt, setSelectedAlt] = useState<AlternativeId>(initialAlt);
  const [mode, setMode] = useState<DetailMode>('compact');

  // Reset selected fuel & compact view each time the modal opens
  const [prevOpen, setPrevOpen] = useState(false);
  if (open && !prevOpen) {
    setPrevOpen(true);
    setSelectedAlt(initialAlt);
    setMode('compact');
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
    const result = results[selectedAlt];
    if (!result) return null;
    try {
      return buildTcoCalculationBreakdown(params, result, selectedAlt, fleetSize);
    } catch {
      return null;
    }
  }, [params, results, selectedAlt, fleetSize]);

  const dieselLabel = getDieselLabel(params.general.biodiesel_blend.value);
  const theme = FUEL_THEME[selectedAlt];
  const isDetailed = mode === 'detailed';

  const baseUrl = import.meta.env.BASE_URL.endsWith('/')
    ? import.meta.env.BASE_URL
    : `${import.meta.env.BASE_URL}/`;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="tco-calculation-modal-title"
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
                id="tco-calculation-modal-title"
                className="text-base-content text-sm font-extrabold tracking-tight sm:text-base"
              >
                Memória de cálculo do TCO
              </h2>
              {breakdown && (
                <p className="text-base-content/75 mt-0.5 font-mono text-xs">
                  {breakdown.horizonYears} {breakdown.horizonYears === 1 ? 'ano' : 'anos'}{' '}
                  · taxa {formatNumber(breakdown.discountRate * 100, 1)}% a.a. · fator VP{' '}
                  {formatNumber(breakdown.pvifa, 3)}×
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
            aria-label="Fechar memória de cálculo"
            className="btn btn-ghost btn-xs btn-circle shrink-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>

        {/* Fuel selector + Compact/Detailed toggle */}
        <div className="border-base-300/60 bg-base-100 flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-b px-5 py-2.5">
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Selecionar combustível para inspeção do cálculo"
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

          <div
            className="join"
            role="group"
            aria-label="Nível de detalhe da memória de cálculo"
          >
            <button
              type="button"
              aria-pressed={!isDetailed}
              onClick={() => setMode('compact')}
              className={`join-item btn btn-xs font-semibold ${
                !isDetailed ? 'btn-primary' : 'btn-outline border-base-300'
              }`}
            >
              Resumo
            </button>
            <button
              type="button"
              aria-pressed={isDetailed}
              onClick={() => setMode('detailed')}
              className={`join-item btn btn-xs font-semibold ${
                isDetailed ? 'btn-primary' : 'btn-outline border-base-300'
              }`}
            >
              Detalhado
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 space-y-3.5 overflow-y-auto overscroll-contain px-5 py-4 text-xs">
          {breakdown ? (
            <>
              {/* Step 1: Operational Cost per km */}
              <section className="bg-base-200/35 border-base-300/60 space-y-2 rounded-xl border p-3.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-base-content font-bold">
                    <span className="text-primary mr-1.5 font-mono">1.</span>
                    Custo operacional por km (C<sub>op</sub>)
                  </h3>
                  <span className="text-base-content font-mono text-sm font-extrabold">
                    {formatCurrency(breakdown.operationalCostPerKm, 2)}/km
                  </span>
                </div>

                <div className="bg-base-100 border-base-300/60 space-y-1.5 rounded-lg border px-3 py-2 font-mono text-xs">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                    <span className="text-base-content/80">
                      Energia: {formatCurrency(breakdown.energyPrice, 2)}/
                      {breakdown.energyUnit} ÷{' '}
                      {formatNumber(breakdown.effectiveConsumption, 2)}{' '}
                      {breakdown.consumptionUnit}
                    </span>
                    <span className="text-base-content font-semibold">
                      {formatCurrency(breakdown.energyCostPerKm, 2)}/km
                    </span>
                  </div>

                  {breakdown.biomethaneDerivation && (
                    <div className="text-base-content/75 font-sans text-[11px]">
                      Rendimento derivado do GNV: C<sub>bio</sub> ={' '}
                      <span className="font-mono">
                        {formatNumber(breakdown.biomethaneDerivation.gnvConsumption, 2)} ×
                        ({formatNumber(breakdown.biomethaneDerivation.bioLhv, 1)} /{' '}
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

                  {breakdown.arla && (
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                      <span className="text-base-content/80">
                        ARLA 32: ({formatNumber(breakdown.arla.ratio * 100, 1)}% ×{' '}
                        {formatCurrency(breakdown.arla.price, 2)}/L) ÷{' '}
                        {formatNumber(breakdown.rawConsumption, 2)} km/L
                      </span>
                      <span className="text-base-content font-semibold">
                        + {formatCurrency(breakdown.arlaCostPerKm, 2)}/km
                      </span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                    <span className="text-base-content/80">Manutenção &amp; pneus</span>
                    <span className="text-base-content font-semibold">
                      + {formatCurrency(breakdown.maintenanceCostPerKm, 2)}/km
                    </span>
                  </div>
                </div>

                <p className="text-base-content/75">
                  Em{' '}
                  <span className="font-mono font-semibold">
                    {formatNumber(breakdown.annualDistanceKm, 0)} km/ano
                  </span>
                  , o desembolso operacional anual é{' '}
                  <strong className="text-base-content font-mono">
                    {formatCurrency(breakdown.annualOperationalCost, 0)}/ano
                  </strong>
                  .
                </p>
              </section>

              {/* Step 2: Present Value of OPEX */}
              <section className="bg-base-200/35 border-base-300/60 space-y-2 rounded-xl border p-3.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-base-content font-bold">
                    <span className="text-primary mr-1.5 font-mono">2.</span>
                    Valor presente da operação (VP<sub>op</sub>)
                  </h3>
                  <span className="text-base-content font-mono text-sm font-extrabold">
                    {formatCurrency(breakdown.pvOperational, 0)}
                  </span>
                </div>

                <div className="bg-base-100 border-base-300/60 flex flex-wrap items-baseline justify-between gap-2 rounded-lg border px-3 py-2 font-mono text-xs">
                  <span className="text-base-content/80">
                    {formatCurrency(breakdown.annualOperationalCost, 0)}/ano ×{' '}
                    {formatNumber(breakdown.pvifa, 4)} (PVIFA)
                  </span>
                  <span className="text-base-content font-semibold">
                    = {formatCurrency(breakdown.pvOperational, 0)}
                  </span>
                </div>

                {isDetailed && (
                  <div className="space-y-1.5 pt-0.5">
                    <p className="text-base-content/75 leading-relaxed">
                      Fator de anuidade (fluxos ao fim de cada ano t = 1..
                      {breakdown.horizonYears}):{' '}
                      <span className="text-base-content font-mono font-semibold">
                        {Math.abs(breakdown.discountRate) < 1e-12
                          ? `PVIFA = h = ${breakdown.horizonYears}`
                          : `PVIFA = [1 − (1 + ${formatNumber(breakdown.discountRate, 3)})⁻${breakdown.horizonYears}] / ${formatNumber(breakdown.discountRate, 3)} = ${formatNumber(breakdown.pvifa, 4)}`}
                      </span>
                    </p>
                    <div className="flex flex-wrap gap-2 text-[11px]">
                      <span className="bg-base-100 border-base-300/70 rounded-md border px-2 py-0.5 font-mono">
                        VP Energia: {formatCurrency(breakdown.pvEnergy, 0)}
                      </span>
                      {breakdown.pvArla > 0 && (
                        <span className="bg-base-100 border-base-300/70 rounded-md border px-2 py-0.5 font-mono">
                          VP ARLA: {formatCurrency(breakdown.pvArla, 0)}
                        </span>
                      )}
                      <span className="bg-base-100 border-base-300/70 rounded-md border px-2 py-0.5 font-mono">
                        VP Manutenção: {formatCurrency(breakdown.pvMaintenance, 0)}
                      </span>
                    </div>
                  </div>
                )}
              </section>

              {/* Step 3: Net CAPEX */}
              <section className="bg-base-200/35 border-base-300/60 space-y-2 rounded-xl border p-3.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-base-content font-bold">
                    <span className="text-primary mr-1.5 font-mono">3.</span>
                    Investimento líquido (CAPEX − VP<sub>res</sub>)
                  </h3>
                  <span className="text-base-content font-mono text-sm font-extrabold">
                    {formatCurrency(breakdown.netInvestment, 0)}
                  </span>
                </div>

                <div className="bg-base-100 border-base-300/60 space-y-1.5 rounded-lg border px-3 py-2 font-mono text-xs">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-base-content/80">
                      {SEGMENT_META[segment].modalAcquisitionLabel}
                    </span>
                    <span className="text-base-content font-semibold">
                      {formatCurrency(breakdown.vehiclePurchasePrice, 0)}
                    </span>
                  </div>

                  {breakdown.infrastructureCapexUnit > 0 && (
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-base-content/80">
                        Infraestrutura por veículo (I<sub>unit</sub>)
                      </span>
                      <span className="text-base-content font-semibold">
                        + {formatCurrency(breakdown.infrastructureCapexUnit, 0)}
                      </span>
                    </div>
                  )}

                  {breakdown.infrastructureCapexFixedPerVehicle > 0 && (
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-base-content/80">
                        Infraestrutura fixa diluída (
                        {formatCurrency(breakdown.infrastructureCapexTotal, 0)} ÷{' '}
                        {breakdown.fleetSize})
                      </span>
                      <span className="text-base-content font-semibold">
                        +{' '}
                        {formatCurrency(breakdown.infrastructureCapexFixedPerVehicle, 0)}
                      </span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-base-content/80">
                      Revenda residual em VP (
                      {Math.round(breakdown.residualValueRatio * 100)}% de V₀ no ano{' '}
                      {breakdown.horizonYears})
                    </span>
                    <span className="text-success font-semibold">
                      − {formatCurrency(breakdown.pvResidual, 0)}
                    </span>
                  </div>
                </div>

                {breakdown.depotPower && breakdown.depotPower.isHvUnpriced && (
                  <p className="border-error/40 bg-error/10 text-base-content rounded-lg border px-2.5 py-2 text-[11px] leading-snug">
                    <strong>Alerta de alta tensão:</strong> a frota de{' '}
                    {formatFleetCount(breakdown.fleetSize, segment)} demanda{' '}
                    <span className="font-mono font-bold">
                      {formatNumber(breakdown.depotPower.bevRequiredPowerMw, 2)} MW
                    </span>{' '}
                    em janela de{' '}
                    {formatNumber(
                      breakdown.depotPower.chargingWindowHours,
                      Number.isInteger(breakdown.depotPower.chargingWindowHours) ? 0 : 1
                    )}{' '}
                    h (acima do teto de 4,0 MW em média tensão),{' '}
                    {breakdown.depotPower.isHvMissingOnlyFixedSubstation
                      ? 'mas a subestação/ramal fixo de alta tensão (I_base) está em R$ 0.'
                      : 'mas o CAPEX elétrico de garagem está em R$ 0.'}
                  </p>
                )}

                {isDetailed && (
                  <p className="text-base-content/75 leading-relaxed">
                    Valor residual nominal:{' '}
                    <span className="text-base-content font-mono font-semibold">
                      {Math.round(breakdown.residualValueRatio * 100)}% ×{' '}
                      {formatCurrency(breakdown.vehiclePurchasePrice, 0)} ={' '}
                      {formatCurrency(breakdown.nominalResidualValue, 0)}
                    </span>
                    , trazido a valor presente por{' '}
                    <span className="text-base-content font-mono font-semibold">
                      (1 + r)⁻{breakdown.horizonYears} ={' '}
                      {formatNumber(breakdown.residualDiscountFactor, 4)}
                    </span>
                    . A revenda incide apenas sobre o veículo (sem residual sobre
                    infraestrutura de base).
                  </p>
                )}
              </section>

              {/* Step 4: Final TCO & Levelized Cost */}
              <section
                className={`space-y-2 rounded-xl border p-3.5 ${theme.surfaceCardClass}`}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-base-content font-bold">
                    <span className={`mr-1.5 font-mono ${theme.textClass}`}>4.</span>
                    TCO descontado e Custo Nivelado ({breakdown.label})
                  </h3>
                  <span className={`font-mono text-base font-black ${theme.textClass}`}>
                    {formatCurrency(breakdown.tcoPerVehicle, 0)}
                  </span>
                </div>

                <div className="bg-base-100/90 border-base-300/60 space-y-1.5 rounded-lg border px-3 py-2 font-mono text-xs">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-base-content/80">
                      {breakdown.payloadCapacity &&
                      breakdown.payloadCapacity.capacityCostPv > 1e-6
                        ? `TCO direto = ${formatCurrency(breakdown.netInvestment, 0)} + ${formatCurrency(breakdown.pvOperational, 0)}`
                        : `TCO = ${formatCurrency(breakdown.netInvestment, 0)} + ${formatCurrency(breakdown.pvOperational, 0)}`}
                    </span>
                    <span className="text-base-content font-bold">
                      {formatCurrency(breakdown.directTcoPerVehicle, 0)}/un
                    </span>
                  </div>

                  {breakdown.payloadCapacity &&
                    breakdown.payloadCapacity.capacityCostPv > 1e-6 && (
                      <>
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="text-base-content/80">
                            Carga útil (
                            {formatNumber(breakdown.payloadCapacity.dieselPayloadKg, 0)} ÷{' '}
                            {formatNumber(
                              breakdown.payloadCapacity.effectivePayloadKg,
                              0
                            )}{' '}
                            kg = {formatNumber(breakdown.payloadCapacity.multiplier, 3)}×
                            · +{formatNumber(breakdown.payloadCapacity.extraCostPct, 1)}%)
                          </span>
                          <span className="text-warning font-semibold">
                            +{' '}
                            {formatCurrency(breakdown.payloadCapacity.capacityCostPv, 0)}
                          </span>
                        </div>
                        <div className="border-base-300/50 flex flex-wrap items-baseline justify-between gap-2 border-t pt-1.5">
                          <span className="text-base-content/80">
                            TCO equivalente (mesma carga líquida)
                          </span>
                          <span className="text-base-content font-bold">
                            {formatCurrency(breakdown.tcoPerVehicle, 0)}/un
                          </span>
                        </div>
                      </>
                    )}

                  {breakdown.fleetSize > 1 && (
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-base-content/80">
                        Total da frota ({formatFleetCount(breakdown.fleetSize, segment)})
                      </span>
                      <span className="text-base-content font-bold">
                        {formatCurrency(breakdown.tcoFleet, 0)}
                      </span>
                    </div>
                  )}

                  <div className="border-base-300/50 flex flex-wrap items-baseline justify-between gap-2 border-t pt-1.5">
                    <span className="text-base-content/80">
                      Custo nivelado = {formatCurrency(breakdown.tcoPerVehicle, 0)} ÷{' '}
                      {formatNumber(breakdown.levelizedKm, 0)} km desc.
                    </span>
                    <span className="text-base-content font-extrabold">
                      {formatCurrency(breakdown.levelizedCostPerKm, 2)}/km
                    </span>
                  </div>
                </div>

                {isDetailed && (
                  <p className="text-base-content/75 leading-relaxed">
                    Os quilômetros descontados (
                    <span className="text-base-content font-mono font-semibold">
                      D × PVIFA = {formatNumber(breakdown.levelizedKm, 0)} km
                    </span>{' '}
                    vs.{' '}
                    <span className="font-mono">
                      {formatNumber(breakdown.nominalTotalKm, 0)} km
                    </span>{' '}
                    nominais) mantêm consistência financeira entre numerador e denominador
                    (mesmo princípio do LCOE): se a tarifa de energia e a manutenção
                    fossem constantes em termos reais, o custo nivelado equivale à receita
                    constante por km necessária para cobrir todo o TCO.
                  </p>
                )}
              </section>

              {/* Detailed-only: Year-by-year PV ledger + Payback/Sensitivity notes */}
              {isDetailed && (
                <>
                  <section className="bg-base-100 border-base-300/70 space-y-2.5 rounded-xl border p-3.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="text-base-content font-bold">
                        Fluxo de caixa descontado ano a ano (por veículo)
                      </h3>
                      <span className="text-base-content/75 font-mono text-[11px]">
                        Taxa real r = {formatNumber(breakdown.discountRate * 100, 1)}%
                        a.a.
                      </span>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="table-xs table w-full">
                        <caption className="sr-only">
                          Fluxo de caixa nominal e valor presente ano a ano do TCO de{' '}
                          {breakdown.label}
                        </caption>
                        <thead>
                          <tr className="bg-base-200/50 border-base-300/70 text-base-content/75 border-b text-[11px] uppercase">
                            <th scope="col">Ano</th>
                            <th scope="col">Evento</th>
                            <th scope="col" className="text-right">
                              Fluxo nominal
                            </th>
                            <th scope="col" className="text-right">
                              Fator 1/(1+r)ᵗ
                            </th>
                            <th scope="col" className="text-right">
                              Valor presente
                            </th>
                            <th scope="col" className="text-right">
                              VP acumulado
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-base-300/50 divide-y font-mono text-xs">
                          {breakdown.ledgerRows.map((row) => (
                            <tr
                              key={row.id}
                              className={
                                row.kind === 'residual'
                                  ? 'bg-success/5'
                                  : row.kind === 'payload'
                                    ? 'bg-warning/10'
                                    : undefined
                              }
                            >
                              <td className="font-semibold whitespace-nowrap">
                                {row.kind === 'payload' ? '—' : `t = ${row.year}`}
                              </td>
                              <td className="font-sans text-xs">{row.label}</td>
                              <td
                                className={`text-right whitespace-nowrap ${
                                  row.nominalFlow < 0 ? 'text-success font-semibold' : ''
                                }`}
                              >
                                {row.nominalFlow < 0 ? '−' : ''}
                                {formatCurrency(Math.abs(row.nominalFlow), 0)}
                              </td>
                              <td className="text-base-content/75 text-right whitespace-nowrap">
                                {row.kind === 'payload'
                                  ? '—'
                                  : formatNumber(row.discountFactor, 4)}
                              </td>
                              <td
                                className={`text-right font-semibold whitespace-nowrap ${
                                  row.presentValue < 0 ? 'text-success' : ''
                                }`}
                              >
                                {row.presentValue < 0 ? '−' : ''}
                                {formatCurrency(Math.abs(row.presentValue), 0)}
                              </td>
                              <td className="text-base-content/80 text-right whitespace-nowrap">
                                {formatCurrency(row.cumulativePv, 0)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="border-base-300 bg-base-200/45 border-t-2 font-mono text-xs font-extrabold">
                            <td colSpan={2} className="font-sans">
                              Total TCO (por veículo)
                            </td>
                            <td className="text-right whitespace-nowrap">
                              {formatCurrency(breakdown.ledgerTotals.nominalFlow, 0)}
                            </td>
                            <td className="text-right">—</td>
                            <td className="text-right whitespace-nowrap">
                              {formatCurrency(breakdown.ledgerTotals.presentValue, 0)}
                            </td>
                            <td className="text-right whitespace-nowrap">
                              {formatCurrency(breakdown.tcoPerVehicle, 0)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </section>

                  <section className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="bg-base-200/35 border-base-300/60 space-y-1 rounded-xl border p-3">
                      <h3 className="text-base-content text-xs font-bold">
                        Payback descontado
                      </h3>
                      <p className="text-base-content/75 leading-relaxed">
                        A curva acumula desembolso inicial (V₀ + I<sub>unit</sub> + I
                        <sub>base</sub>/N) + OPEX descontado a cada ano e encontra o
                        cruzamento exato com o {dieselLabel}. A revenda residual (−VP
                        <sub>res</sub>) entra como crédito terminal no ano{' '}
                        {breakdown.horizonYears}.
                      </p>
                    </div>
                    <div className="bg-base-200/35 border-base-300/60 space-y-1 rounded-xl border p-3">
                      <h3 className="text-base-content text-xs font-bold">
                        Sensibilidade (Tornado)
                      </h3>
                      <p className="text-base-content/75 leading-relaxed">
                        Varia uma premissa por vez em torno do cenário ativo (±20% diesel,
                        energia da alternativa, aquisição, manutenção e rodagem, ±15 p.p.
                        residual e ±3 p.p. taxa de desconto), medindo o deslocamento na
                        diferença de TCO frente ao Diesel.
                      </p>
                    </div>
                  </section>
                </>
              )}
            </>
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
