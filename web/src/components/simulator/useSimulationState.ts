import { useEffect, useMemo, useState } from 'react';
import {
  applyResidualScenario,
  DEFAULT_DIESEL_PAYLOAD_KG,
  DEFAULT_PAYLOAD_CAPACITY_OPTIONS,
  getParameterWarnings,
  MAX_DIESEL_PAYLOAD_KG,
  MIN_DIESEL_PAYLOAD_KG,
  simulate,
  simulateResidualSensitivity,
  type ResidualScenarioId,
} from '../../lib/calc';
import type { PayloadCapacityOptions } from '../../lib/types/scenario';
import { setSharedSimulationSnapshot } from '../../lib/calc/paramsStore';
import { resolveSegmentParameters } from '../../lib/data/parameters';
import { SEGMENT_META } from '../../lib/theme/segments';
import { FLEET_PINNED_PRESET_IDS } from './ScenarioPresets';
import type {
  ActivePriceWindow,
  HistoricalFuelPricesResolution,
} from '../../lib/data/pricesHistory';
import type {
  AlternativeId,
  GeneralParameters,
  SimulationParameters,
  VehicleParameters,
  VehicleSegmentId,
} from '../../lib/types/parameters';

const ALTS: AlternativeId[] = ['diesel', 'gnv', 'biometano', 'eletrico'];

function countAlteredParams(
  params: SimulationParameters,
  defaults: SimulationParameters
): number {
  let count = 0;
  for (const k of Object.keys(params.general) as (keyof GeneralParameters)[]) {
    const currentVal = params.general[k]?.value;
    const defaultVal = defaults.general[k]?.value;
    if (
      currentVal !== undefined &&
      defaultVal !== undefined &&
      Math.abs(currentVal - defaultVal) > 1e-6
    ) {
      count++;
    }
  }
  for (const alt of ALTS) {
    const v = params.vehicles[alt];
    const dv = defaults.vehicles[alt];
    if (!v || !dv) continue;
    for (const vk of Object.keys(v) as (keyof VehicleParameters)[]) {
      if (vk === 'label') continue;
      const currentItem = v[vk];
      const defaultItem = dv[vk];
      if (
        currentItem &&
        defaultItem &&
        typeof currentItem === 'object' &&
        'value' in currentItem &&
        'value' in defaultItem &&
        Math.abs(currentItem.value - defaultItem.value) > 1e-6
      ) {
        count++;
      }
    }
  }
  return count;
}

export function useSimulationState(defaults: SimulationParameters) {
  const [segment, setSegment] = useState<VehicleSegmentId>('truck');
  const segmentDefaults = useMemo(
    () => resolveSegmentParameters(defaults, segment),
    [defaults, segment]
  );
  const [params, setParams] = useState<SimulationParameters>(() =>
    JSON.parse(JSON.stringify(resolveSegmentParameters(defaults, 'truck')))
  );
  const [activePresetId, setActivePresetId] = useState<string>('default');
  const [activePriceWindow, setActivePriceWindow] = useState<ActivePriceWindow | null>(
    null
  );
  const [fleetSize, setFleetSize] = useState<number>(1);
  const [residualScenario, setResidualScenario] = useState<ResidualScenarioId>('base');
  const [payloadOptions, setPayloadOptions] = useState<PayloadCapacityOptions>(() => ({
    ...DEFAULT_PAYLOAD_CAPACITY_OPTIONS,
  }));

  const supportsPayloadPenalty = SEGMENT_META[segment].supportsPayloadPenalty;

  const effectivePayloadOptions = useMemo<PayloadCapacityOptions>(
    () =>
      supportsPayloadPenalty
        ? payloadOptions
        : { ...DEFAULT_PAYLOAD_CAPACITY_OPTIONS, enabled: false },
    [supportsPayloadPenalty, payloadOptions]
  );

  const alteredCount = useMemo(
    () =>
      countAlteredParams(params, segmentDefaults) +
      (effectivePayloadOptions.enabled ? 1 : 0) +
      (effectivePayloadOptions.enabled &&
      Math.abs(effectivePayloadOptions.dieselPayloadKg - DEFAULT_DIESEL_PAYLOAD_KG) > 1e-6
        ? 1
        : 0),
    [params, segmentDefaults, effectivePayloadOptions]
  );

  const effectiveParams = useMemo(
    () => applyResidualScenario(params, residualScenario),
    [params, residualScenario]
  );

  const { results, residualBand, simulationWarnings, simulationError } = useMemo(() => {
    try {
      const warnings = getParameterWarnings(effectiveParams);
      const res = simulate(effectiveParams, fleetSize, effectivePayloadOptions);
      const sensitivity = simulateResidualSensitivity(
        params,
        fleetSize,
        effectivePayloadOptions
      );
      const band = {
        diesel: {
          lowTco: sensitivity.low.diesel.tco,
          highTco: sensitivity.high.diesel.tco,
        },
        gnv: {
          lowTco: sensitivity.low.gnv.tco,
          highTco: sensitivity.high.gnv.tco,
        },
        biometano: {
          lowTco: sensitivity.low.biometano.tco,
          highTco: sensitivity.high.biometano.tco,
        },
        eletrico: {
          lowTco: sensitivity.low.eletrico.tco,
          highTco: sensitivity.high.eletrico.tco,
        },
      };
      return {
        results: res,
        residualBand: band,
        simulationWarnings: warnings,
        simulationError: null,
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Erro no cálculo da simulação';
      return {
        results: null,
        residualBand: undefined,
        simulationWarnings: [],
        simulationError: message,
      };
    }
  }, [params, effectiveParams, fleetSize, effectivePayloadOptions]);

  useEffect(() => {
    if (
      results !== null &&
      !simulationError &&
      Number.isFinite(fleetSize) &&
      fleetSize >= 1
    ) {
      setSharedSimulationSnapshot({
        segment,
        params,
        fleetSize,
        priceWindow: activePriceWindow,
      });
    }
  }, [segment, params, fleetSize, activePriceWindow, results, simulationError]);

  const hasInfrastructureCapex = ALTS.some(
    (alt) =>
      (effectiveParams.vehicles[alt].infrastructure_capex_base?.value ?? 0) > 0 ||
      (effectiveParams.vehicles[alt].infrastructure_capex_per_vehicle?.value ?? 0) > 0
  );

  const handleSegmentChange = (nextSegment: VehicleSegmentId) => {
    if (nextSegment === segment) return;
    if (nextSegment !== 'truck' && !defaults.segments?.[nextSegment]) return;
    const nextDefaults = resolveSegmentParameters(defaults, nextSegment);
    setSegment(nextSegment);
    setParams(structuredClone(nextDefaults));
    setActivePresetId('default');
    setActivePriceWindow(null);
    setFleetSize(1);
    setResidualScenario('base');
    setPayloadOptions({ ...DEFAULT_PAYLOAD_CAPACITY_OPTIONS });
  };

  const handleFleetSizeChange = (nextFleetSize: number) => {
    const clamped = Math.min(300, Math.max(1, Math.round(nextFleetSize)));
    if (clamped === fleetSize) return;
    setFleetSize(clamped);
    // Changing fleet size alters diluted fixed infrastructure CAPEX and diverges from fleet-pinned presets.
    if (FLEET_PINNED_PRESET_IDS.has(activePresetId) || hasInfrastructureCapex) {
      setActivePresetId('custom');
    }
  };

  const handleApplyPreset = (
    newParams: SimulationParameters,
    presetId: string,
    recommendedFleetSize?: number
  ) => {
    setParams(newParams);
    setActivePresetId(presetId);
    setActivePriceWindow(null);
    if (recommendedFleetSize !== undefined) {
      setFleetSize(Math.min(300, Math.max(1, Math.round(recommendedFleetSize))));
    } else if (presetId === 'default' || FLEET_PINNED_PRESET_IDS.has(activePresetId)) {
      setFleetSize(1);
    }
  };

  const handleApplyElectricDepotReference = (unitCapex: number, fixedCapex: number) => {
    setActivePresetId('custom');
    setParams((prev) => {
      const bev = prev.vehicles.eletrico;
      return {
        ...prev,
        vehicles: {
          ...prev.vehicles,
          eletrico: {
            ...bev,
            infrastructure_capex_per_vehicle: bev.infrastructure_capex_per_vehicle
              ? { ...bev.infrastructure_capex_per_vehicle, value: Math.max(0, unitCapex) }
              : bev.infrastructure_capex_per_vehicle,
            infrastructure_capex_base: bev.infrastructure_capex_base
              ? { ...bev.infrastructure_capex_base, value: Math.max(0, fixedCapex) }
              : bev.infrastructure_capex_base,
          },
        },
      };
    });
  };

  const handleApplyCustomScenario = (
    newParams: SimulationParameters,
    nextFleetSize: number
  ) => {
    setParams(newParams);
    setFleetSize(Math.min(300, Math.max(1, Math.round(nextFleetSize))));
    setActivePresetId('custom');
    setActivePriceWindow(null);
  };

  const handleApplyHistoricalPrices = (resolution: HistoricalFuelPricesResolution) => {
    const isDefaultWindow = Boolean(resolution.window.isDefault);
    const resolvedEletrico = isDefaultWindow
      ? segmentDefaults.vehicles.eletrico.energy_price.value
      : resolution.eletrico;
    const nextParams: SimulationParameters = {
      ...params,
      vehicles: {
        ...params.vehicles,
        diesel:
          resolution.diesel !== null
            ? {
                ...params.vehicles.diesel,
                energy_price: {
                  ...segmentDefaults.vehicles.diesel.energy_price,
                  value: resolution.diesel,
                },
              }
            : params.vehicles.diesel,
        gnv:
          resolution.gnv !== null
            ? {
                ...params.vehicles.gnv,
                energy_price: {
                  ...segmentDefaults.vehicles.gnv.energy_price,
                  value: resolution.gnv,
                },
              }
            : params.vehicles.gnv,
        eletrico:
          resolvedEletrico !== null
            ? {
                ...params.vehicles.eletrico,
                energy_price: {
                  ...segmentDefaults.vehicles.eletrico.energy_price,
                  value: resolvedEletrico,
                },
              }
            : params.vehicles.eletrico,
      },
    };
    const matchesDefaults =
      isDefaultWindow && countAlteredParams(nextParams, segmentDefaults) === 0;
    setActivePresetId(matchesDefaults ? 'default' : 'custom');
    setActivePriceWindow(isDefaultWindow ? null : resolution.window);
    setParams(nextParams);
  };

  const handleGeneralChange = <K extends keyof GeneralParameters>(
    key: K,
    value: number
  ) => {
    // A focus/blur without an actual edit must not drop the active preset or price window.
    if (params.general[key]?.value === value) return;
    setActivePresetId('custom');
    setParams((prev) => {
      const currentGeneral = prev.general[key];
      if (!currentGeneral) return prev;
      return {
        ...prev,
        general: {
          ...prev.general,
          [key]: { ...currentGeneral, value },
        },
      };
    });
  };

  const handleGeneralReset = <K extends keyof GeneralParameters>(key: K) => {
    const defaultItem = segmentDefaults.general[key];
    if (!defaultItem) return;
    handleGeneralChange(key, defaultItem.value);
  };

  const handleVehicleChange = <K extends keyof VehicleParameters>(
    alt: AlternativeId,
    key: K,
    value: number
  ) => {
    const field = params.vehicles[alt][key];
    if (
      typeof field === 'object' &&
      field !== null &&
      'value' in field &&
      field.value === value
    ) {
      return;
    }
    setActivePresetId('custom');
    if (key === 'energy_price' && alt !== 'biometano') {
      setActivePriceWindow(null);
    }
    setParams((prev) => {
      const currentVehicle = prev.vehicles[alt];
      const currentField = currentVehicle[key];
      if (typeof currentField !== 'object' || !('value' in currentField)) {
        return prev;
      }
      return {
        ...prev,
        vehicles: {
          ...prev.vehicles,
          [alt]: {
            ...currentVehicle,
            [key]: { ...currentField, value },
          },
        },
      };
    });
  };

  const handleVehicleReset = <K extends keyof VehicleParameters>(
    alt: AlternativeId,
    key: K
  ) => {
    const defaultField = segmentDefaults.vehicles[alt]?.[key];
    if (!defaultField || typeof defaultField !== 'object' || !('value' in defaultField)) {
      return;
    }
    setActivePresetId('custom');
    if (key === 'energy_price' && alt !== 'biometano') {
      setActivePriceWindow(null);
    }
    setParams((prev) => {
      const currentVehicle = prev.vehicles[alt];
      return {
        ...prev,
        vehicles: {
          ...prev.vehicles,
          [alt]: {
            ...currentVehicle,
            [key]: { ...defaultField },
          },
        },
      };
    });
  };

  const handlePayloadEnabledChange = (enabled: boolean) => {
    if (!supportsPayloadPenalty) return;
    setPayloadOptions((prev) => ({ ...prev, enabled }));
    if (enabled) {
      setActivePresetId('custom');
    }
  };

  const handleDieselPayloadKgChange = (kg: number) => {
    if (!supportsPayloadPenalty) return;
    const clamped = Math.min(
      MAX_DIESEL_PAYLOAD_KG,
      Math.max(MIN_DIESEL_PAYLOAD_KG, Math.round(kg))
    );
    setPayloadOptions((prev) => ({ ...prev, dieselPayloadKg: clamped }));
    setActivePresetId('custom');
  };

  const handleResetAll = () => {
    setParams(JSON.parse(JSON.stringify(segmentDefaults)));
    setActivePresetId('default');
    setActivePriceWindow(null);
    setFleetSize(1);
    setResidualScenario('base');
    setPayloadOptions({ ...DEFAULT_PAYLOAD_CAPACITY_OPTIONS });
  };

  const resolvedActivePresetId =
    activePresetId === 'custom' &&
    alteredCount === 0 &&
    fleetSize === 1 &&
    residualScenario === 'base' &&
    activePriceWindow === null
      ? 'default'
      : activePresetId;

  return {
    segment,
    segmentDefaults,
    handleSegmentChange,
    params,
    effectiveParams,
    activePresetId: resolvedActivePresetId,
    activePriceWindow,
    fleetSize,
    setFleetSize,
    handleFleetSizeChange,
    residualScenario,
    setResidualScenario,
    payloadOptions: effectivePayloadOptions,
    handlePayloadEnabledChange,
    handleDieselPayloadKgChange,
    alteredCount,
    results,
    residualBand,
    simulationWarnings,
    simulationError,
    hasInfrastructureCapex,
    handleApplyPreset,
    handleApplyElectricDepotReference,
    handleApplyCustomScenario,
    handleApplyHistoricalPrices,
    handleGeneralChange,
    handleGeneralReset,
    handleVehicleChange,
    handleVehicleReset,
    handleResetAll,
  };
}
