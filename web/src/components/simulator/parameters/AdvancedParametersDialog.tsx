import React, { useEffect, useRef, useState } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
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
  VehicleSegmentId,
} from '../../../lib/types/parameters';
import { GeneralParametersPanel } from './GeneralParametersPanel';
import { VehicleParametersPanel } from './VehicleParametersPanel';

type AdvancedTabId = 'general' | AlternativeId;

interface AdvancedParametersDialogProps {
  open: boolean;
  onClose: () => void;
  params: SimulationParameters;
  defaults: SimulationParameters;
  segment?: VehicleSegmentId;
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

/**
 * Full parameter editor (quality seals + provenance) opened from the FleetTunerSidebar.
 * Native `<dialog>`: a side sheet anchored at the start on ≥sm (keeps the charts in view
 * on wide screens) and a bottom sheet on mobile. Stays mounted so the active tab and
 * focus restoration survive open/close cycles; nested SourceModal dialogs stack on top.
 */
export const AdvancedParametersDialog: React.FC<AdvancedParametersDialogProps> = ({
  open,
  onClose,
  params,
  defaults,
  segment = 'truck',
  effectiveDieselCarbonIntensity,
  onGeneralChange,
  onGeneralReset,
  onVehicleChange,
  onVehicleReset,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [advancedTab, setAdvancedTab] = useState<AdvancedTabId>('general');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const requestClose = () => {
    const dialog = dialogRef.current;
    if (dialog?.open) {
      dialog.close();
    } else {
      onClose();
    }
  };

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
    { id: 'gnv', label: 'GNV' },
    { id: 'biometano', label: 'Biometano' },
    { id: 'eletrico', label: 'Elétrico (BEV)' },
  ] as const;

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      className="modal modal-bottom sm:modal-start"
      aria-labelledby="advanced-parameters-title"
    >
      <div className="modal-box bg-base-100 text-base-content border-base-300 flex w-full flex-col gap-0 overflow-hidden border p-0 shadow-2xl sm:w-[40rem] sm:max-w-[calc(100vw-2rem)]">
        <header className="border-base-300/60 bg-base-200/35 flex shrink-0 items-center justify-between gap-3 border-b px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="bg-primary/10 text-primary flex h-7 w-7 shrink-0 items-center justify-center rounded-lg">
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <h2 id="advanced-parameters-title" className="text-sm font-bold">
              Parâmetros Completos, Selos de Qualidade e Fontes
            </h2>
          </div>
          <button
            type="button"
            onClick={requestClose}
            className="btn btn-ghost btn-sm btn-square"
            aria-label="Fechar editor de parâmetros"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>

        <div className="border-base-300/60 shrink-0 border-b px-4 py-3">
          <div
            className="flex flex-wrap gap-1.5"
            role="tablist"
            aria-label="Categorias de parâmetros do simulador"
            onKeyDown={(e) => {
              const currentIndex = tabs.findIndex((t) => t.id === advancedTab);
              if (currentIndex === -1) return;
              let nextIndex: number | null = null;
              if (e.key === 'ArrowRight') {
                nextIndex = (currentIndex + 1) % tabs.length;
              } else if (e.key === 'ArrowLeft') {
                nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
              } else if (e.key === 'Home') {
                nextIndex = 0;
              } else if (e.key === 'End') {
                nextIndex = tabs.length - 1;
              }
              if (nextIndex === null) return;
              e.preventDefault();
              const nextTab = tabs[nextIndex];
              setAdvancedTab(nextTab.id);
              tabRefs.current[nextTab.id]?.focus();
            }}
          >
            {tabs.map((tab) => {
              const isActive = advancedTab === tab.id;
              const fuelTheme = tab.id !== 'general' ? FUEL_THEME[tab.id] : null;
              return (
                <button
                  key={tab.id}
                  id={`advanced-tab-${tab.id}`}
                  ref={(el) => {
                    tabRefs.current[tab.id] = el;
                  }}
                  type="button"
                  role="tab"
                  tabIndex={isActive ? 0 : -1}
                  aria-selected={isActive}
                  aria-controls={`advanced-tabpanel-${tab.id}`}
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
        </div>

        <div
          id={`advanced-tabpanel-${advancedTab}`}
          role="tabpanel"
          aria-labelledby={`advanced-tab-${advancedTab}`}
          tabIndex={0}
          className="min-h-0 flex-1 overflow-y-auto p-4 focus:outline-none"
        >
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
              segment={segment}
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
      </div>

      <form method="dialog" className="modal-backdrop">
        <button type="submit" tabIndex={-1} aria-hidden="true">
          Fechar
        </button>
      </form>
    </dialog>
  );
};
