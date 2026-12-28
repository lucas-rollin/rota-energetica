import type { SimulationParameters } from '../../../lib/types/parameters';
import {
  GARAGE_TG6_GNV_NOTES,
  GARAGE_TG6_GNV_PRICE,
  GARAGE_TG6_INFRA_CAPEX,
} from '../ScenarioPresets';

export type GasChannel = 'pump' | 'garage_tg6';

export interface WizardDraft {
  fleetSize: number;
  monthlyKm: number;
  horizonYears: number;
  dieselPrice: number;
  dieselConsumption: number;
  gasChannel: GasChannel;
  gnvPrice: number;
  gnvInfraCapex: number;
  eletricoInfraPerVehicle: number;
  eletricoInfraBase: number;
  gnvConsumption: number;
  eletricoConsumption: number;
}

export function createWizardDraft(
  params: SimulationParameters,
  fleetSize: number
): WizardDraft {
  return {
    fleetSize,
    monthlyKm: Math.round(params.general.annual_distance_km.value / 12),
    horizonYears: Math.round(params.general.horizon_years.value),
    dieselPrice: params.vehicles.diesel.energy_price.value,
    dieselConsumption: params.vehicles.diesel.consumption?.value ?? 2.5,
    gasChannel:
      params.vehicles.gnv.energy_price.source_id === 'P09' ? 'garage_tg6' : 'pump',
    gnvPrice: params.vehicles.gnv.energy_price.value,
    gnvInfraCapex: params.vehicles.gnv.infrastructure_capex_base?.value ?? 0,
    eletricoInfraPerVehicle:
      params.vehicles.eletrico.infrastructure_capex_per_vehicle?.value ?? 0,
    eletricoInfraBase: params.vehicles.eletrico.infrastructure_capex_base?.value ?? 0,
    gnvConsumption: params.vehicles.gnv.consumption?.value ?? 2.3,
    eletricoConsumption: params.vehicles.eletrico.consumption?.value ?? 0.8,
  };
}

export function getMonthlyKmBounds(defaults: SimulationParameters): {
  min: number;
  max: number;
} {
  return {
    min: Math.ceil((defaults.general.annual_distance_km.min ?? 20_000) / 12),
    max: Math.floor((defaults.general.annual_distance_km.max ?? 250_000) / 12),
  };
}

export function selectGasChannel(
  draft: WizardDraft,
  channel: GasChannel,
  defaults: SimulationParameters
): WizardDraft {
  if (channel === 'garage_tg6') {
    return {
      ...draft,
      gasChannel: channel,
      gnvPrice: GARAGE_TG6_GNV_PRICE,
      gnvInfraCapex:
        draft.gnvInfraCapex === 0 ? GARAGE_TG6_INFRA_CAPEX : draft.gnvInfraCapex,
    };
  }
  return {
    ...draft,
    gasChannel: channel,
    gnvPrice: defaults.vehicles.gnv.energy_price.value,
    gnvInfraCapex: 0,
  };
}

export function scaleConsumptionsToDiesel(
  draft: WizardDraft,
  defaults: SimulationParameters
): WizardDraft {
  const baseDiesel = defaults.vehicles.diesel.consumption?.value ?? 2.5;
  const baseGnv = defaults.vehicles.gnv.consumption?.value ?? 2.3;
  const baseElec = defaults.vehicles.eletrico.consumption?.value ?? 0.8;
  const ratio = draft.dieselConsumption / baseDiesel;
  return {
    ...draft,
    gnvConsumption: Number(Math.max(0.5, baseGnv * ratio).toFixed(1)),
    eletricoConsumption: Number(Math.max(0.2, baseElec * ratio).toFixed(2)),
  };
}

export function buildWizardParams(
  draft: WizardDraft,
  currentParams: SimulationParameters,
  defaults: SimulationParameters
): SimulationParameters {
  const next = JSON.parse(JSON.stringify(currentParams)) as SimulationParameters;
  next.general.annual_distance_km.value = Math.max(
    1000,
    Math.round(draft.monthlyKm * 12)
  );
  next.general.horizon_years.value = Math.max(1, Math.round(draft.horizonYears));
  next.vehicles.diesel.energy_price.value = Math.max(0.01, draft.dieselPrice);
  if (next.vehicles.diesel.consumption) {
    next.vehicles.diesel.consumption.value = Math.max(0.1, draft.dieselConsumption);
  }
  next.vehicles.gnv.energy_price.value = Math.max(0.01, draft.gnvPrice);
  if (draft.gasChannel === 'garage_tg6') {
    next.vehicles.gnv.energy_price.source_id = 'P09';
    next.vehicles.gnv.energy_price.badge = 'Primária';
    next.vehicles.gnv.energy_price.notes = GARAGE_TG6_GNV_NOTES;
  } else {
    next.vehicles.gnv.energy_price.source_id =
      defaults.vehicles.gnv.energy_price.source_id;
    next.vehicles.gnv.energy_price.badge = defaults.vehicles.gnv.energy_price.badge;
    next.vehicles.gnv.energy_price.notes = defaults.vehicles.gnv.energy_price.notes;
    // Switching back to public pump must not leave a hidden gas-station CAPEX on biomethane (e.g. from Garagem 120 un).
    if (next.vehicles.biometano.infrastructure_capex_base) {
      next.vehicles.biometano.infrastructure_capex_base.value = 0;
    }
  }
  if (next.vehicles.gnv.infrastructure_capex_base) {
    next.vehicles.gnv.infrastructure_capex_base.value = Math.max(0, draft.gnvInfraCapex);
  }
  if (next.vehicles.eletrico.infrastructure_capex_per_vehicle) {
    next.vehicles.eletrico.infrastructure_capex_per_vehicle.value = Math.max(
      0,
      draft.eletricoInfraPerVehicle
    );
  }
  if (next.vehicles.eletrico.infrastructure_capex_base) {
    next.vehicles.eletrico.infrastructure_capex_base.value = Math.max(
      0,
      draft.eletricoInfraBase
    );
  }
  if (next.vehicles.gnv.consumption) {
    next.vehicles.gnv.consumption.value = Math.max(0.1, draft.gnvConsumption);
  }
  if (next.vehicles.eletrico.consumption) {
    next.vehicles.eletrico.consumption.value = Math.max(0.05, draft.eletricoConsumption);
  }
  return next;
}
