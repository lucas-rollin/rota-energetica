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

import {
  GARAGE_TG6_FLEET_SIZE,
  GARAGE_TG6_GNV_PRICE,
  GARAGE_TG6_INFRA_CAPEX,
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
});
