import { describe, expect, it } from 'vitest';
import defaultParametersJson from '../../../../../data/parameters.json';
import { resolveSegmentParameters } from '../../../lib/data/parameters';
import type { SimulationParameters } from '../../../lib/types/parameters';
import {
  GARAGE_TG6_GNV_NOTES,
  GARAGE_TG6_GNV_PRICE,
  GARAGE_TG6_INFRA_CAPEX,
  PRESETS,
} from '../ScenarioPresets';
import {
  buildWizardParams,
  createWizardDraft,
  getMonthlyKmBounds,
  scaleConsumptionsToDiesel,
  selectGasChannel,
} from './wizardModel';

const defaults = defaultParametersJson as unknown as SimulationParameters;

describe('wizardModel', () => {
  it('initializes draft from current parameters and detects TG6 channel', () => {
    const baseDraft = createWizardDraft(defaults, 1);
    expect(baseDraft.fleetSize).toBe(1);
    expect(baseDraft.monthlyKm).toBe(10_000);
    expect(baseDraft.gasChannel).toBe('pump');
    expect(baseDraft.gnvInfraCapex).toBe(0);

    const tg6Params = PRESETS.find((p) => p.id === 'gnv-garage-tg6')!.apply(defaults);
    const tg6Draft = createWizardDraft(tg6Params, 20);
    expect(tg6Draft.gasChannel).toBe('garage_tg6');
    expect(tg6Draft.gnvPrice).toBe(GARAGE_TG6_GNV_PRICE);
    expect(tg6Draft.gnvInfraCapex).toBe(GARAGE_TG6_INFRA_CAPEX);
  });

  it('switches gas channel cleanly and preserves custom garage CAPEX', () => {
    const baseDraft = createWizardDraft(defaults, 20);
    const garageDraft = selectGasChannel(baseDraft, 'garage_tg6', defaults);
    expect(garageDraft.gnvPrice).toBe(GARAGE_TG6_GNV_PRICE);
    expect(garageDraft.gnvInfraCapex).toBe(GARAGE_TG6_INFRA_CAPEX);

    const customCapex = selectGasChannel(
      { ...garageDraft, gnvInfraCapex: 900_000 },
      'garage_tg6',
      defaults
    );
    expect(customCapex.gnvInfraCapex).toBe(900_000);

    const backToPump = selectGasChannel(customCapex, 'pump', defaults);
    expect(backToPump.gasChannel).toBe('pump');
    expect(backToPump.gnvPrice).toBe(defaults.vehicles.gnv.energy_price.value);
    expect(backToPump.gnvInfraCapex).toBe(0);
  });

  it('scales alternative consumptions proportionally to Diesel with safe floors', () => {
    const baseDraft = createWizardDraft(defaults, 1);
    const heavierRoute = scaleConsumptionsToDiesel(
      { ...baseDraft, dieselConsumption: 2.0 },
      defaults
    );
    expect(heavierRoute.gnvConsumption).toBe(1.8);
    expect(heavierRoute.eletricoConsumption).toBe(0.64);

    const floored = scaleConsumptionsToDiesel(
      { ...baseDraft, dieselConsumption: 0.1 },
      defaults
    );
    expect(floored.gnvConsumption).toBe(0.5);
    expect(floored.eletricoConsumption).toBe(0.2);
  });

  it('syncs GNV source_id, badge, and notes in both channel directions', () => {
    const baseDraft = createWizardDraft(defaults, 20);
    const garageParams = buildWizardParams(
      selectGasChannel(baseDraft, 'garage_tg6', defaults),
      defaults,
      defaults
    );
    expect(garageParams.vehicles.gnv.energy_price.source_id).toBe('P09');
    expect(garageParams.vehicles.gnv.energy_price.badge).toBe('Primária');
    expect(garageParams.vehicles.gnv.energy_price.notes).toBe(GARAGE_TG6_GNV_NOTES);
    expect(garageParams.vehicles.gnv.infrastructure_capex_base?.value).toBe(
      GARAGE_TG6_INFRA_CAPEX
    );

    const pumpParams = buildWizardParams(
      selectGasChannel(createWizardDraft(garageParams, 20), 'pump', defaults),
      garageParams,
      defaults
    );
    expect(pumpParams.vehicles.gnv.energy_price.source_id).toBe(
      defaults.vehicles.gnv.energy_price.source_id
    );
    expect(pumpParams.vehicles.gnv.energy_price.badge).toBe(
      defaults.vehicles.gnv.energy_price.badge
    );
    expect(pumpParams.vehicles.gnv.energy_price.notes).toBe(
      defaults.vehicles.gnv.energy_price.notes
    );
    expect(pumpParams.vehicles.gnv.infrastructure_capex_base?.value).toBe(0);
  });

  it('keeps monthly km bounds strictly inside annual_distance_km reference limits', () => {
    const bounds = getMonthlyKmBounds(defaults);
    expect(bounds.min * 12).toBeGreaterThanOrEqual(
      defaults.general.annual_distance_km.min!
    );
    expect(bounds.max * 12).toBeLessThanOrEqual(defaults.general.annual_distance_km.max!);
  });

  it('builds and scales urban bus wizard drafts accurately against bus segment defaults', () => {
    const busDefaults = resolveSegmentParameters(defaults, 'bus');
    const draft = createWizardDraft(busDefaults, 20);
    expect(draft.fleetSize).toBe(20);
    expect(draft.monthlyKm).toBe(6500);
    expect(draft.horizonYears).toBe(10);
    expect(draft.dieselConsumption).toBe(2.2);
    expect(draft.gnvConsumption).toBe(2.0);
    expect(draft.eletricoConsumption).toBe(0.8);

    const busBounds = getMonthlyKmBounds(busDefaults);
    expect(busBounds.min * 12).toBeGreaterThanOrEqual(
      busDefaults.general.annual_distance_km.min!
    );
    expect(busBounds.max * 12).toBeLessThanOrEqual(
      busDefaults.general.annual_distance_km.max!
    );

    const scaled = scaleConsumptionsToDiesel(
      { ...draft, dieselConsumption: 1.98 },
      busDefaults
    );
    expect(scaled.gnvConsumption).toBeCloseTo(1.8, 2);
    expect(scaled.eletricoConsumption).toBeCloseTo(0.72, 2);

    const built = buildWizardParams(
      {
        ...draft,
        horizonYears: 15,
        eletricoInfraPerVehicle: 615_000,
        eletricoInfraBase: 36_000_000,
      },
      busDefaults,
      busDefaults
    );
    expect(built.general.horizon_years.value).toBe(15);
    expect(built.general.annual_distance_km.value).toBe(78000);
    expect(built.vehicles.eletrico.payload_penalty_kg).toBeUndefined();
    expect(built.vehicles.eletrico.infrastructure_capex_per_vehicle?.value).toBe(615_000);
    expect(built.vehicles.eletrico.infrastructure_capex_base?.value).toBe(36_000_000);

    // Switching from Garagem 120 un back to public pump also clears biomethane compressor CAPEX
    const depotLike = structuredClone(busDefaults);
    depotLike.vehicles.gnv.energy_price.source_id = 'P09';
    depotLike.vehicles.gnv.infrastructure_capex_base!.value = 6_000_000;
    depotLike.vehicles.biometano.infrastructure_capex_base!.value = 6_000_000;
    const switchedToPump = buildWizardParams(
      selectGasChannel(createWizardDraft(depotLike, 120), 'pump', busDefaults),
      depotLike,
      busDefaults
    );
    expect(switchedToPump.vehicles.gnv.infrastructure_capex_base?.value).toBe(0);
    expect(switchedToPump.vehicles.biometano.infrastructure_capex_base?.value).toBe(0);
  });
});
