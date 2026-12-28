import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import defaultParametersJson from '../../../../data/parameters.json';
import type { SimulationParameters } from '../../lib/types/parameters';

const defaultParams = defaultParametersJson as unknown as SimulationParameters;

const mockStateSlots: unknown[] = [];
let hookIdx = 0;

function resetHookCursor() {
  hookIdx = 0;
}

function resetAllHooks() {
  mockStateSlots.length = 0;
  hookIdx = 0;
}

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');
  return {
    ...actual,
    useState: <T>(init: T | (() => T)) => {
      const idx = hookIdx++;
      if (!(idx in mockStateSlots)) {
        mockStateSlots[idx] = typeof init === 'function' ? (init as () => T)() : init;
      }
      const setState = (updater: T | ((prev: T) => T)) => {
        mockStateSlots[idx] =
          typeof updater === 'function'
            ? (updater as (prev: T) => T)(mockStateSlots[idx] as T)
            : updater;
      };
      return [mockStateSlots[idx] as T, setState] as const;
    },
    useMemo: <T>(factory: () => T) => {
      hookIdx++;
      return factory();
    },
    useEffect: (effect: () => void | (() => void)) => {
      hookIdx++;
      effect();
    },
  };
});

import { resolveSegmentParameters } from '../../lib/data/parameters';
import {
  BUS_BRT_ANNUAL_KM,
  BUS_DEPOT_120_BEV_FIXED_CAPEX,
  BUS_DEPOT_120_BEV_UNIT_CAPEX,
  BUS_DEPOT_120_FLEET_SIZE,
  BUS_DEPOT_120_GAS_FIXED_CAPEX,
  BUS_MUNICIPAL_BIOMETHANE_PRICE,
  BUS_PRESETS,
  GARAGE_TG6_FLEET_SIZE,
  GARAGE_TG6_GNV_PRICE,
  GARAGE_TG6_INFRA_CAPEX,
  getPresetsForSegment,
  PRESETS,
} from './ScenarioPresets';
import { useSimulationState } from './useSimulationState';

describe('useSimulationState', () => {
  beforeEach(() => {
    resetAllHooks();
  });

  afterEach(() => {
    resetAllHooks();
  });

  function useTestSimState() {
    resetHookCursor();
    return useSimulationState(defaultParams);
  }

  it('initializes with default preset and calculates baseline simulation outputs', () => {
    const state = useTestSimState();
    expect(state.activePresetId).toBe('default');
    expect(state.alteredCount).toBe(0);
    expect(state.fleetSize).toBe(1);
    expect(state.residualScenario).toBe('base');
    expect(state.simulationError).toBeNull();
    expect(state.results).not.toBeNull();
    expect(state.residualBand?.eletrico.lowTco).toBeGreaterThan(
      state.residualBand?.eletrico.highTco ?? 0
    );
  });

  it('applies historical prices and preserves default preset for 12-week baseline window', () => {
    let state = useTestSimState();

    state.handleApplyHistoricalPrices({
      diesel: 7.5,
      gnv: 5.5,
      eletrico: 0.72,
      window: {
        startWeek: '2022-W20',
        endWeek: '2022-W31',
        startDate: '2022-05-16',
        endDate: '2022-08-07',
        weeksCount: 12,
        label: 'Pico 2022',
        isDefault: false,
      },
    });
    state = useTestSimState();
    expect(state.activePresetId).toBe('custom');
    expect(state.activePriceWindow?.label).toBe('Pico 2022');
    expect(state.params.vehicles.diesel.energy_price.value).toBe(7.5);
    expect(state.params.vehicles.eletrico.energy_price.value).toBe(0.72);
    expect(state.alteredCount).toBeGreaterThan(0);

    // Reverting to default 12-week baseline aligns electric depot rate and restores 'default'
    state.handleApplyHistoricalPrices({
      diesel: defaultParams.vehicles.diesel.energy_price.value,
      gnv: defaultParams.vehicles.gnv.energy_price.value,
      eletrico: 0.65,
      window: {
        startWeek: '2026-W37',
        endWeek: '2026-W48',
        startDate: '2026-09-07',
        endDate: '2026-11-29',
        weeksCount: 12,
        label: 'Últimas 12 semanas',
        isDefault: true,
      },
    });
    state = useTestSimState();
    expect(state.activePresetId).toBe('default');
    expect(state.activePriceWindow).toBeNull();
    expect(state.alteredCount).toBe(0);
    expect(state.params.vehicles.eletrico.energy_price.value).toBe(
      defaultParams.vehicles.eletrico.energy_price.value
    );
  });

  it('handles parameter updates, resets, presets, and simulation errors safely', () => {
    let state = useTestSimState();

    // No-op update does not mark custom
    state.handleGeneralChange('horizon_years', defaultParams.general.horizon_years.value);
    state = useTestSimState();
    expect(state.activePresetId).toBe('default');

    // Update general & vehicle fields
    state.handleGeneralChange('horizon_years', 10);
    state = useTestSimState();
    expect(state.activePresetId).toBe('custom');
    expect(state.alteredCount).toBe(1);

    state.handleGeneralReset('horizon_years');
    state = useTestSimState();
    expect(state.alteredCount).toBe(0);

    state.handleVehicleChange('diesel', 'energy_price', 8.0);
    state = useTestSimState();
    expect(state.params.vehicles.diesel.energy_price.value).toBe(8.0);

    state.handleVehicleReset('diesel', 'energy_price');
    state = useTestSimState();
    expect(state.params.vehicles.diesel.energy_price.value).toBe(
      defaultParams.vehicles.diesel.energy_price.value
    );

    // Invalid consumption triggers guarded simulationError
    state.handleVehicleChange('diesel', 'consumption', -1);
    state = useTestSimState();
    expect(state.simulationError).not.toBeNull();
    expect(state.results).toBeNull();

    // Apply preset and reset all
    const presetParams = structuredClone(defaultParams);
    presetParams.general.annual_distance_km.value = 50000;
    state.handleApplyPreset(presetParams, 'regional');
    state = useTestSimState();
    expect(state.activePresetId).toBe('regional');
    expect(state.simulationError).toBeNull();

    state.handleResetAll();
    state = useTestSimState();
    expect(state.activePresetId).toBe('default');
    expect(state.alteredCount).toBe(0);
  });

  it('applies Garagem SC (TG6) preset with P09 source, diluted compressor CAPEX, and restores P01 on reset or historical window', () => {
    const tg6Preset = PRESETS.find((preset) => preset.id === 'gnv-garage-tg6');
    expect(tg6Preset).toBeDefined();

    let state = useTestSimState();
    const tg6Params = tg6Preset!.apply(defaultParams);
    expect(tg6Preset!.getBadge(defaultParams)).toBe('GNV R$ 3,12/m³ · 20 un');
    expect(tg6Preset!.recommendedFleetSize).toBe(GARAGE_TG6_FLEET_SIZE);

    state.handleApplyPreset(tg6Params, 'gnv-garage-tg6', tg6Preset!.recommendedFleetSize);
    state = useTestSimState();
    expect(state.activePresetId).toBe('gnv-garage-tg6');
    expect(state.fleetSize).toBe(GARAGE_TG6_FLEET_SIZE);
    expect(state.params.vehicles.gnv.energy_price.value).toBe(GARAGE_TG6_GNV_PRICE);
    expect(state.params.vehicles.gnv.energy_price.source_id).toBe('P09');
    expect(state.params.vehicles.gnv.energy_price.badge).toBe('Primária');
    expect(state.params.vehicles.gnv.infrastructure_capex_base?.value).toBe(
      GARAGE_TG6_INFRA_CAPEX
    );
    expect(state.results?.gnv.tcoBreakdown.infrastructureCapex).toBeCloseTo(
      GARAGE_TG6_INFRA_CAPEX / GARAGE_TG6_FLEET_SIZE,
      2
    );
    expect(state.hasInfrastructureCapex).toBe(true);
    expect(state.simulationError).toBeNull();

    // Changing fleet size on TG6 updates diluted CAPEX and marks scenario custom
    state.handleFleetSizeChange(10);
    state = useTestSimState();
    expect(state.fleetSize).toBe(10);
    expect(state.activePresetId).toBe('custom');
    expect(state.results?.gnv.tcoBreakdown.infrastructureCapex).toBeCloseTo(
      GARAGE_TG6_INFRA_CAPEX / 10,
      2
    );

    // Resetting GNV price restores value and P01 metadata from defaults
    state.handleVehicleReset('gnv', 'energy_price');
    state = useTestSimState();
    expect(state.params.vehicles.gnv.energy_price.value).toBe(
      defaultParams.vehicles.gnv.energy_price.value
    );
    expect(state.params.vehicles.gnv.energy_price.source_id).toBe(
      defaultParams.vehicles.gnv.energy_price.source_id
    );
    expect(state.params.vehicles.gnv.energy_price.badge).toBe(
      defaultParams.vehicles.gnv.energy_price.badge
    );

    // Switching from TG6 preset to historical ANP window restores P01 source metadata
    state.handleApplyPreset(tg6Preset!.apply(defaultParams), 'gnv-garage-tg6');
    state = useTestSimState();
    state.handleApplyHistoricalPrices({
      diesel: 7.4,
      gnv: 5.1,
      eletrico: 0.85,
      window: {
        startWeek: '2026-W01',
        endWeek: '2026-W12',
        startDate: '2026-01-01',
        endDate: '2026-03-22',
        weeksCount: 12,
        label: 'Q1 2026',
        isDefault: false,
      },
    });
    state = useTestSimState();
    expect(state.params.vehicles.gnv.energy_price.value).toBe(5.1);
    expect(state.params.vehicles.gnv.energy_price.source_id).toBe(
      defaultParams.vehicles.gnv.energy_price.source_id
    );
    expect(state.params.vehicles.gnv.energy_price.badge).toBe(
      defaultParams.vehicles.gnv.energy_price.badge
    );

    // Custom wizard scenario updates both params and fleet size
    const customParams = structuredClone(defaultParams);
    customParams.vehicles.diesel.energy_price.value = 6.9;
    state.handleApplyCustomScenario(customParams, 15);
    state = useTestSimState();
    expect(state.activePresetId).toBe('custom');
    expect(state.fleetSize).toBe(15);
    expect(state.params.vehicles.diesel.energy_price.value).toBe(6.9);
  });

  it('switches cleanly between truck and urban bus segments, disables freight payload penalty, and applies bus presets', () => {
    let state = useTestSimState();
    expect(state.segment).toBe('truck');
    expect(state.params.general.annual_distance_km.value).toBe(120000);

    // Enable payload penalty in truck mode first
    state.handlePayloadEnabledChange(true);
    state = useTestSimState();
    expect(state.payloadOptions.enabled).toBe(true);

    // Switch to urban bus segment from a dirty truck state
    state.handleFleetSizeChange(12);
    state.setResidualScenario('high');
    state.handleDieselPayloadKgChange(24000);
    state.handleSegmentChange('bus');
    state = useTestSimState();
    expect(state.segment).toBe('bus');
    expect(state.activePresetId).toBe('default');
    expect(state.alteredCount).toBe(0);
    expect(state.fleetSize).toBe(1);
    expect(state.residualScenario).toBe('base');
    expect(state.activePriceWindow).toBeNull();
    expect(state.payloadOptions.enabled).toBe(false);
    expect(state.params.general.annual_distance_km.value).toBe(78000);
    expect(state.params.general.horizon_years.value).toBe(10);
    expect(state.params.vehicles.diesel.vehicle_purchase_price.value).toBe(750000);
    expect(state.params.vehicles.eletrico.vehicle_purchase_price.value).toBe(2500000);
    expect(state.results?.eletrico.payloadPenaltyKg).toBe(0);
    expect(state.results?.eletrico.tcoBreakdown.pvPayloadCapacity).toBe(0);

    // Payload handlers are guarded no-ops in bus mode
    state.handlePayloadEnabledChange(true);
    state.handleDieselPayloadKgChange(22000);
    state = useTestSimState();
    expect(state.payloadOptions.enabled).toBe(false);
    expect(state.activePresetId).toBe('default');

    // Re-selecting the active segment is a no-op that preserves edits
    state.handleGeneralChange('annual_distance_km', 90000);
    state = useTestSimState();
    expect(state.params.general.annual_distance_km.value).toBe(90000);
    state.handleSegmentChange('bus');
    state = useTestSimState();
    expect(state.params.general.annual_distance_km.value).toBe(90000);

    // Resetting fields in bus mode resolves against bus segmentDefaults (not truck)
    state.handleVehicleChange('eletrico', 'vehicle_purchase_price', 2900000);
    state.handleGeneralReset('annual_distance_km');
    state.handleVehicleReset('eletrico', 'vehicle_purchase_price');
    state = useTestSimState();
    expect(state.params.general.annual_distance_km.value).toBe(78000);
    expect(state.params.vehicles.eletrico.vehicle_purchase_price.value).toBe(2500000);

    // Apply bus-specific presets including TG6 and verify leaving TG6 resets fleetSize to 1
    const busPresets = getPresetsForSegment('bus');
    expect(busPresets).toEqual(BUS_PRESETS);

    const tg6BusPreset = busPresets.find((p) => p.id === 'gnv-garage-tg6');
    expect(tg6BusPreset).toBeDefined();
    state.handleApplyPreset(
      tg6BusPreset!.apply(state.segmentDefaults),
      'gnv-garage-tg6',
      tg6BusPreset!.recommendedFleetSize
    );
    state = useTestSimState();
    expect(state.activePresetId).toBe('gnv-garage-tg6');
    expect(state.fleetSize).toBe(GARAGE_TG6_FLEET_SIZE);
    expect(state.params.vehicles.gnv.energy_price.value).toBe(GARAGE_TG6_GNV_PRICE);
    expect(state.params.vehicles.gnv.energy_price.source_id).toBe('P09');
    expect(state.params.vehicles.gnv.infrastructure_capex_base?.value).toBe(
      GARAGE_TG6_INFRA_CAPEX
    );

    const municipalPreset = busPresets.find((p) => p.id === 'biomethane-municipal');
    expect(municipalPreset).toBeDefined();
    state.handleApplyPreset(
      municipalPreset!.apply(state.segmentDefaults),
      'biomethane-municipal'
    );
    state = useTestSimState();
    expect(state.activePresetId).toBe('biomethane-municipal');
    expect(state.fleetSize).toBe(1);
    expect(state.params.vehicles.biometano.energy_price.value).toBe(
      BUS_MUNICIPAL_BIOMETHANE_PRICE
    );

    const brtPreset = busPresets.find((p) => p.id === 'bus-brt');
    expect(brtPreset).toBeDefined();
    state.handleApplyPreset(brtPreset!.apply(state.segmentDefaults), 'bus-brt');
    state = useTestSimState();
    expect(state.params.general.annual_distance_km.value).toBe(BUS_BRT_ANNUAL_KM);

    const depot120Preset = busPresets.find((p) => p.id === 'bus-depot-120');
    expect(depot120Preset).toBeDefined();
    state.handleApplyPreset(
      depot120Preset!.apply(state.segmentDefaults),
      'bus-depot-120',
      depot120Preset!.recommendedFleetSize
    );
    state = useTestSimState();
    expect(state.activePresetId).toBe('bus-depot-120');
    expect(state.fleetSize).toBe(BUS_DEPOT_120_FLEET_SIZE);
    expect(state.hasInfrastructureCapex).toBe(true);
    expect(state.results?.eletrico.tcoBreakdown.infrastructureCapexUnit).toBe(
      BUS_DEPOT_120_BEV_UNIT_CAPEX
    );
    expect(state.results?.eletrico.tcoBreakdown.infrastructureCapexFixedPerVehicle).toBe(
      BUS_DEPOT_120_BEV_FIXED_CAPEX / BUS_DEPOT_120_FLEET_SIZE
    );
    expect(state.results?.biometano.tcoBreakdown.infrastructureCapexFixedPerVehicle).toBe(
      BUS_DEPOT_120_GAS_FIXED_CAPEX / BUS_DEPOT_120_FLEET_SIZE
    );

    // Leaving fleet-pinned bus-depot-120 for a non-pinned preset resets fleetSize to 1
    state.handleApplyPreset(brtPreset!.apply(state.segmentDefaults), 'bus-brt');
    state = useTestSimState();
    expect(state.fleetSize).toBe(1);

    // 1-click electric depot reference updates both I_unit and I_base atomically
    state.handleApplyElectricDepotReference(615_000, 36_000_000);
    state = useTestSimState();
    expect(state.activePresetId).toBe('custom');
    expect(state.hasInfrastructureCapex).toBe(true);
    expect(state.params.vehicles.eletrico.infrastructure_capex_per_vehicle?.value).toBe(
      615_000
    );
    expect(state.params.vehicles.eletrico.infrastructure_capex_base?.value).toBe(
      36_000_000
    );

    // Reverting charging window back to default on clean fleet=1 restores 'default' preset
    state.handleResetAll();
    state = useTestSimState();
    state.handleGeneralChange('depot_charging_window_hours', 4);
    state = useTestSimState();
    expect(state.activePresetId).toBe('custom');
    state.handleGeneralChange('depot_charging_window_hours', 6);
    state = useTestSimState();
    expect(state.activePresetId).toBe('default');

    // Zeroing BEV infra on clean fleet=1 also restores 'default' preset
    state.handleApplyElectricDepotReference(615_000, 0);
    state = useTestSimState();
    expect(state.activePresetId).toBe('custom');
    state.handleApplyElectricDepotReference(0, 0);
    state = useTestSimState();
    expect(state.activePresetId).toBe('default');

    // handleResetAll in bus mode restores bus defaults
    state.handleResetAll();
    state = useTestSimState();
    expect(state.params.general.annual_distance_km.value).toBe(78000);
    expect(state.params.general.horizon_years.value).toBe(10);

    // Switch back to truck restores canonical v1.3.0 truck defaults
    state.handleSegmentChange('truck');
    state = useTestSimState();
    expect(state.segment).toBe('truck');
    expect(state.activePresetId).toBe('default');
    expect(state.alteredCount).toBe(0);
    expect(state.params.general.annual_distance_km.value).toBe(120000);
    expect(state.params.general.horizon_years.value).toBe(5);
    expect(state.params.vehicles.eletrico.payload_penalty_kg?.value).toBe(-1400);
  });

  it('resolveSegmentParameters falls back cleanly to truck when segments are absent and strips segments key', () => {
    const truckOnly = structuredClone(defaultParams);
    truckOnly.segments = null;
    const resolvedBus = resolveSegmentParameters(truckOnly, 'bus');
    expect(resolvedBus.segments).toBeUndefined();
    expect(resolvedBus.general.annual_distance_km.value).toBe(120000);

    const realBus = resolveSegmentParameters(defaultParams, 'bus');
    expect(realBus.segments).toBeUndefined();
    expect(realBus.general.annual_distance_km.value).toBe(78000);

    // handleSegmentChange('bus') is a safe no-op when defaults lack segments.bus
    resetAllHooks();
    resetHookCursor();
    let truckOnlyState = useSimulationState(truckOnly);
    truckOnlyState.handleSegmentChange('bus');
    resetHookCursor();
    truckOnlyState = useSimulationState(truckOnly);
    expect(truckOnlyState.segment).toBe('truck');
  });
});
