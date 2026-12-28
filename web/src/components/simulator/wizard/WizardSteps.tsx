import React from 'react';
import {
  DEFAULT_DEPOT_CHARGING_WINDOW_HOURS,
  getIllustrativeBevDepotCapex,
  type DepotPowerEstimate,
} from '../../../lib/calc/depotPower';
import { FUEL_ORDER, FUEL_THEME } from '../../../lib/theme/fuels';
import type {
  SimulationParameters,
  VehicleSegmentId,
} from '../../../lib/types/parameters';
import type { SimulationResults } from '../../../lib/types/scenario';
import { formatCurrency, formatNumber } from '../../../lib/utils/format';
import { DecimalInput } from '../../common/DecimalInput';
import { GARAGE_TG6_GNV_PRICE } from '../ScenarioPresets';
import type { GasChannel, WizardDraft } from './wizardModel';

const INPUT_CLASS = 'input input-bordered input-sm w-full font-mono font-bold';

interface WizardFieldProps {
  id: string;
  label: string;
  hint?: React.ReactNode;
  hintMono?: boolean;
  children: React.ReactNode;
}

const WizardField: React.FC<WizardFieldProps> = ({
  id,
  label,
  hint,
  hintMono = false,
  children,
}) => (
  <div className="bg-base-200/45 border-base-300/70 rounded-xl border p-3">
    <label htmlFor={id} className="text-base-content mb-1.5 block font-semibold">
      {label}
    </label>
    {children}
    {hint && (
      <span
        className={`text-base-content/75 mt-1 block text-[11px] ${hintMono ? 'font-mono' : ''}`}
      >
        {hint}
      </span>
    )}
  </div>
);

interface StepProps {
  draft: WizardDraft;
  onPatch: (patch: Partial<WizardDraft>) => void;
}

export const OperationStep: React.FC<
  StepProps & {
    minMonthlyKm: number;
    maxMonthlyKm: number;
    horizonOptions?: readonly number[];
  }
> = ({ draft, onPatch, minMonthlyKm, maxMonthlyKm, horizonOptions = [5, 7, 10] }) => {
  const annualKm = Math.round(draft.monthlyKm * 12);
  return (
    <div className="space-y-4">
      <p className="text-base-content/80 leading-relaxed">
        Defina porte da frota, rodagem mensal e horizonte de análise.
      </p>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <WizardField
          id="wizard-fleet-size"
          label="Tamanho da frota (veículos)"
          hint="Ex.: 1 unitário ou 20+ para garagem própria"
        >
          <DecimalInput
            id="wizard-fleet-size"
            integer
            step={1}
            min={1}
            max={300}
            value={draft.fleetSize}
            onChange={(fleetSize) => onPatch({ fleetSize })}
            aria-label="Tamanho da frota (veículos)"
            className={INPUT_CLASS}
          />
        </WizardField>

        <WizardField
          id="wizard-monthly-km"
          label="Rodagem média mensal (km/mês)"
          hint={`Equivalente a ${formatNumber(annualKm, 0)} km/ano por veículo`}
          hintMono
        >
          <DecimalInput
            id="wizard-monthly-km"
            integer
            min={minMonthlyKm}
            max={maxMonthlyKm}
            step={500}
            value={draft.monthlyKm}
            onChange={(monthlyKm) => onPatch({ monthlyKm })}
            aria-label="Rodagem média mensal (km/mês)"
            className={INPUT_CLASS}
          />
        </WizardField>
      </div>

      <div className="bg-base-200/45 border-base-300/70 rounded-xl border p-3">
        <span className="text-base-content mb-2 block font-semibold">
          Horizonte de análise (TCO)
        </span>
        <div className="grid grid-cols-3 gap-2">
          {horizonOptions.map((h) => (
            <button
              key={h}
              type="button"
              aria-pressed={draft.horizonYears === h}
              onClick={() => onPatch({ horizonYears: h })}
              className={`btn btn-sm font-mono ${
                draft.horizonYears === h ? 'btn-primary' : 'btn-outline border-base-300'
              }`}
            >
              {h} anos
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export const DieselStep: React.FC<
  StepProps & { defaultDieselPrice: number; consumptionHint?: string }
> = ({
  draft,
  onPatch,
  defaultDieselPrice,
  consumptionHint = 'Ex.: 1,8–2,2 (bitrem/serra) · 2,5–3,0 (6x2 rodoviário)',
}) => {
  const dieselEnergyPerKm =
    draft.dieselConsumption > 0 ? draft.dieselPrice / draft.dieselConsumption : 0;

  return (
    <div className="space-y-4">
      <p className="text-base-content/80 leading-relaxed">
        Informe o preço real do Diesel (bomba ou TRR) e o rendimento médio da rota.
      </p>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <WizardField
          id="wizard-diesel-price"
          label="Preço do Diesel (R$/L)"
          hint={`Ref. ANP SC (12 sem.): R$ ${formatNumber(defaultDieselPrice, 2)}/L`}
        >
          <DecimalInput
            id="wizard-diesel-price"
            step={0.05}
            min={0.5}
            value={draft.dieselPrice}
            onChange={(dieselPrice) => {
              if (dieselPrice > 0) onPatch({ dieselPrice });
            }}
            aria-label="Preço do Diesel (R$/L)"
            className={INPUT_CLASS}
          />
        </WizardField>

        <WizardField
          id="wizard-diesel-consumption"
          label="Consumo médio atual (km/L)"
          hint={consumptionHint}
        >
          <DecimalInput
            id="wizard-diesel-consumption"
            step={0.1}
            min={0.5}
            value={draft.dieselConsumption}
            onChange={(dieselConsumption) => {
              if (dieselConsumption > 0) onPatch({ dieselConsumption });
            }}
            aria-label="Consumo médio atual do Diesel (km/L)"
            className={INPUT_CLASS}
          />
        </WizardField>
      </div>

      <div className="border-primary/30 bg-primary/5 flex items-center justify-between rounded-xl border px-3.5 py-2.5">
        <span className="text-base-content/85 font-medium">
          Custo energético do Diesel:
        </span>
        <span className="text-primary font-mono text-sm font-black">
          {formatCurrency(dieselEnergyPerKm, 2)}/km
        </span>
      </div>
    </div>
  );
};

export const GasChannelStep: React.FC<
  StepProps & {
    defaultGnvPrice: number;
    segment?: VehicleSegmentId;
    depotPower: DepotPowerEstimate | null;
    onSelectChannel: (channel: GasChannel) => void;
  }
> = ({
  draft,
  onPatch,
  defaultGnvPrice,
  segment = 'truck',
  depotPower,
  onSelectChannel,
}) => {
  const safeFleet = Math.max(1, draft.fleetSize);
  const gnvInfraPerVehicle = draft.gnvInfraCapex / safeFleet;
  const bevInfraPerVehicle =
    draft.eletricoInfraPerVehicle + draft.eletricoInfraBase / safeFleet;

  const chargingWindowHours =
    depotPower?.chargingWindowHours ?? DEFAULT_DEPOT_CHARGING_WINDOW_HOURS;
  const bevRequiredPowerMw = depotPower?.bevRequiredPowerMw ?? 0;
  const bevTier = depotPower?.gridTier ?? 'mv_standard';
  const bevRefCapex = getIllustrativeBevDepotCapex(segment, bevTier, safeFleet);
  const hasBevInfra = draft.eletricoInfraPerVehicle > 0 || draft.eletricoInfraBase > 0;
  const tierBadge =
    bevTier === 'hv_required'
      ? { label: 'Alta tensão (>4 MW)', cls: 'badge-error' }
      : bevTier === 'mv_ceiling'
        ? { label: 'Limite MT (2,5–4 MW)', cls: 'badge-warning' }
        : { label: 'Média tensão (A4)', cls: 'badge-success' };

  const powerLabel =
    bevRequiredPowerMw < 1
      ? `${formatNumber(bevRequiredPowerMw * 1000, 0)} kW`
      : `${formatNumber(bevRequiredPowerMw, 2)} MW`;
  const windowLabel = formatNumber(
    chargingWindowHours,
    Number.isInteger(chargingWindowHours) ? 0 : 1
  );

  const channelCardClass = (active: boolean) =>
    `cursor-pointer rounded-xl border p-3 text-left transition-colors ${
      active
        ? 'border-primary bg-primary/10'
        : 'border-base-300 bg-base-200/35 hover:bg-base-200/70'
    }`;

  return (
    <div className="space-y-4">
      <div className="space-y-2.5">
        <p className="text-base-content/80 leading-relaxed">
          <strong>Canal do GNV:</strong> escolha posto público (ANP) ou garagem própria
          (SCGÁS TG6 + compressor diluído na frota).
        </p>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            aria-pressed={draft.gasChannel === 'pump'}
            onClick={() => onSelectChannel('pump')}
            className={channelCardClass(draft.gasChannel === 'pump')}
          >
            <div className="text-base-content font-bold">Posto Público (ANP)</div>
            <div className="text-base-content/75 mt-1">
              R$ {formatNumber(defaultGnvPrice, 2)}/m³ · sem CAPEX de base.
            </div>
          </button>

          <button
            type="button"
            aria-pressed={draft.gasChannel === 'garage_tg6'}
            onClick={() => onSelectChannel('garage_tg6')}
            className={channelCardClass(draft.gasChannel === 'garage_tg6')}
          >
            <div className="text-base-content font-bold">Garagem SC (Tarifa TG6)</div>
            <div className="text-base-content/75 mt-1">
              R$ {formatNumber(GARAGE_TG6_GNV_PRICE, 2)}/m³ (ARESC 410/2026) + compressor
              editável.
            </div>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <WizardField id="wizard-gnv-price" label="Preço do GNV (R$/m³)">
            <DecimalInput
              id="wizard-gnv-price"
              step={0.05}
              min={0.5}
              value={draft.gnvPrice}
              onChange={(gnvPrice) => {
                if (gnvPrice > 0) onPatch({ gnvPrice });
              }}
              aria-label="Preço do GNV (R$/m³)"
              className={INPUT_CLASS}
            />
          </WizardField>

          <WizardField
            id="wizard-gnv-infra"
            label="CAPEX fixo de gás na base (R$)"
            hint={
              <>
                Diluído em {safeFleet} {safeFleet === 1 ? 'veículo' : 'veículos'}:{' '}
                <strong>{formatCurrency(gnvInfraPerVehicle, 0)}/un</strong>
              </>
            }
            hintMono
          >
            <DecimalInput
              id="wizard-gnv-infra"
              integer
              min={0}
              step={100000}
              value={draft.gnvInfraCapex}
              onChange={(gnvInfraCapex) => onPatch({ gnvInfraCapex })}
              aria-label="CAPEX de infraestrutura na base (R$)"
              className={INPUT_CLASS}
            />
          </WizardField>
        </div>
      </div>

      <div className="border-base-300/70 space-y-2.5 border-t pt-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-base-content font-bold">
                Garagem Elétrica (BEV — sem rede pública pesada)
              </span>
              <span className={`badge badge-xs font-bold ${tierBadge.cls}`}>
                {powerLabel} · {tierBadge.label}
              </span>
            </div>
            <p className="text-base-content/75 mt-0.5 text-[11px]">
              Potência média estimada em {windowLabel} h noturnas (recarga gerenciada)
              para {safeFleet} {safeFleet === 1 ? 'veículo' : 'veículos'}. Deixe em R$ 0
              para isolar o veículo ou preencha carregadores + subestação.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                onPatch({
                  eletricoInfraPerVehicle: bevRefCapex.unitCapex,
                  eletricoInfraBase: bevRefCapex.fixedCapex,
                })
              }
              className="btn btn-outline btn-xs shrink-0 font-semibold"
            >
              Usar ref. ilustrativa
            </button>
            {hasBevInfra && (
              <button
                type="button"
                onClick={() =>
                  onPatch({
                    eletricoInfraPerVehicle: 0,
                    eletricoInfraBase: 0,
                  })
                }
                className="btn btn-ghost btn-xs shrink-0 font-semibold"
              >
                Zerar
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <WizardField
            id="wizard-bev-infra-unit"
            label="Carregador / baia por veículo (R$/un)"
            hint={`Ref. ilustrativa: ${formatCurrency(bevRefCapex.unitCapex, 0)}/un`}
          >
            <DecimalInput
              id="wizard-bev-infra-unit"
              integer
              min={0}
              step={25000}
              value={draft.eletricoInfraPerVehicle}
              onChange={(eletricoInfraPerVehicle) => onPatch({ eletricoInfraPerVehicle })}
              aria-label="CAPEX elétrico por veículo (R$/un)"
              className={INPUT_CLASS}
            />
          </WizardField>

          <WizardField
            id="wizard-bev-infra-base"
            label="Subestação / ramal fixo da base (R$)"
            hint={
              <>
                Total elétrico na base:{' '}
                <strong>{formatCurrency(bevInfraPerVehicle, 0)}/un</strong>
              </>
            }
            hintMono
          >
            <DecimalInput
              id="wizard-bev-infra-base"
              integer
              min={0}
              step={100000}
              value={draft.eletricoInfraBase}
              onChange={(eletricoInfraBase) => onPatch({ eletricoInfraBase })}
              aria-label="CAPEX elétrico fixo na base (R$)"
              className={INPUT_CLASS}
            />
          </WizardField>
        </div>
      </div>
    </div>
  );
};

export const ConsumptionPreviewStep: React.FC<
  StepProps & {
    defaults: SimulationParameters;
    dieselLabel: string;
    eletricoChargeEffPct: number;
    preview: { results: SimulationResults; bioConsumption: number } | null;
    onScaleToDiesel: () => void;
  }
> = ({
  draft,
  onPatch,
  defaults,
  dieselLabel,
  eletricoChargeEffPct,
  preview,
  onScaleToDiesel,
}) => {
  const safeFleet = Math.max(1, draft.fleetSize);
  const defaultDieselConsumption = defaults.vehicles.diesel.consumption?.value ?? 2.5;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-base-content/80 leading-relaxed">
          Revise os rendimentos ilustrativos (ref. Diesel{' '}
          {formatNumber(defaultDieselConsumption, 1)} km/L):
        </p>
        <button
          type="button"
          onClick={onScaleToDiesel}
          className="btn btn-outline btn-xs font-semibold"
        >
          Escalar pelo Diesel ({formatNumber(draft.dieselConsumption, 1)} km/L)
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <WizardField
          id="wizard-gnv-consumption"
          label="Rendimento GNV (km/m³)"
          hint={
            preview
              ? `Biometano derivado: ${formatNumber(preview.bioConsumption, 2)} km/m³`
              : undefined
          }
          hintMono
        >
          <DecimalInput
            id="wizard-gnv-consumption"
            step={0.1}
            min={0.5}
            value={draft.gnvConsumption}
            onChange={(gnvConsumption) => {
              if (gnvConsumption > 0) onPatch({ gnvConsumption });
            }}
            aria-label="Rendimento GNV (km/m³)"
            className={INPUT_CLASS}
          />
        </WizardField>

        <WizardField
          id="wizard-eletrico-consumption"
          label="Rendimento Elétrico (km/kWh)"
          hint={`Eficiência de recarga aplicada automaticamente (${eletricoChargeEffPct}%)`}
        >
          <DecimalInput
            id="wizard-eletrico-consumption"
            step={0.05}
            min={0.2}
            value={draft.eletricoConsumption}
            onChange={(eletricoConsumption) => {
              if (eletricoConsumption > 0) onPatch({ eletricoConsumption });
            }}
            aria-label="Rendimento Elétrico (km/kWh)"
            className={INPUT_CLASS}
          />
        </WizardField>
      </div>

      {preview && (
        <div className="bg-base-200/45 border-base-300/70 rounded-xl border p-3">
          <div className="text-base-content/75 mb-2 text-xs font-bold tracking-wider uppercase">
            Prévia — Custo Operacional e TCO ({draft.horizonYears} anos · {safeFleet} un)
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {FUEL_ORDER.map((alt) => {
              const r = preview.results[alt];
              return (
                <div
                  key={alt}
                  className="bg-base-100 border-base-300/60 rounded-lg border p-2"
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`h-2 w-2 rounded-full ${FUEL_THEME[alt].dotClass}`}
                      aria-hidden="true"
                    />
                    <span className="truncate text-[11px] font-bold">
                      {alt === 'diesel' ? dieselLabel : FUEL_THEME[alt].label}
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-sm font-black">
                    {formatCurrency(r.operationalCostPerKm, 2)}/km
                  </div>
                  <div className="text-base-content/70 font-mono text-[11px]">
                    TCO: {formatCurrency(r.tco, 0)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
