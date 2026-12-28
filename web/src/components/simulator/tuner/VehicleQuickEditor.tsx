import React, { useState } from 'react';
import {
  DEFAULT_PAYLOAD_CAPACITY_OPTIONS,
  MAX_DIESEL_PAYLOAD_KG,
  MIN_DIESEL_PAYLOAD_KG,
} from '../../../lib/calc/simulator';
import { FUEL_ORDER, FUEL_THEME, getDieselLabel } from '../../../lib/theme/fuels';
import { formatCurrency, formatNumber } from '../../../lib/utils/format';
import type {
  AlternativeId,
  GeneralParameters,
  SimulationParameters,
  VehicleParameters,
} from '../../../lib/types/parameters';
import type { PayloadCapacityOptions } from '../../../lib/types/scenario';
import { DecimalInput } from '../../common/DecimalInput';

interface VehicleQuickEditorProps {
  params: SimulationParameters;
  fleetSize: number;
  onGeneralChange: <K extends keyof GeneralParameters>(key: K, value: number) => void;
  onVehicleChange: <K extends keyof VehicleParameters>(
    alt: AlternativeId,
    key: K,
    value: number
  ) => void;
  payloadOptions?: PayloadCapacityOptions;
  onPayloadEnabledChange?: (enabled: boolean) => void;
  onDieselPayloadKgChange?: (kg: number) => void;
}

export const VehicleQuickEditor: React.FC<VehicleQuickEditorProps> = ({
  params,
  fleetSize,
  onGeneralChange,
  onVehicleChange,
  payloadOptions = DEFAULT_PAYLOAD_CAPACITY_OPTIONS,
  onPayloadEnabledChange,
  onDieselPayloadKgChange,
}) => {
  const [showVehicleDetails, setShowVehicleDetails] = useState(false);
  const [selectedAltTab, setSelectedAltTab] = useState<AlternativeId>('gnv');

  const selectedVehicle = params.vehicles[selectedAltTab];
  const biodieselBlend = params.general.biodiesel_blend.value;
  const selectedAltLabel =
    selectedAltTab === 'diesel'
      ? getDieselLabel(biodieselBlend)
      : FUEL_THEME[selectedAltTab].label;
  const arlaPrice = params.general.arla_price.value;
  const infraUnitVal = selectedVehicle.infrastructure_capex_per_vehicle?.value ?? 0;
  const infraBaseVal = selectedVehicle.infrastructure_capex_base?.value ?? 0;
  const safeFleet = Math.max(1, fleetSize);
  const infraFixedPerVehicle = infraBaseVal / safeFleet;
  const infraTotalPerVehicle = infraUnitVal + infraFixedPerVehicle;
  const infraTotalFleet = infraUnitVal * safeFleet + infraBaseVal;
  const selectedPenaltyKg = selectedVehicle.payload_penalty_kg?.value ?? 0;
  const effectivePayloadKg = payloadOptions.dieselPayloadKg + selectedPenaltyKg;
  const selectedPayloadMult =
    payloadOptions.enabled && selectedPenaltyKg < 0 && effectivePayloadKg > 0
      ? payloadOptions.dieselPayloadKg / effectivePayloadKg
      : 1;

  return (
    <div className="border-base-300/60 border-t pt-2">
      <button
        type="button"
        onClick={() => setShowVehicleDetails(!showVehicleDetails)}
        className="text-base-content/80 hover:text-primary flex w-full cursor-pointer items-center justify-between gap-2 py-1 text-xs font-semibold transition-colors"
        aria-expanded={showVehicleDetails}
      >
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <span className="truncate">CAPEX, Infraestrutura &amp; Insumos</span>
          {onPayloadEnabledChange && payloadOptions.enabled && (
            <span className="badge badge-xs badge-warning shrink-0 font-semibold">
              Carga útil
            </span>
          )}
        </span>
        <span className="shrink-0 font-mono text-xs">
          {showVehicleDetails ? '▲ Fechar' : '▼ Ajustar'}
        </span>
      </button>

      {showVehicleDetails && (
        <div className="bg-base-200/35 border-base-300/60 mt-2 space-y-2 rounded-lg border p-2.5">
          <div className="grid grid-cols-4 gap-1">
            {FUEL_ORDER.map((alt) => (
              <button
                key={alt}
                type="button"
                onClick={() => setSelectedAltTab(alt)}
                aria-pressed={selectedAltTab === alt}
                className={`inline-flex cursor-pointer items-center justify-center gap-1 rounded py-1 text-xs font-bold uppercase transition-colors ${
                  selectedAltTab === alt
                    ? FUEL_THEME[alt].activeButtonClass
                    : 'bg-base-100 text-base-content/75 hover:bg-base-200'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    selectedAltTab === alt ? 'bg-white' : FUEL_THEME[alt].dotClass
                  }`}
                  aria-hidden="true"
                />
                <span>
                  {alt === 'eletrico' ? 'Elétr.' : alt === 'biometano' ? 'Bio' : alt}
                </span>
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-1">
            <span className="text-base-content/75 text-xs">Aquisição (R$)</span>
            <DecimalInput
              integer
              min={0}
              step={selectedVehicle.vehicle_purchase_price.step ?? 20000}
              value={selectedVehicle.vehicle_purchase_price.value}
              onChange={(val) =>
                onVehicleChange(selectedAltTab, 'vehicle_purchase_price', val)
              }
              aria-label={`Aquisição (R$) — ${selectedAltLabel}`}
              className="bg-base-100 text-base-content border-base-300 w-28 shrink-0 rounded border px-2 py-0.5 text-right font-mono text-xs font-bold focus:outline-none"
            />
          </div>

          {selectedVehicle.infrastructure_capex_per_vehicle &&
            (selectedAltTab === 'eletrico' || infraUnitVal > 0) && (
              <div className="flex items-center justify-between gap-1">
                <span className="text-base-content/75 text-xs">Infra./veíc. (R$/un)</span>
                <DecimalInput
                  integer
                  min={0}
                  step={selectedVehicle.infrastructure_capex_per_vehicle.step ?? 25000}
                  value={infraUnitVal}
                  onChange={(val) =>
                    onVehicleChange(
                      selectedAltTab,
                      'infrastructure_capex_per_vehicle',
                      val
                    )
                  }
                  aria-label={`CAPEX de infraestrutura por veículo (R$/un) — ${selectedAltLabel}`}
                  className="bg-base-100 text-base-content border-base-300 w-28 shrink-0 rounded border px-2 py-0.5 text-right font-mono text-xs font-bold focus:outline-none"
                />
              </div>
            )}

          {selectedVehicle.infrastructure_capex_base && (
            <div className="space-y-0.5">
              <div className="flex items-center justify-between gap-1">
                <span className="text-base-content/75 text-xs">Infra. fixa (R$)</span>
                <DecimalInput
                  integer
                  min={0}
                  step={selectedVehicle.infrastructure_capex_base.step ?? 100000}
                  value={infraBaseVal}
                  onChange={(val) =>
                    onVehicleChange(selectedAltTab, 'infrastructure_capex_base', val)
                  }
                  aria-label={`CAPEX fixo de infraestrutura na base (R$) — ${selectedAltLabel}`}
                  className="bg-base-100 text-base-content border-base-300 w-28 shrink-0 rounded border px-2 py-0.5 text-right font-mono text-xs font-bold focus:outline-none"
                />
              </div>
              {infraBaseVal > 0 && (
                <div className="text-base-content/75 text-right font-mono text-[11px]">
                  ÷ {safeFleet} {safeFleet === 1 ? 'un' : 'uns'} ={' '}
                  {formatCurrency(infraFixedPerVehicle, 0)}/veíc.
                </div>
              )}
            </div>
          )}

          {infraTotalPerVehicle > 0 && (infraUnitVal > 0 || safeFleet > 1) && (
            <div className="text-base-content/80 text-right font-mono text-[11px]">
              Total infra:{' '}
              <strong>{formatCurrency(infraTotalPerVehicle, 0)}/veíc.</strong>
              {safeFleet > 1 && ` (frota: ${formatCurrency(infraTotalFleet, 0)})`}
            </div>
          )}

          <div className="flex items-center justify-between gap-1">
            <span className="text-base-content/75 text-xs">Manut. (R$/km)</span>
            <DecimalInput
              step={0.05}
              min={0}
              value={selectedVehicle.maintenance_cost_per_km.value}
              onChange={(val) =>
                onVehicleChange(selectedAltTab, 'maintenance_cost_per_km', val)
              }
              aria-label={`Manutenção (R$/km) — ${selectedAltLabel}`}
              className="bg-base-100 text-base-content border-base-300 w-22 shrink-0 rounded border px-2 py-0.5 text-right font-mono text-xs font-bold focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between gap-1">
            <span className="text-base-content/75 text-xs">Residual (% V₀)</span>
            <DecimalInput
              step={5}
              min={Number(
                ((selectedVehicle.residual_value_ratio.min ?? 0) * 100).toFixed(4)
              )}
              max={Number(
                ((selectedVehicle.residual_value_ratio.max ?? 0.9) * 100).toFixed(4)
              )}
              value={Number(
                (selectedVehicle.residual_value_ratio.value * 100).toFixed(4)
              )}
              onChange={(pct) =>
                onVehicleChange(selectedAltTab, 'residual_value_ratio', pct / 100)
              }
              aria-label={`Valor residual (% V₀) — ${selectedAltLabel}`}
              className="bg-base-100 text-base-content border-base-300 w-22 shrink-0 rounded border px-2 py-0.5 text-right font-mono text-xs font-bold focus:outline-none"
            />
          </div>

          {selectedVehicle.charging_efficiency && (
            <div className="flex items-center justify-between gap-1">
              <span className="text-base-content/75 text-xs">Efic. recarga (%)</span>
              <DecimalInput
                step={1}
                min={Number(
                  ((selectedVehicle.charging_efficiency.min ?? 0.5) * 100).toFixed(4)
                )}
                max={Number(
                  ((selectedVehicle.charging_efficiency.max ?? 1) * 100).toFixed(4)
                )}
                value={Number(
                  (selectedVehicle.charging_efficiency.value * 100).toFixed(4)
                )}
                onChange={(pct) =>
                  onVehicleChange(selectedAltTab, 'charging_efficiency', pct / 100)
                }
                aria-label={`Eficiência de recarga (%) — ${selectedAltLabel}`}
                className="bg-base-100 text-base-content border-base-300 w-22 shrink-0 rounded border px-2 py-0.5 text-right font-mono text-xs font-bold focus:outline-none"
              />
            </div>
          )}

          <div className="border-base-300/60 space-y-2 border-t pt-2">
            <div className="flex items-center justify-between gap-1">
              <span className="text-base-content/75 text-xs">ARLA 32 (R$/L)</span>
              <DecimalInput
                step={0.1}
                min={params.general.arla_price.min ?? 1}
                max={params.general.arla_price.max ?? 10}
                value={arlaPrice}
                onChange={(val) => onGeneralChange('arla_price', val)}
                aria-label="Preço do ARLA 32 (R$/L)"
                className="bg-base-100 text-base-content border-base-300 w-22 shrink-0 rounded border px-2 py-0.5 text-right font-mono text-xs font-bold focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-between gap-1">
              <span className="text-base-content/75 text-xs">Biodiesel (% v/v)</span>
              <DecimalInput
                step={1}
                min={Number(((params.general.biodiesel_blend.min ?? 0) * 100).toFixed(4))}
                max={Number(
                  ((params.general.biodiesel_blend.max ?? 0.4) * 100).toFixed(4)
                )}
                value={Number((biodieselBlend * 100).toFixed(4))}
                onChange={(pct) => onGeneralChange('biodiesel_blend', pct / 100)}
                aria-label="Teor de biodiesel (% v/v)"
                className="bg-base-100 text-base-content border-base-300 w-22 shrink-0 rounded border px-2 py-0.5 text-right font-mono text-xs font-bold focus:outline-none"
              />
            </div>
          </div>

          {onPayloadEnabledChange && (
            <div className="border-base-300/60 space-y-2 border-t pt-2">
              <label
                className="text-base-content/85 flex cursor-pointer items-center justify-between gap-2 text-xs font-semibold"
                title='Método "Buy" (NREL V13 §2.3.3): multiplica o TCO pelo fator de frota equivalente para movimentar a mesma carga líquida em operações limitadas por peso.'
              >
                <span>Penalizar carga útil no TCO</span>
                <input
                  type="checkbox"
                  className="toggle toggle-xs toggle-warning"
                  checked={payloadOptions.enabled}
                  onChange={(e) => onPayloadEnabledChange(e.target.checked)}
                />
              </label>

              {payloadOptions.enabled && (
                <div className="space-y-1.5">
                  {onDieselPayloadKgChange && (
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-base-content/75 text-xs">
                        Carga útil Diesel (kg)
                      </span>
                      <DecimalInput
                        integer
                        min={MIN_DIESEL_PAYLOAD_KG}
                        max={MAX_DIESEL_PAYLOAD_KG}
                        step={1000}
                        value={payloadOptions.dieselPayloadKg}
                        onChange={onDieselPayloadKgChange}
                        aria-label="Carga útil nominal do Diesel (kg)"
                        className="bg-base-100 text-base-content border-base-300 w-22 shrink-0 rounded border px-2 py-0.5 text-right font-mono text-xs font-bold focus:outline-none"
                      />
                    </div>
                  )}

                  {selectedAltTab !== 'diesel' && selectedVehicle.payload_penalty_kg && (
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-base-content/75 text-xs">
                        Perda líq. {selectedAltLabel} (kg)
                      </span>
                      <DecimalInput
                        integer
                        min={selectedVehicle.payload_penalty_kg.min ?? -4000}
                        max={selectedVehicle.payload_penalty_kg.max ?? 0}
                        step={selectedVehicle.payload_penalty_kg.step ?? 100}
                        value={selectedPenaltyKg}
                        onChange={(val) =>
                          onVehicleChange(selectedAltTab, 'payload_penalty_kg', val)
                        }
                        aria-label={`Perda líquida de carga útil (kg) — ${selectedAltLabel}`}
                        className="bg-base-100 text-base-content border-base-300 w-22 shrink-0 rounded border px-2 py-0.5 text-right font-mono text-xs font-bold focus:outline-none"
                      />
                    </div>
                  )}

                  <p className="text-base-content/75 text-[11px] leading-snug">
                    {selectedPayloadMult > 1 ? (
                      <>
                        {selectedAltLabel}: fator{' '}
                        <strong className="text-base-content font-mono">
                          {formatNumber(selectedPayloadMult, 3)}×
                        </strong>{' '}
                        (+{formatNumber((selectedPayloadMult - 1) * 100, 1)}% no TCO)
                      </>
                    ) : selectedAltTab === 'diesel' ? (
                      'Referência base de carga útil (fator 1,000×).'
                    ) : (
                      `${selectedAltLabel}: 0 kg de perda líquida (absorvido pela CONTRAN 1.015/2024).`
                    )}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
