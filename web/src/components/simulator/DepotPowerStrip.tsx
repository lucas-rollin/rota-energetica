import React, { useMemo } from 'react';
import { AlertTriangle, PlugZap, Zap } from 'lucide-react';
import {
  calculateDepotPower,
  getIllustrativeBevDepotCapex,
  MV_STANDARD_CEILING_MW,
  MV_UPPER_CEILING_MW,
  type DepotGridTier,
} from '../../lib/calc/depotPower';
import { formatFleetCount } from '../../lib/theme/segments';
import type { SimulationParameters, VehicleSegmentId } from '../../lib/types/parameters';
import { formatCurrency, formatNumber } from '../../lib/utils/format';
import { SourceRef } from '../common/SourceRef';

interface DepotPowerStripProps {
  params: SimulationParameters;
  fleetSize: number;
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
    badgeClass: 'badge-success',
    containerClass: 'border-base-300/75 bg-base-100',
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
  params,
  fleetSize,
  segment = 'truck',
  onChargingWindowChange,
  onApplyElectricDepotReference,
}) => {
  const estimate = useMemo(
    () => calculateDepotPower(params, fleetSize),
    [params, fleetSize]
  );

  const tier = TIER_META[estimate.gridTier];
  const fleetLabel = formatFleetCount(estimate.fleetSize, segment);
  const unitNoun = segment === 'bus' ? 'ônibus' : 'caminhão';
  const refCapex = getIllustrativeBevDepotCapex(segment, estimate.gridTier);
  const isCustomWindow = !WINDOW_QUICK_OPTIONS.includes(
    estimate.chargingWindowHours as (typeof WINDOW_QUICK_OPTIONS)[number]
  );

  const refTooltip =
    refCapex.fixedCapex > 0
      ? `Preenche referência ilustrativa elétrica: ${formatCurrency(refCapex.unitCapex, 0)}/un (carregadores/baias) + ${formatCurrency(refCapex.fixedCapex, 0)} (subestação/ramal AT).`
      : `Preenche referência ilustrativa elétrica em média tensão: ${formatCurrency(refCapex.unitCapex, 0)}/un (carregadores/baias).`;

  return (
    <section
      aria-label="Dimensionamento de potência elétrica na garagem"
      className={`rounded-xl border px-3.5 py-2.5 text-xs transition-colors ${tier.containerClass}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Zap className="text-primary h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="text-base-content font-bold">
            Potência elétrica na garagem ({fleetLabel})
          </span>
          <span className={`badge badge-sm font-bold ${tier.badgeClass}`}>
            {tier.label}
          </span>
          <SourceRef
            id="I19"
            context="Limites de conexão em média tensão (2,5 MW REN ANEEL 1.000/2021 / ICCT-ZEBRA; teto operacional 4,0 MW) e transição para alta tensão"
          />
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-base-content/75 text-[11px] font-medium">Janela:</span>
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

      <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-base-content font-mono text-base font-black">
            {formatPowerValue(estimate.bevRequiredPowerMw)}
          </span>
          <span className="text-base-content/80 font-mono text-[11px]">
            ({formatNumber(estimate.bevDailyEnergyMwh, 2)} MWh/dia ·{' '}
            {formatNumber(estimate.bevPowerPerVehicleKw, 0)} kW/{unitNoun})
          </span>
        </div>

        <div className="text-base-content/80 text-[11px]">
          Teto MT ({formatNumber(MV_STANDARD_CEILING_MW, 1)}–
          {formatNumber(MV_UPPER_CEILING_MW, 0)} MW):{' '}
          <span className="text-base-content font-mono font-semibold">
            ~{estimate.maxVehiclesMvStandard}–{estimate.maxVehiclesMvUpper} un
          </span>
          {estimate.gasCompressionPowerMw > 0 && (
            <>
              {' '}
              · Compressão gás:{' '}
              <span className="text-base-content font-mono font-semibold">
                {formatPowerValue(estimate.gasCompressionPowerMw)}
              </span>{' '}
              ({formatNumber(estimate.bevToGasPowerRatio, 0)}× menor)
            </>
          )}
        </div>
      </div>

      <div className="border-base-300/60 mt-2 flex flex-wrap items-center justify-between gap-2 border-t pt-2">
        {estimate.isBevInfraUnpriced ? (
          <>
            <p className="text-base-content/85 flex min-w-0 flex-1 items-start gap-1.5 text-[11px] leading-snug">
              <AlertTriangle
                className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                  estimate.isHvUnpriced ? 'text-error' : 'text-warning'
                }`}
                aria-hidden="true"
              />
              <span>
                {estimate.isHvUnpriced
                  ? 'Acima de 4 MW exige subestação/ramal em alta tensão (fora da tarifa A4 Verde), mas o CAPEX elétrico de garagem está em R$ 0 no TCO.'
                  : 'Sem rede pública pesada (MCS), o elétrico exige garagem própria; o CAPEX elétrico na base está em R$ 0 (isolando o veículo).'}
              </span>
            </p>
            <button
              type="button"
              title={refTooltip}
              onClick={() =>
                onApplyElectricDepotReference(refCapex.unitCapex, refCapex.fixedCapex)
              }
              className="btn btn-xs btn-outline border-base-300 bg-base-100 hover:bg-base-200 shrink-0 gap-1 font-semibold"
            >
              <PlugZap className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Aplicar ref. infra elétrica</span>
            </button>
          </>
        ) : (
          <p className="text-base-content/85 text-[11px] leading-snug">
            <strong>CAPEX elétrico de garagem ativo no TCO:</strong>{' '}
            <span className="font-mono font-semibold">
              {formatCurrency(estimate.bevInfraPerVehicle, 0)}/un
            </span>{' '}
            (frota:{' '}
            <span className="font-mono font-semibold">
              {formatCurrency(estimate.bevInfraTotal, 0)}
            </span>
            )
            {estimate.gridTier === 'hv_required' && estimate.bevInfraFixed <= 0 && (
              <span className="text-base-content/75">
                {' '}
                · Acima de 4 MW, avalie somar subestação fixa em <em>Infra. fixa (R$)</em>
                .
              </span>
            )}
          </p>
        )}
      </div>
    </section>
  );
};
