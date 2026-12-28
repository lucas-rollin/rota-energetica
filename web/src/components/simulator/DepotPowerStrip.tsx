import React, { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  PlugZap,
  RotateCcw,
  Zap,
} from 'lucide-react';
import {
  getIllustrativeBevDepotCapex,
  MV_STANDARD_CEILING_MW,
  MV_UPPER_CEILING_MW,
  type DepotGridTier,
  type DepotPowerEstimate,
} from '../../lib/calc/depotPower';
import { formatFleetCount } from '../../lib/theme/segments';
import type { VehicleSegmentId } from '../../lib/types/parameters';
import { formatCurrency, formatNumber } from '../../lib/utils/format';
import { SourceRef } from '../common/SourceRef';

interface DepotPowerStripProps {
  estimate: DepotPowerEstimate;
  segment?: VehicleSegmentId;
  onChargingWindowChange: (hours: number) => void;
  onApplyElectricDepotReference: (unitCapex: number, fixedCapex: number) => void;
}

const WINDOW_QUICK_OPTIONS = [4, 6, 8] as const;

const TIER_META: Record<
  DepotGridTier,
  { label: string; badgeClass: string; containerClass: string }
> = {
  mv_standard: {
    label: 'Média tensão (A4)',
    badgeClass: 'badge-ghost border-base-300 text-base-content/80',
    containerClass: 'border-base-300/70 bg-base-100',
  },
  mv_ceiling: {
    label: 'Limite MT (2,5–4 MW)',
    badgeClass: 'badge-warning',
    containerClass: 'border-warning/50 bg-warning/10',
  },
  hv_required: {
    label: 'Alta tensão (>4 MW)',
    badgeClass: 'badge-error',
    containerClass: 'border-error/45 bg-error/10',
  },
};

function formatPowerValue(mw: number): string {
  if (!Number.isFinite(mw) || mw <= 0) return '0 kW';
  if (mw < 1) {
    return `${formatNumber(mw * 1000, 0)} kW`;
  }
  return `${formatNumber(mw, 2)} MW`;
}

export const DepotPowerStrip: React.FC<DepotPowerStripProps> = ({
  estimate,
  segment = 'truck',
  onChargingWindowChange,
  onApplyElectricDepotReference,
}) => {
  const [showDetails, setShowDetails] = useState(false);

  const tier = TIER_META[estimate.gridTier];
  const fleetLabel = formatFleetCount(estimate.fleetSize, segment);
  const unitNoun = segment === 'bus' ? 'ônibus' : 'caminhão';
  const refCapex = getIllustrativeBevDepotCapex(
    segment,
    estimate.gridTier,
    estimate.fleetSize
  );
  const isCustomWindow = !WINDOW_QUICK_OPTIONS.includes(
    estimate.chargingWindowHours as (typeof WINDOW_QUICK_OPTIONS)[number]
  );
  const windowLabel = formatNumber(
    estimate.chargingWindowHours,
    Number.isInteger(estimate.chargingWindowHours) ? 0 : 1
  );

  // Quiet single-row presentation at rest (MV standard with R$ 0 BEV infra);
  // surface the status row only when crossing MV ceilings or when BEV infra is active.
  const hasElevatedStatus =
    estimate.gridTier !== 'mv_standard' || !estimate.isBevInfraUnpriced;

  const refTooltip =
    refCapex.fixedCapex > 0
      ? `Preenche referência ilustrativa elétrica (I20): ${formatCurrency(refCapex.unitCapex, 0)}/un (carregadores/baias) + ${formatCurrency(refCapex.fixedCapex, 0)} (subestação/ramal AT para ${fleetLabel}).`
      : `Preenche referência ilustrativa elétrica em média tensão (I20): ${formatCurrency(refCapex.unitCapex, 0)}/un (carregadores/baias, sem subestação AT).`;

  const handleSyncToCurrentTier = () => {
    const unitToKeep =
      estimate.bevInfraUnit > 0 ? estimate.bevInfraUnit : refCapex.unitCapex;
    onApplyElectricDepotReference(unitToKeep, refCapex.fixedCapex);
  };

  return (
    <section
      aria-label="Dimensionamento de potência elétrica na garagem"
      className={`rounded-xl border px-3.5 py-2 text-xs transition-colors ${tier.containerClass}`}
    >
      {/* Primary compact row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <Zap className="text-primary h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="text-base-content">Garagem elétrica</span>
          </span>
          <span className="text-base-content font-mono text-sm font-black">
            {formatPowerValue(estimate.bevRequiredPowerMw)}
          </span>
          <span className="text-base-content/75 font-mono text-[11px]">
            ({windowLabel}h · {fleetLabel})
          </span>
          <span className={`badge badge-sm font-semibold ${tier.badgeClass}`}>
            {tier.label}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {estimate.isBevInfraUnpriced ? (
            <button
              type="button"
              title={refTooltip}
              onClick={() =>
                onApplyElectricDepotReference(refCapex.unitCapex, refCapex.fixedCapex)
              }
              className={`btn btn-xs shrink-0 gap-1 font-semibold ${
                estimate.isHvUnpriced
                  ? 'btn-outline border-error/50 bg-base-100 hover:bg-error/10'
                  : 'btn-outline border-base-300 bg-base-100 hover:bg-base-200'
              }`}
            >
              <PlugZap className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Aplicar ref. infra elétrica</span>
            </button>
          ) : (
            <>
              {estimate.isHvMissingOnlyFixedSubstation && (
                <button
                  type="button"
                  title={refTooltip}
                  onClick={handleSyncToCurrentTier}
                  className="btn btn-xs btn-outline border-error/50 bg-base-100 hover:bg-error/10 gap-1 font-semibold"
                >
                  <PlugZap className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>Atualizar p/ AT</span>
                </button>
              )}
              {estimate.isMvWithStaleFixedSubstation && (
                <button
                  type="button"
                  title={refTooltip}
                  onClick={handleSyncToCurrentTier}
                  className="btn btn-xs btn-outline border-warning/60 bg-base-100 hover:bg-warning/10 gap-1 font-semibold"
                >
                  <PlugZap className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>Atualizar p/ MT</span>
                </button>
              )}
              <button
                type="button"
                title="Zera o CAPEX elétrico de garagem (I_unit = R$ 0 e I_base = R$ 0)"
                onClick={() => onApplyElectricDepotReference(0, 0)}
                className="btn btn-xs btn-ghost text-base-content/75 hover:text-base-content gap-1 font-semibold"
              >
                <RotateCcw className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>Zerar</span>
              </button>
            </>
          )}

          <button
            type="button"
            aria-expanded={showDetails}
            onClick={() => setShowDetails((prev) => !prev)}
            className="btn btn-xs btn-ghost text-base-content/75 hover:text-base-content gap-0.5 font-semibold"
          >
            <span>Detalhes</span>
            {showDetails ? (
              <ChevronUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Contextual status line: shown only when crossing MV ceilings or when BEV infra is active */}
      {hasElevatedStatus && (
        <p className="text-base-content/85 mt-1.5 flex items-start gap-1.5 text-[11px] leading-snug">
          {(estimate.isHvUnpriced || estimate.isMvWithStaleFixedSubstation) && (
            <AlertTriangle
              className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                estimate.isHvUnpriced ? 'text-error' : 'text-warning'
              }`}
              aria-hidden="true"
            />
          )}
          <span>
            {estimate.isBevInfraUnpriced ? (
              estimate.isHvUnpriced ? (
                'Acima de 4 MW exige subestação/ramal em alta tensão (fora da tarifa A4 Verde); CAPEX elétrico está em R$ 0 no TCO.'
              ) : (
                'Próximo ao limite prático de média tensão (2,5–4 MW); CAPEX elétrico de garagem está em R$ 0 no TCO.'
              )
            ) : (
              <>
                <strong>CAPEX elétrico de garagem ativo no TCO:</strong>{' '}
                <span className="font-mono font-semibold">
                  {formatCurrency(estimate.bevInfraPerVehicle, 0)}/un
                </span>{' '}
                (frota:{' '}
                <span className="font-mono font-semibold">
                  {formatCurrency(estimate.bevInfraTotal, 0)}
                </span>
                )
                {estimate.isHvMissingOnlyFixedSubstation && (
                  <span className="text-error font-medium">
                    {' '}
                    · Acima de 4 MW sem subestação fixa (I<sub>base</sub> = R$ 0).
                  </span>
                )}
                {estimate.isMvWithStaleFixedSubstation && (
                  <span className="text-warning font-medium">
                    {' '}
                    · Frota cabe em média tensão (≤ 4 MW), mas mantém{' '}
                    {formatCurrency(estimate.bevInfraFixed, 0)} em subestação fixa.
                  </span>
                )}
              </>
            )}
          </span>
        </p>
      )}

      {/* Progressive disclosure: charging window, detailed MW/gas telemetry, and provenance */}
      {showDetails && (
        <div className="border-base-300/60 mt-2 space-y-2 border-t pt-2 text-[11px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-base-content/80 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                Energia:{' '}
                <strong className="text-base-content font-mono">
                  {formatNumber(estimate.bevDailyEnergyMwh, 2)} MWh/dia
                </strong>{' '}
                ({formatNumber(estimate.bevPowerPerVehicleKw, 0)} kW/{unitNoun} · recarga
                gerenciada)
              </span>
              <span>
                Teto MT ({formatNumber(MV_STANDARD_CEILING_MW, 1)}–
                {formatNumber(MV_UPPER_CEILING_MW, 0)} MW):{' '}
                <strong className="text-base-content font-mono">
                  ~{estimate.maxVehiclesMvStandard}–{estimate.maxVehiclesMvUpper} un
                </strong>
              </span>
              {estimate.gasCompressionPowerMw > 0 && (
                <span>
                  Compressão gás:{' '}
                  <strong className="text-base-content font-mono">
                    {formatPowerValue(estimate.gasCompressionPowerMw)}
                  </strong>{' '}
                  ({formatNumber(estimate.bevToGasPowerRatio, 0)}× menor)
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-base-content/75 font-medium">Janela:</span>
              <div
                className="inline-flex items-center gap-1"
                role="group"
                aria-label="Janela diária de recarga na garagem"
              >
                {WINDOW_QUICK_OPTIONS.map((hours) => {
                  const active = Math.abs(estimate.chargingWindowHours - hours) < 1e-6;
                  return (
                    <button
                      key={hours}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChargingWindowChange(hours)}
                      className={`cursor-pointer rounded border px-1.5 py-0.5 font-mono text-[11px] font-bold transition-colors ${
                        active
                          ? 'border-primary bg-primary text-primary-content'
                          : 'border-base-300 bg-base-100 text-base-content/80 hover:bg-base-200'
                      }`}
                    >
                      {hours}h
                    </button>
                  );
                })}
                {isCustomWindow && (
                  <span className="text-primary font-mono text-[11px] font-bold">
                    {formatNumber(estimate.chargingWindowHours, 1)}h
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="text-base-content/75 flex flex-wrap items-center gap-1.5">
            <span>
              Potência média contínua sobre rodagem anual (D ÷ 365); picos sem gestão de
              carga podem ser maiores.
            </span>
            <SourceRef
              id="I19"
              context="Enquadramento regulatório de conexão em média tensão (Grupo A / Subgrupo A4 até 2,5 MW — REN ANEEL nº 1.000/2021)"
            />
            <SourceRef
              id="I20"
              context="Teto operacional de média tensão (~4,0 MW), janela noturna e referências ilustrativas de CAPEX de garagem elétrica (ICCT/ZEBRA, NREL V13 e operação BR)"
            />
          </div>
        </div>
      )}
    </section>
  );
};
