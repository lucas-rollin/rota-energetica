import { useEffect, useMemo, useState } from 'react';
import {
  applyResidualScenario,
  getParameterWarnings,
  resolveBiomethaneConsumption,
  simulate,
  simulateResidualSensitivity,
  type ResidualScenarioId,
} from '../../lib/calc';
import {
  setSharedFleetSize,
  setSharedPriceWindow,
  setSharedSimulationParams,
} from '../../lib/calc/paramsStore';
import type {
  ActivePriceWindow,
  HistoricalFuelPricesResolution,
} from '../../lib/data/pricesHistory';
import type {
  AlternativeId,
  GeneralParameters,
  SimulationParameters,
  VehicleParameters,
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
  const [params, setParams] = useState<SimulationParameters>(() =>
    JSON.parse(JSON.stringify(defaults))
  );
  const [activePresetId, setActivePresetId] = useState<string>('default');
  const [activePriceWindow, setActivePriceWindow] = useState<ActivePriceWindow | null>(
    null
  );
  const [fleetSize, setFleetSize] = useState<number>(1);
  const [residualScenario, setResidualScenario] = useState<ResidualScenarioId>('base');

  useEffect(() => {
    if (Number.isFinite(fleetSize) && fleetSize >= 1) {
      setSharedFleetSize(fleetSize);
    }
  }, [fleetSize]);

  useEffect(() => {
    setSharedPriceWindow(activePriceWindow);
  }, [activePriceWindow]);

  const alteredCount = useMemo(
    () => countAlteredParams(params, defaults),
    [params, defaults]
  );

  const effectiveParams = useMemo(
    () => applyResidualScenario(params, residualScenario),
    [params, residualScenario]
  );

  const { results, residualBand, simulationWarnings, simulationError } = useMemo(() => {
    try {
      const warnings = getParameterWarnings(effectiveParams);
      const res = simulate(effectiveParams, fleetSize);
      const sensitivity = simulateResidualSensitivity(params, fleetSize);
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
  }, [params, effectiveParams, fleetSize]);

  useEffect(() => {
    if (results !== null && !simulationError) {
      setSharedSimulationParams(params);
    }
  }, [params, results, simulationError]);

  const hasInfrastructureCapex = ALTS.some(
    (alt) => (effectiveParams.vehicles[alt].infrastructure_capex_base?.value ?? 0) > 0
  );

  const handleFleetSizeChange = (nextFleetSize: number) => {
    const clamped = Math.min(300, Math.max(1, Math.round(nextFleetSize)));
    if (clamped === fleetSize) return;
    setFleetSize(clamped);
    // Changing fleet size alters diluted unit infrastructure CAPEX and diverges from fleet-pinned presets (e.g. TG6 20 un).
    if (activePresetId === 'gnv-garage-tg6' || hasInfrastructureCapex) {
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
    } else if (presetId === 'default') {
      setFleetSize(1);
    }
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
      ? defaults.vehicles.eletrico.energy_price.value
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
                  ...defaults.vehicles.diesel.energy_price,
                  value: resolution.diesel,
                },
              }
            : params.vehicles.diesel,
        gnv:
          resolution.gnv !== null
            ? {
                ...params.vehicles.gnv,
                energy_price: {
                  ...defaults.vehicles.gnv.energy_price,
                  value: resolution.gnv,
                },
              }
            : params.vehicles.gnv,
        eletrico:
          resolvedEletrico !== null
            ? {
                ...params.vehicles.eletrico,
                energy_price: {
                  ...defaults.vehicles.eletrico.energy_price,
                  value: resolvedEletrico,
                },
              }
            : params.vehicles.eletrico,
      },
    };
    const matchesDefaults =
      isDefaultWindow && countAlteredParams(nextParams, defaults) === 0;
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
    const defaultItem = defaults.general[key];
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
    const defaultField = defaults.vehicles[alt]?.[key];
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

  const handleResetAll = () => {
    setParams(JSON.parse(JSON.stringify(defaults)));
    setActivePresetId('default');
    setActivePriceWindow(null);
    setFleetSize(1);
    setResidualScenario('base');
  };

  const vehiclePurchasePrices: Record<AlternativeId, number> = {
    diesel: effectiveParams.vehicles.diesel.vehicle_purchase_price.value,
    gnv: effectiveParams.vehicles.gnv.vehicle_purchase_price.value,
    biometano: effectiveParams.vehicles.biometano.vehicle_purchase_price.value,
    eletrico: effectiveParams.vehicles.eletrico.vehicle_purchase_price.value,
  };

  const energyPrices: Record<AlternativeId, { value: number; unit: string }> = {
    diesel: {
      value: effectiveParams.vehicles.diesel.energy_price.value,
      unit: effectiveParams.vehicles.diesel.energy_price.unit,
    },
    biometano: {
      value: effectiveParams.vehicles.biometano.energy_price.value,
      unit: effectiveParams.vehicles.biometano.energy_price.unit,
    },
    eletrico: {
      value: effectiveParams.vehicles.eletrico.energy_price.value,
      unit: effectiveParams.vehicles.eletrico.energy_price.unit,
    },
    gnv: {
      value: effectiveParams.vehicles.gnv.energy_price.value,
      unit: effectiveParams.vehicles.gnv.energy_price.unit,
    },
  };

  let biomethaneConsumptionVal = 0;
  try {
    biomethaneConsumptionVal = resolveBiomethaneConsumption(effectiveParams);
  } catch {
    biomethaneConsumptionVal = 0;
  }

  const eletricoBaseConsumption =
    effectiveParams.vehicles.eletrico.consumption?.value ?? 0;
  const eletricoChargeEff =
    effectiveParams.vehicles.eletrico.charging_efficiency?.value ?? 1;

  const consumptions: Record<
    AlternativeId,
    { value: number; unit: string; effectiveGridValue?: number }
  > = {
    diesel: {
      value: effectiveParams.vehicles.diesel.consumption?.value ?? 0,
      unit: effectiveParams.vehicles.diesel.consumption?.unit ?? 'km/L',
    },
    biometano: {
      value: biomethaneConsumptionVal,
      unit: 'km/m³',
    },
    eletrico: {
      value: eletricoBaseConsumption,
      unit: effectiveParams.vehicles.eletrico.consumption?.unit ?? 'km/kWh',
      effectiveGridValue: eletricoBaseConsumption * eletricoChargeEff,
    },
    gnv: {
      value: effectiveParams.vehicles.gnv.consumption?.value ?? 0,
      unit: effectiveParams.vehicles.gnv.consumption?.unit ?? 'km/m³',
    },
  };

  return {
    params,
    effectiveParams,
    activePresetId,
    activePriceWindow,
    fleetSize,
    setFleetSize,
    handleFleetSizeChange,
    residualScenario,
    setResidualScenario,
    alteredCount,
    results,
    residualBand,
    simulationWarnings,
    simulationError,
    vehiclePurchasePrices,
    energyPrices,
    consumptions,
    hasInfrastructureCapex,
    handleApplyPreset,
    handleApplyCustomScenario,
    handleApplyHistoricalPrices,
    handleGeneralChange,
    handleGeneralReset,
    handleVehicleChange,
    handleVehicleReset,
    handleResetAll,
  };
}
