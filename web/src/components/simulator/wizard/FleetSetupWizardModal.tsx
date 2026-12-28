import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Bus, Check, Truck, X } from 'lucide-react';
import {
  calculateDepotPower,
  resolveBiomethaneConsumption,
  simulate,
} from '../../../lib/calc';
import { getDieselLabel } from '../../../lib/theme/fuels';
import { SEGMENT_META } from '../../../lib/theme/segments';
import type {
  SimulationParameters,
  VehicleSegmentId,
} from '../../../lib/types/parameters';
import {
  buildWizardParams,
  createWizardDraft,
  getMonthlyKmBounds,
  scaleConsumptionsToDiesel,
  selectGasChannel,
  type WizardDraft,
} from './wizardModel';
import {
  ConsumptionPreviewStep,
  DieselStep,
  GasChannelStep,
  OperationStep,
} from './WizardSteps';

interface FleetSetupWizardModalProps {
  open: boolean;
  onClose: () => void;
  currentParams: SimulationParameters;
  defaults: SimulationParameters;
  currentFleetSize: number;
  segment?: VehicleSegmentId;
  onApply: (nextParams: SimulationParameters, nextFleetSize: number) => void;
}

const STEP_LABELS = [
  '1. Operação',
  '2. Diesel Atual',
  '3. Garagem & Infra',
  '4. Rendimentos',
] as const;

export const FleetSetupWizardModal: React.FC<FleetSetupWizardModalProps> = ({
  open,
  onClose,
  currentParams,
  defaults,
  currentFleetSize,
  segment = 'truck',
  onApply,
}) => {
  const VehicleIcon = segment === 'bus' ? Bus : Truck;
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<WizardDraft>(() =>
    createWizardDraft(currentParams, currentFleetSize)
  );

  // Sync draft state each time modal opens
  const [prevOpen, setPrevOpen] = useState(false);
  if (open && !prevOpen) {
    setPrevOpen(true);
    setStep(0);
    setDraft(createWizardDraft(currentParams, currentFleetSize));
  } else if (!open && prevOpen) {
    setPrevOpen(false);
  }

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

  const patchDraft = (patch: Partial<WizardDraft>) =>
    setDraft((prev) => ({ ...prev, ...patch }));

  const draftParams = useMemo(() => {
    if (!open) return null;
    try {
      return buildWizardParams(draft, currentParams, defaults);
    } catch {
      return null;
    }
  }, [open, draft, currentParams, defaults]);

  const depotPower = useMemo(() => {
    if (!draftParams) return null;
    return calculateDepotPower(draftParams, draft.fleetSize);
  }, [draftParams, draft.fleetSize]);

  const preview = useMemo(() => {
    if (!draftParams) return null;
    try {
      return {
        results: simulate(draftParams, draft.fleetSize),
        bioConsumption: resolveBiomethaneConsumption(draftParams),
      };
    } catch {
      return null;
    }
  }, [draftParams, draft.fleetSize]);

  const handleSubmit = () => {
    onApply(buildWizardParams(draft, currentParams, defaults), draft.fleetSize);
    requestClose();
  };

  const { min: minMonthlyKm, max: maxMonthlyKm } = getMonthlyKmBounds(defaults);
  const eletricoChargeEffPct = Math.round(
    (currentParams.vehicles.eletrico.charging_efficiency?.value ?? 0.9) * 100
  );
  const dieselLabel = getDieselLabel(currentParams.general.biodiesel_blend.value);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="fleet-wizard-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) requestClose();
      }}
      className="bg-base-100 text-base-content border-base-300 m-auto max-h-[90dvh] w-[min(94vw,38rem)] max-w-none overflow-hidden overscroll-contain rounded-2xl border p-0 shadow-2xl backdrop:bg-black/55 backdrop:backdrop-blur-[2px]"
    >
      <div className="flex max-h-[90dvh] flex-col">
        <div className="border-base-300/70 bg-base-200/40 flex items-center justify-between gap-3 border-b px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2">
            <VehicleIcon className="text-primary h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2
                id="fleet-wizard-title"
                className="text-base-content truncate text-sm font-bold sm:text-base"
              >
                Configurar minha frota
              </h2>
              <p className="text-base-content/70 text-xs">
                Calibre o simulador para {SEGMENT_META[segment].label.toLowerCase()}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label="Fechar assistente de configuração da frota"
            className="btn btn-ghost btn-sm btn-circle shrink-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div
          className="border-base-300/60 bg-base-100 grid grid-cols-4 gap-1 border-b px-4 py-2.5 text-xs"
          role="tablist"
          aria-label="Etapas do assistente"
        >
          {STEP_LABELS.map((label, idx) => (
            <button
              key={label}
              type="button"
              role="tab"
              aria-selected={step === idx}
              onClick={() => setStep(idx)}
              className={`cursor-pointer truncate rounded-lg px-2 py-1.5 text-center text-xs font-semibold transition-colors ${
                step === idx
                  ? 'bg-primary text-primary-content'
                  : idx < step
                    ? 'bg-primary/15 text-primary'
                    : 'bg-base-200/60 text-base-content/70 hover:bg-base-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4 text-xs">
          {step === 0 && (
            <OperationStep
              draft={draft}
              onPatch={patchDraft}
              minMonthlyKm={minMonthlyKm}
              maxMonthlyKm={maxMonthlyKm}
              horizonOptions={SEGMENT_META[segment].horizonQuickOptions}
            />
          )}
          {step === 1 && (
            <DieselStep
              draft={draft}
              onPatch={patchDraft}
              defaultDieselPrice={defaults.vehicles.diesel.energy_price.value}
              consumptionHint={SEGMENT_META[segment].wizardDieselHint}
            />
          )}
          {step === 2 && (
            <GasChannelStep
              draft={draft}
              onPatch={patchDraft}
              defaultGnvPrice={defaults.vehicles.gnv.energy_price.value}
              segment={segment}
              depotPower={depotPower}
              onSelectChannel={(ch) =>
                setDraft((prev) => selectGasChannel(prev, ch, defaults))
              }
            />
          )}
          {step === 3 && (
            <ConsumptionPreviewStep
              draft={draft}
              onPatch={patchDraft}
              defaults={defaults}
              dieselLabel={dieselLabel}
              eletricoChargeEffPct={eletricoChargeEffPct}
              preview={preview}
              onScaleToDiesel={() =>
                setDraft((prev) => scaleConsumptionsToDiesel(prev, defaults))
              }
            />
          )}
        </div>

        <div className="border-base-300/70 bg-base-200/35 flex items-center justify-between gap-2 border-t px-5 py-3">
          <button
            type="button"
            onClick={() => (step === 0 ? requestClose() : setStep((s) => s - 1))}
            className="btn btn-ghost btn-sm gap-1.5 text-xs"
          >
            {step > 0 && <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />}
            <span>{step === 0 ? 'Cancelar' : 'Voltar'}</span>
          </button>

          {step < STEP_LABELS.length - 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(STEP_LABELS.length - 1, s + 1))}
              className="btn btn-primary btn-sm gap-1.5 text-xs"
            >
              <span>Próximo</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSubmit}
              className="btn btn-primary btn-sm gap-1.5 text-xs"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Aplicar no Simulador</span>
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
};
