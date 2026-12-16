import React, { useState } from 'react';
import { FUEL_THEME, getDieselLabel } from '../../../lib/theme/fuels';
import { formatCurrency } from '../../../lib/utils/format';
import type {
  AlternativeId,
  GeneralParameters,
  SimulationParameters,
  VehicleParameters,
} from '../../../lib/types/parameters';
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
}

export const VehicleQuickEditor: React.FC<VehicleQuickEditorProps> = ({
  params,
  fleetSize,
  onGeneralChange,
  onVehicleChange,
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
  const infraBaseVal = selectedVehicle.infrastructure_capex_base?.value ?? 0;
  const safeFleet = Math.max(1, fleetSize);
  const infraPerVehicle = infraBaseVal / safeFleet;

  return (
    <div className="border-base-300/60 border-t pt-2">
      <button
        type="button"
        onClick={() => setShowVehicleDetails(!showVehicleDetails)}
        className="text-base-content/80 hover:text-primary flex w-full cursor-pointer items-center justify-between py-1 text-xs font-semibold transition-colors"
        aria-expanded={showVehicleDetails}
      >
        <span>CAPEX, Infraestrutura &amp; Insumos</span>
        <span className="font-mono text-xs">
          {showVehicleDetails ? '▲ Fechar' : '▼ Ajustar'}
        </span>
      </button>

      {showVehicleDetails && (
        <div className="bg-base-200/35 border-base-300/60 mt-2 space-y-2 rounded-lg border p-2.5">
          <div className="grid grid-cols-4 gap-1">
            {(['diesel', 'biometano', 'eletrico', 'gnv'] as AlternativeId[]).map(
              (alt) => (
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
              )
            )}
          </div>

          <div className="flex items-center justify-between gap-1">
            <span className="text-base-content/75 text-xs">Aquisição (R$)</span>
            <DecimalInput
              integer
              min={0}
              step={20000}
              value={selectedVehicle.vehicle_purchase_price.value}
              onChange={(val) =>
                onVehicleChange(selectedAltTab, 'vehicle_purchase_price', val)
              }
              aria-label={`Aquisição (R$) — ${selectedAltLabel}`}
              className="bg-base-100 text-base-content border-base-300 w-28 shrink-0 rounded border px-2 py-0.5 text-right font-mono text-xs font-bold focus:outline-none"
            />
          </div>

          {selectedVehicle.infrastructure_capex_base && (
            <div className="space-y-0.5">
              <div className="flex items-center justify-between gap-1">
                <span className="text-base-content/75 text-xs">Infra. base (R$)</span>
                <DecimalInput
                  integer
                  min={0}
                  step={50000}
                  value={infraBaseVal}
                  onChange={(val) =>
                    onVehicleChange(selectedAltTab, 'infrastructure_capex_base', val)
                  }
                  aria-label={`CAPEX de infraestrutura na base (R$) — ${selectedAltLabel}`}
                  className="bg-base-100 text-base-content border-base-300 w-28 shrink-0 rounded border px-2 py-0.5 text-right font-mono text-xs font-bold focus:outline-none"
                />
              </div>
              {infraBaseVal > 0 && (
                <div className="text-base-content/75 text-right font-mono text-[11px]">
                  ÷ {safeFleet} {safeFleet === 1 ? 'un' : 'uns'} ={' '}
                  {formatCurrency(infraPerVehicle, 0)}/veíc.
                </div>
              )}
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
        </div>
      )}
    </div>
  );
};
