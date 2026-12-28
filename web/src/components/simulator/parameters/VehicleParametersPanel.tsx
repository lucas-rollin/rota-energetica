import React from 'react';
import { SEGMENT_META } from '../../../lib/theme/segments';
import type {
  AlternativeId,
  VehicleParameters,
  VehicleSegmentId,
} from '../../../lib/types/parameters';
import { formatCurrency, formatNumber, formatPercent } from '../../../lib/utils/format';
import { SourceRef } from '../../common/SourceRef';
import { ParameterControl } from './ParameterControl';

interface VehicleParametersPanelProps {
  alternativeId: AlternativeId;
  parameters: VehicleParameters;
  defaultParameters: VehicleParameters;
  segment?: VehicleSegmentId;
  dieselPurchasePrice: number;
  effectiveDieselCarbonIntensity?: number;
  effectiveDieselEnergyDensity?: number;
  effectiveBiomethaneConsumption?: number;
  biodieselBlend?: number;
  onChange: <K extends keyof VehicleParameters>(key: K, value: number) => void;
  onReset: <K extends keyof VehicleParameters>(key: K) => void;
}

export const VehicleParametersPanel: React.FC<VehicleParametersPanelProps> = ({
  alternativeId,
  parameters,
  defaultParameters,
  segment = 'truck',
  dieselPurchasePrice,
  effectiveDieselCarbonIntensity,
  effectiveDieselEnergyDensity,
  effectiveBiomethaneConsumption,
  biodieselBlend,
  onChange,
  onReset,
}) => {
  const currentPurchasePrice = parameters.vehicle_purchase_price.value;
  const isDiesel = alternativeId === 'diesel';
  const isBiometano = alternativeId === 'biometano';
  const dieselBlendPct = Math.round((biodieselBlend ?? 0.15) * 100);
  const displayedDieselCi =
    effectiveDieselCarbonIntensity ?? parameters.carbon_intensity?.value ?? 78.28;
  const displayedDieselLhv =
    effectiveDieselEnergyDensity ?? parameters.energy_density?.value ?? 35.146;
  const displayedBioConsumption =
    effectiveBiomethaneConsumption ??
    parameters.consumption?.value ??
    (segment === 'bus' ? 1.76 : 2.02);
  const sobreprecoDiff = currentPurchasePrice - dieselPurchasePrice;
  const sobreprecoPct =
    dieselPurchasePrice > 0 ? (sobreprecoDiff / dieselPurchasePrice) * 100 : 0;

  return (
    <div className="space-y-4">
      {/* Header and Sobrepreço derived display */}
      <div className="border-base-300/60 flex flex-col justify-between gap-2.5 border-b pb-2.5 sm:flex-row sm:items-center">
        <h3 className="text-base-content text-sm font-bold">{parameters.label}</h3>

        {/* Derived Sobrepreço Box */}
        <div className="bg-base-200/60 border-base-300/70 flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs">
          <span className="text-base-content/70">Sobrepreço vs. Diesel:</span>
          <span className="text-base-content font-mono font-bold">
            {isDiesel ? (
              <span className="text-base-content/70">Ref. (R$ 0)</span>
            ) : (
              <>
                <span className={sobreprecoDiff > 0 ? 'text-warning' : 'text-success'}>
                  {sobreprecoDiff > 0 ? '+' : ''}
                  {formatCurrency(sobreprecoDiff, 0)}
                </span>
                <span className="text-base-content/75 ml-1 font-normal">
                  ({formatPercent(sobreprecoPct, 1)})
                </span>
              </>
            )}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3">
        <ParameterControl
          id={`${alternativeId}-purchase-price`}
          label={SEGMENT_META[segment].acquisitionLabel}
          item={parameters.vehicle_purchase_price}
          defaultItem={defaultParameters.vehicle_purchase_price}
          onChange={(val) => onChange('vehicle_purchase_price', val)}
          onReset={() => onReset('vehicle_purchase_price')}
        />

        <ParameterControl
          id={`${alternativeId}-energy-price`}
          label="Preço da energia / combustível"
          item={parameters.energy_price}
          defaultItem={defaultParameters.energy_price}
          onChange={(val) => onChange('energy_price', val)}
          onReset={() => onReset('energy_price')}
        />

        {isBiometano ? (
          <div className="bg-base-200/45 border-base-300/70 flex flex-col justify-between gap-2 rounded-lg border p-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-base-content text-xs font-semibold">
                  Consumo operacional específico (derivado do GNV)
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <span className="badge badge-sm badge-warning badge-outline">
                    Ilustrativa
                  </span>
                  <SourceRef
                    id={segment === 'bus' ? 'V15' : 'V11'}
                    context={
                      segment === 'bus'
                        ? 'Consumo derivado do motor ciclo Otto a GNV (Scania K 280 Gás) escalonado pelo PCI BEN/EPE (E08)'
                        : 'Consumo derivado do motor ciclo Otto a GNV (JEC/Concawe v5) escalonado pelo PCI BEN/EPE (E08)'
                    }
                  />
                </div>
              </div>
              <div className="text-base-content shrink-0 font-mono text-sm font-bold">
                {formatNumber(displayedBioConsumption, 2)}{' '}
                <span className="text-base-content/75 text-xs font-normal">km/m³</span>
              </div>
            </div>
            <p className="text-base-content/75 text-xs leading-snug">
              Calculado automaticamente como{' '}
              <span className="font-mono">C_gnv × (PCI_biometano / PCI_gnv)</span> para
              preservar a mesma demanda energética (MJ/km) do motor ciclo Otto a GNV.
            </p>
          </div>
        ) : (
          parameters.consumption &&
          defaultParameters.consumption && (
            <ParameterControl
              id={`${alternativeId}-consumption`}
              label="Consumo operacional específico"
              item={parameters.consumption}
              defaultItem={defaultParameters.consumption}
              mustBePositive
              onChange={(val) => onChange('consumption', val)}
              onReset={() => onReset('consumption')}
            />
          )
        )}

        {isDiesel ? (
          <div className="bg-base-200/45 border-base-300/70 flex flex-col justify-between gap-2 rounded-lg border p-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-base-content text-xs font-semibold">
                  Densidade energética efetiva (Diesel B{dieselBlendPct})
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <span className="badge badge-sm badge-info badge-outline">
                    Adaptada
                  </span>
                  <SourceRef
                    id="E08"
                    context={`PCI ponderado — Diesel B${dieselBlendPct} (BEN/EPE)`}
                  />
                </div>
              </div>
              <div className="text-base-content shrink-0 font-mono text-sm font-bold">
                {formatNumber(displayedDieselLhv, 2)}{' '}
                <span className="text-base-content/75 text-xs font-normal">MJ/L</span>
              </div>
            </div>
            <p className="text-base-content/75 text-xs leading-snug">
              Calculada automaticamente pela mistura volumétrica B{dieselBlendPct} entre
              Diesel A (35,50 MJ/L) e Biodiesel B100 (33,14 MJ/L).
            </p>
          </div>
        ) : (
          parameters.energy_density &&
          defaultParameters.energy_density && (
            <ParameterControl
              id={`${alternativeId}-energy-density`}
              label="Densidade energética (Poder Calorífico Inferior)"
              item={parameters.energy_density}
              defaultItem={defaultParameters.energy_density}
              mustBePositive
              onChange={(val) => onChange('energy_density', val)}
              onReset={() => onReset('energy_density')}
            />
          )
        )}

        {isDiesel ? (
          <div className="bg-base-200/45 border-base-300/70 flex flex-col justify-between gap-2 rounded-lg border p-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-base-content text-xs font-semibold">
                  Intensidade de carbono efetiva (Diesel B{dieselBlendPct})
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <span className="badge badge-sm badge-info badge-outline">
                    Adaptada
                  </span>
                  <SourceRef
                    id="E04"
                    context={`Intensidade efetiva WtW — Diesel B${dieselBlendPct}`}
                  />
                </div>
              </div>
              <div className="text-base-content shrink-0 font-mono text-sm font-bold">
                {formatNumber(displayedDieselCi, 2)}{' '}
                <span className="text-base-content/75 text-xs font-normal">
                  gCO2eq/MJ
                </span>
              </div>
            </div>
            <p className="text-base-content/75 text-xs leading-snug">
              Calculada automaticamente em base energética a partir da mistura de
              biodiesel (B{dieselBlendPct}) e das intensidades do diesel fóssil e do
              biodiesel na aba Globais &amp; Operação.
            </p>
          </div>
        ) : (
          parameters.carbon_intensity &&
          defaultParameters.carbon_intensity && (
            <ParameterControl
              id={`${alternativeId}-carbon-intensity`}
              label="Intensidade de carbono (Well-to-Wheel)"
              item={parameters.carbon_intensity}
              defaultItem={defaultParameters.carbon_intensity}
              onChange={(val) => onChange('carbon_intensity', val)}
              onReset={() => onReset('carbon_intensity')}
            />
          )
        )}

        <ParameterControl
          id={`${alternativeId}-maintenance-cost`}
          label="Custo de manutenção e pneus"
          item={parameters.maintenance_cost_per_km}
          defaultItem={defaultParameters.maintenance_cost_per_km}
          onChange={(val) => onChange('maintenance_cost_per_km', val)}
          onReset={() => onReset('maintenance_cost_per_km')}
        />

        <ParameterControl
          id={`${alternativeId}-residual-value`}
          label="Fração de valor residual após o horizonte"
          item={parameters.residual_value_ratio}
          defaultItem={defaultParameters.residual_value_ratio}
          onChange={(val) => onChange('residual_value_ratio', val)}
          onReset={() => onReset('residual_value_ratio')}
        />

        {parameters.charging_efficiency && defaultParameters.charging_efficiency && (
          <ParameterControl
            id={`${alternativeId}-charging-efficiency`}
            label="Eficiência de recarga (rede AC para bateria)"
            item={parameters.charging_efficiency}
            defaultItem={defaultParameters.charging_efficiency}
            mustBePositive
            onChange={(val) => onChange('charging_efficiency', val)}
            onReset={() => onReset('charging_efficiency')}
          />
        )}

        {parameters.arla_consumption_ratio &&
          defaultParameters.arla_consumption_ratio && (
            <ParameterControl
              id={`${alternativeId}-arla-consumption`}
              label="Consumo de ARLA 32 em relação ao diesel"
              item={parameters.arla_consumption_ratio}
              defaultItem={defaultParameters.arla_consumption_ratio}
              onChange={(val) => onChange('arla_consumption_ratio', val)}
              onReset={() => onReset('arla_consumption_ratio')}
            />
          )}

        {parameters.payload_penalty_kg && defaultParameters.payload_penalty_kg && (
          <ParameterControl
            id={`${alternativeId}-payload-penalty`}
            label="Impacto na carga útil (Lei da Balança)"
            item={parameters.payload_penalty_kg}
            defaultItem={defaultParameters.payload_penalty_kg}
            onChange={(val) => onChange('payload_penalty_kg', val)}
            onReset={() => onReset('payload_penalty_kg')}
          />
        )}

        {parameters.infrastructure_capex_per_vehicle &&
          defaultParameters.infrastructure_capex_per_vehicle && (
            <ParameterControl
              id={`${alternativeId}-infrastructure-capex-unit`}
              label="CAPEX de infraestrutura por veículo (carregador / baia)"
              item={parameters.infrastructure_capex_per_vehicle}
              defaultItem={defaultParameters.infrastructure_capex_per_vehicle}
              onChange={(val) => onChange('infrastructure_capex_per_vehicle', val)}
              onReset={() => onReset('infrastructure_capex_per_vehicle')}
            />
          )}

        {parameters.infrastructure_capex_base &&
          defaultParameters.infrastructure_capex_base && (
            <ParameterControl
              id={`${alternativeId}-infrastructure-capex`}
              label="CAPEX fixo compartilhado na base (compressor / subestação, diluído por N)"
              item={parameters.infrastructure_capex_base}
              defaultItem={defaultParameters.infrastructure_capex_base}
              onChange={(val) => onChange('infrastructure_capex_base', val)}
              onReset={() => onReset('infrastructure_capex_base')}
            />
          )}
      </div>
    </div>
  );
};
