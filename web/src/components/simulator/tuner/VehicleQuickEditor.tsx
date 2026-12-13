import React, { useState } from 'react';
import { resolveBiomethaneConsumption } from '../../../lib/calc';
import { FUEL_THEME, getDieselLabel } from '../../../lib/theme/fuels';
import { formatNumber } from '../../../lib/utils/format';
import type {
  AlternativeId,
  GeneralParameters,
  SimulationParameters,
  VehicleParameters,
} from '../../../lib/types/parameters';
import { DecimalInput } from '../../common/DecimalInput';

interface VehicleQuickEditorProps {
  params: SimulationParameters;
  onGeneralChange: <K extends keyof GeneralParameters>(key: K, value: number) => void;
  onVehicleChange: <K extends keyof VehicleParameters>(
    alt: AlternativeId,
    key: K,
    value: number
  ) => void;
}

export const VehicleQuickEditor: React.FC<VehicleQuickEditorProps> = ({
  params,
  onGeneralChange,
  onVehicleChange,
}) => {
  const [showVehicleDetails, setShowVehicleDetails] = useState(false);
  const [selectedAltTab, setSelectedAltTab] = useState<AlternativeId>('eletrico');

  const selectedVehicle = params.vehicles[selectedAltTab];
  const biodieselBlend = params.general.biodiesel_blend.value;
  const selectedAltLabel =
    selectedAltTab === 'diesel'
      ? getDieselLabel(biodieselBlend)
      : FUEL_THEME[selectedAltTab].label;
  const arlaPrice = params.general.arla_price.value;
  const isBiometano = selectedAltTab === 'biometano';
  const consumptionUnit = selectedVehicle.consumption?.unit ?? 'km/m³';
  let consumptionValue = selectedVehicle.consumption?.value ?? 0;
  if (isBiometano) {
    try {
      consumptionValue = resolveBiomethaneConsumption(params);
    } catch {
      consumptionValue = selectedVehicle.consumption?.value ?? 0;
    }
  }

  return (
    <div className="border-base-300/60 border-t pt-2">
      <button
        type="button"
        onClick={() => setShowVehicleDetails(!showVehicleDetails)}
        className="text-base-content/80 hover:text-primary flex w-full cursor-pointer items-center justify-between py-1 text-xs font-semibold transition-colors"
        aria-expanded={showVehicleDetails}
      >
        <span>CAPEX, Consumo &amp; Insumos</span>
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
            <input
              type="number"
              min="0"
              step="20000"
              value={selectedVehicle.vehicle_purchase_price.value}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                if (!isNaN(val) && val >= 0)
                  onVehicleChange(selectedAltTab, 'vehicle_purchase_price', val);
              }}
              aria-label={`Aquisição (R$) — ${selectedAltLabel}`}
              className="bg-base-100 text-base-content border-base-300 w-24 shrink-0 rounded border px-2 py-0.5 text-right font-mono text-xs font-bold focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between gap-1">
            <span className="text-base-content/75 text-xs">
              Consumo ({consumptionUnit})
            </span>
            {isBiometano ? (
              <span
                title="Derivado automaticamente de GNV × (PCI_biometano / PCI_gnv)"
                className="bg-base-100/70 text-base-content/80 border-base-300/70 w-20 shrink-0 rounded border px-2 py-0.5 text-right font-mono text-xs font-semibold"
              >
                {formatNumber(consumptionValue, 2)}
              </span>
            ) : (
              <DecimalInput
                step={selectedVehicle.consumption?.step ?? 0.1}
                decimals={selectedAltTab === 'eletrico' ? 2 : 1}
                min={selectedVehicle.consumption?.min ?? 0.1}
                max={selectedVehicle.consumption?.max}
                value={consumptionValue}
                onChange={(val) => {
                  if (val > 0) onVehicleChange(selectedAltTab, 'consumption', val);
                }}
                aria-label={`Consumo (${consumptionUnit}) — ${selectedAltLabel}`}
                className="bg-base-100 text-base-content border-base-300 w-20 shrink-0 rounded border px-2 py-0.5 text-right font-mono text-xs font-bold focus:outline-none"
              />
            )}
          </div>

          <div className="flex items-center justify-between gap-1">
            <span className="text-base-content/75 text-xs">Manut. (R$/km)</span>
            <DecimalInput
              step={0.05}
              decimals={2}
              min={0}
              value={selectedVehicle.maintenance_cost_per_km.value}
              onChange={(val) =>
                onVehicleChange(selectedAltTab, 'maintenance_cost_per_km', val)
              }
              aria-label={`Manutenção (R$/km) — ${selectedAltLabel}`}
              className="bg-base-100 text-base-content border-base-300 w-20 shrink-0 rounded border px-2 py-0.5 text-right font-mono text-xs font-bold focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between gap-1">
            <span className="text-base-content/75 text-xs">Residual (% V₀)</span>
            <DecimalInput
              step={5}
              decimals={0}
              min={(selectedVehicle.residual_value_ratio.min ?? 0) * 100}
              max={(selectedVehicle.residual_value_ratio.max ?? 0.9) * 100}
              value={selectedVehicle.residual_value_ratio.value * 100}
              onChange={(pct) =>
                onVehicleChange(selectedAltTab, 'residual_value_ratio', pct / 100)
              }
              aria-label={`Valor residual (% V₀) — ${selectedAltLabel}`}
              className="bg-base-100 text-base-content border-base-300 w-20 shrink-0 rounded border px-2 py-0.5 text-right font-mono text-xs font-bold focus:outline-none"
            />
          </div>

          {selectedVehicle.charging_efficiency && (
            <div className="flex items-center justify-between gap-1">
              <span className="text-base-content/75 text-xs">Efic. recarga (%)</span>
              <DecimalInput
                step={1}
                decimals={0}
                min={(selectedVehicle.charging_efficiency.min ?? 0.5) * 100}
                max={(selectedVehicle.charging_efficiency.max ?? 1) * 100}
                value={selectedVehicle.charging_efficiency.value * 100}
                onChange={(pct) =>
                  onVehicleChange(selectedAltTab, 'charging_efficiency', pct / 100)
                }
                aria-label={`Eficiência de recarga (%) — ${selectedAltLabel}`}
                className="bg-base-100 text-base-content border-base-300 w-20 shrink-0 rounded border px-2 py-0.5 text-right font-mono text-xs font-bold focus:outline-none"
              />
            </div>
          )}

          <div className="border-base-300/60 space-y-2 border-t pt-2">
            <div className="flex items-center justify-between gap-1">
              <span className="text-base-content/75 text-xs">ARLA 32 (R$/L)</span>
              <DecimalInput
                step={0.1}
                decimals={2}
                min={params.general.arla_price.min ?? 1}
                max={params.general.arla_price.max ?? 10}
                value={arlaPrice}
                onChange={(val) => onGeneralChange('arla_price', val)}
                aria-label="Preço do ARLA 32 (R$/L)"
                className="bg-base-100 text-base-content border-base-300 w-20 shrink-0 rounded border px-2 py-0.5 text-right font-mono text-xs font-bold focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-between gap-1">
              <span className="text-base-content/75 text-xs">Biodiesel (% v/v)</span>
              <DecimalInput
                step={1}
                decimals={0}
                min={(params.general.biodiesel_blend.min ?? 0) * 100}
                max={(params.general.biodiesel_blend.max ?? 0.4) * 100}
                value={biodieselBlend * 100}
                onChange={(pct) => onGeneralChange('biodiesel_blend', pct / 100)}
                aria-label="Teor de biodiesel (% v/v)"
                className="bg-base-100 text-base-content border-base-300 w-20 shrink-0 rounded border px-2 py-0.5 text-right font-mono text-xs font-bold focus:outline-none"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
