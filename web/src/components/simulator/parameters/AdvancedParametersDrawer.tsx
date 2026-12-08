import React, { useState } from 'react';
import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import {
  resolveBiomethaneConsumption,
  resolveDieselEnergyDensity,
} from '../../../lib/calc';
import { FUEL_THEME } from '../../../lib/theme/fuels';
import type {
  AlternativeId,
  GeneralParameters,
  SimulationParameters,
  VehicleParameters,
} from '../../../lib/types/parameters';
import { GeneralParametersPanel } from './GeneralParametersPanel';
import { VehicleParametersPanel } from './VehicleParametersPanel';

type AdvancedTabId = 'general' | AlternativeId;

interface AdvancedParametersDrawerProps {
  params: SimulationParameters;
  defaults: SimulationParameters;
  effectiveDieselCarbonIntensity?: number;
  onGeneralChange: <K extends keyof GeneralParameters>(key: K, value: number) => void;
  onGeneralReset: <K extends keyof GeneralParameters>(key: K) => void;
  onVehicleChange: <K extends keyof VehicleParameters>(
    alt: AlternativeId,
    key: K,
    value: number
  ) => void;
  onVehicleReset: <K extends keyof VehicleParameters>(alt: AlternativeId, key: K) => void;
}

export const AdvancedParametersDrawer: React.FC<AdvancedParametersDrawerProps> = ({
  params,
  defaults,
  effectiveDieselCarbonIntensity,
  onGeneralChange,
  onGeneralReset,
  onVehicleChange,
  onVehicleReset,
}) => {
  const [advancedTab, setAdvancedTab] = useState<AdvancedTabId>('general');

  let effectiveBiomethaneConsumption: number | undefined;
  try {
    effectiveBiomethaneConsumption = resolveBiomethaneConsumption(params);
  } catch {
    effectiveBiomethaneConsumption = undefined;
  }

  const tabs = [
    { id: 'general', label: 'Globais & Operação' },
    {
      id: 'diesel',
      label: `Diesel B${Math.round(params.general.biodiesel_blend.value * 100)}`,
    },
    { id: 'biometano', label: 'Biometano' },
    { id: 'eletrico', label: 'Elétrico (BEV)' },
    { id: 'gnv', label: 'GNV' },
  ] as const;

  return (
    <section aria-label="Editor Avançado de Premissas e Proveniência">
      <details className="card bg-base-100 border-base-300/70 group overflow-hidden rounded-xl border">
        <summary className="hover:bg-base-200/40 flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 transition-colors select-none">
          <div className="flex items-center gap-2.5">
            <span className="bg-primary/10 text-primary flex h-7 w-7 shrink-0 items-center justify-center rounded-lg">
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <h2 className="text-base-content text-sm font-bold">
              Parâmetros Completos, Selos de Qualidade e Fontes
            </h2>
          </div>
          <ChevronDown
            className="text-base-content/70 h-4 w-4 shrink-0 transition-transform duration-200 group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>

        <div className="border-base-300/60 space-y-4 border-t p-4">
          <div
            className="flex flex-wrap gap-1.5"
            role="tablist"
            aria-label="Categorias de parâmetros do simulador"
          >
            {tabs.map((tab) => {
              const isActive = advancedTab === tab.id;
              const fuelTheme = tab.id !== 'general' ? FUEL_THEME[tab.id] : null;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setAdvancedTab(tab.id)}
                  className={`btn btn-xs gap-1.5 ${
                    isActive
                      ? fuelTheme
                        ? fuelTheme.activeButtonClass
                        : 'btn-primary'
                      : 'btn-outline border-base-300'
                  }`}
                >
                  {fuelTheme && (
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        isActive ? 'bg-white' : fuelTheme.dotClass
                      }`}
                      aria-hidden="true"
                    />
                  )}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {advancedTab === 'general' ? (
            <GeneralParametersPanel
              parameters={params.general}
              defaultParameters={defaults.general}
              onChange={onGeneralChange}
              onReset={onGeneralReset}
            />
          ) : (
            <VehicleParametersPanel
              alternativeId={advancedTab}
              parameters={params.vehicles[advancedTab]}
              defaultParameters={defaults.vehicles[advancedTab]}
              dieselPurchasePrice={params.vehicles.diesel.vehicle_purchase_price.value}
              effectiveDieselCarbonIntensity={effectiveDieselCarbonIntensity}
              effectiveDieselEnergyDensity={resolveDieselEnergyDensity(params)}
              effectiveBiomethaneConsumption={effectiveBiomethaneConsumption}
              biodieselBlend={params.general.biodiesel_blend.value}
              onChange={(key, val) => onVehicleChange(advancedTab, key, val)}
              onReset={(key) => onVehicleReset(advancedTab, key)}
            />
          )}
        </div>
      </details>
    </section>
  );
};
