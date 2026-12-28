import type {
  AlternativeId,
  SimulationParameters,
  VehicleParameters,
} from '../types/parameters';
import type {
  MetricComparison,
  PayloadCapacityImpact,
  PayloadCapacityOptions,
  SimulationResults,
} from '../types/scenario';
import {
  calculateOperationalCost,
  resolveVehicleConsumption,
  resolveVehicleEnergyDensity,
} from './cost';
import { calculateEmissions, resolveDieselCarbonIntensity } from './emissions';
import { calculateTco } from './tco';

export const ALTERNATIVE_IDS: AlternativeId[] = [
  'diesel',
  'gnv',
  'biometano',
  'eletrico',
];

/**
 * Validates that a numeric parameter lies within defined bounds [min, max].
 * If strict is true, throws an error if outside [min, max].
 * Otherwise, ensures the number is finite.
 */
export function validateBounds(
  name: string,
  value: number,
  min?: number,
  max?: number,
  strict = false
): void {
  if (Number.isNaN(value) || !Number.isFinite(value)) {
    throw new Error(`Parameter '${name}' must be a finite number (received: ${value})`);
  }
  if (strict) {
    if (min !== undefined && value < min) {
      throw new Error(
        `Parameter '${name}' (${value}) is below minimum allowed bound (${min})`
      );
    }
    if (max !== undefined && value > max) {
      throw new Error(
        `Parameter '${name}' (${value}) is above maximum allowed bound (${max})`
      );
    }
  }
}

/**
 * Rejects ratios outside their physical range regardless of strict mode
 * (e.g. 15 typed for a 15% blend would otherwise yield negative emissions).
 */
export function validateRatio(name: string, value: number, allowZero = true): void {
  if (value < 0 || value > 1 || (!allowZero && value === 0)) {
    throw new Error(
      `Parameter '${name}' must be a fraction in ${allowZero ? '[0, 1]' : '(0, 1]'} (received: ${value})`
    );
  }
}

function validatePositive(name: string, value: number): void {
  if (value <= 0) {
    throw new Error(`Parameter '${name}' must be positive (received: ${value})`);
  }
}

function validateNonNegative(name: string, value: number): void {
  if (value < 0) {
    throw new Error(`Parameter '${name}' must be non-negative (received: ${value})`);
  }
}

/**
 * Returns mild warning messages when parameters deviate from recommended historical reference bounds [min, max].
 * Does not disrupt the simulation calculation or chart rendering.
 */
export function getParameterWarnings(params: SimulationParameters): string[] {
  const warnings: string[] = [];

  const check = (
    label: string,
    value: number,
    min?: number,
    max?: number,
    unit?: string
  ) => {
    if (min !== undefined && value < min) {
      warnings.push(
        `${label} (${value}${unit ? ` ${unit}` : ''}) está abaixo da faixa de referência histórica (mín: ${min}${unit ? ` ${unit}` : ''}).`
      );
    } else if (max !== undefined && value > max) {
      warnings.push(
        `${label} (${value}${unit ? ` ${unit}` : ''}) está acima da faixa de referência histórica (máx: ${max}${unit ? ` ${unit}` : ''}).`
      );
    }
  };

  const g = params.general;
  check(
    'Distância anual',
    g.annual_distance_km.value,
    g.annual_distance_km.min,
    g.annual_distance_km.max,
    g.annual_distance_km.unit
  );
  check(
    'Horizonte temporal',
    g.horizon_years.value,
    g.horizon_years.min,
    g.horizon_years.max,
    g.horizon_years.unit
  );
  check(
    'Taxa de desconto',
    g.discount_rate.value,
    g.discount_rate.min,
    g.discount_rate.max,
    g.discount_rate.unit
  );
  check(
    'Mandato de biodiesel',
    g.biodiesel_blend.value,
    g.biodiesel_blend.min,
    g.biodiesel_blend.max,
    g.biodiesel_blend.unit
  );
  check(
    'Preço do ARLA 32',
    g.arla_price.value,
    g.arla_price.min,
    g.arla_price.max,
    g.arla_price.unit
  );
  if (g.depot_charging_window_hours) {
    check(
      'Janela de recarga na garagem',
      g.depot_charging_window_hours.value,
      g.depot_charging_window_hours.min,
      g.depot_charging_window_hours.max,
      g.depot_charging_window_hours.unit
    );
  }

  const vehicleLabels: Record<AlternativeId, string> = {
    diesel: 'Diesel B',
    gnv: 'GNV',
    biometano: 'Biometano',
    eletrico: 'Elétrico',
  };

  for (const alt of ALTERNATIVE_IDS) {
    const v = params.vehicles[alt];
    if (!v) continue;
    const vName = vehicleLabels[alt] || alt;
    check(
      `Preço do combustível (${vName})`,
      v.energy_price.value,
      v.energy_price.min,
      v.energy_price.max,
      v.energy_price.unit
    );
    if (v.consumption) {
      check(
        `Consumo (${vName})`,
        v.consumption.value,
        v.consumption.min,
        v.consumption.max,
        v.consumption.unit
      );
    }
    check(
      `Preço de aquisição (${vName})`,
      v.vehicle_purchase_price.value,
      v.vehicle_purchase_price.min,
      v.vehicle_purchase_price.max,
      v.vehicle_purchase_price.unit
    );
    check(
      `Custo de manutenção (${vName})`,
      v.maintenance_cost_per_km.value,
      v.maintenance_cost_per_km.min,
      v.maintenance_cost_per_km.max,
      v.maintenance_cost_per_km.unit
    );
    check(
      `Valor residual (${vName})`,
      v.residual_value_ratio.value,
      v.residual_value_ratio.min,
      v.residual_value_ratio.max,
      v.residual_value_ratio.unit
    );
    if (v.infrastructure_capex_base) {
      check(
        `CAPEX fixo de infraestrutura na base (${vName})`,
        v.infrastructure_capex_base.value,
        v.infrastructure_capex_base.min,
        v.infrastructure_capex_base.max,
        v.infrastructure_capex_base.unit
      );
    }
    if (v.infrastructure_capex_per_vehicle) {
      check(
        `CAPEX de infraestrutura por veículo (${vName})`,
        v.infrastructure_capex_per_vehicle.value,
        v.infrastructure_capex_per_vehicle.min,
        v.infrastructure_capex_per_vehicle.max,
        v.infrastructure_capex_per_vehicle.unit
      );
    }
  }

  return warnings;
}

/**
 * Validates the numerical integrity of input simulation parameters.
 */
export function validateSimulationParameters(
  params: SimulationParameters,
  strict = false
): void {
  const g = params.general;
  validateBounds(
    'annual_distance_km',
    g.annual_distance_km.value,
    g.annual_distance_km.min,
    g.annual_distance_km.max,
    strict
  );
  validatePositive('annual_distance_km', g.annual_distance_km.value);
  validateBounds(
    'horizon_years',
    g.horizon_years.value,
    g.horizon_years.min,
    g.horizon_years.max,
    strict
  );
  validatePositive('horizon_years', g.horizon_years.value);
  if (strict && !Number.isInteger(g.horizon_years.value)) {
    throw new Error(
      `Parameter 'horizon_years' must be a positive integer (received: ${g.horizon_years.value})`
    );
  }
  validateBounds(
    'discount_rate',
    g.discount_rate.value,
    g.discount_rate.min,
    g.discount_rate.max,
    strict
  );
  validateNonNegative('discount_rate', g.discount_rate.value);
  validateBounds(
    'biodiesel_blend',
    g.biodiesel_blend.value,
    g.biodiesel_blend.min,
    g.biodiesel_blend.max,
    strict
  );
  validateRatio('biodiesel_blend', g.biodiesel_blend.value);
  validateBounds(
    'diesel_fossil_carbon_intensity',
    g.diesel_fossil_carbon_intensity.value,
    g.diesel_fossil_carbon_intensity.min,
    g.diesel_fossil_carbon_intensity.max,
    strict
  );
  validateNonNegative(
    'diesel_fossil_carbon_intensity',
    g.diesel_fossil_carbon_intensity.value
  );
  validateBounds(
    'biodiesel_carbon_intensity',
    g.biodiesel_carbon_intensity.value,
    g.biodiesel_carbon_intensity.min,
    g.biodiesel_carbon_intensity.max,
    strict
  );
  validateNonNegative('biodiesel_carbon_intensity', g.biodiesel_carbon_intensity.value);
  validateBounds(
    'arla_price',
    g.arla_price.value,
    g.arla_price.min,
    g.arla_price.max,
    strict
  );
  validateNonNegative('arla_price', g.arla_price.value);
  if (g.cbio_price) {
    validateBounds(
      'cbio_price',
      g.cbio_price.value,
      g.cbio_price.min,
      g.cbio_price.max,
      strict
    );
    validateNonNegative('cbio_price', g.cbio_price.value);
  }
  if (g.depot_charging_window_hours) {
    validateBounds(
      'depot_charging_window_hours',
      g.depot_charging_window_hours.value,
      g.depot_charging_window_hours.min,
      g.depot_charging_window_hours.max,
      strict
    );
    validatePositive('depot_charging_window_hours', g.depot_charging_window_hours.value);
  }

  for (const alt of ALTERNATIVE_IDS) {
    const v = params.vehicles[alt];
    if (!v) {
      throw new Error(
        `Powertrain alternative '${alt}' not found in simulation parameters`
      );
    }
    validateBounds(
      `${alt}.energy_price`,
      v.energy_price.value,
      v.energy_price.min,
      v.energy_price.max,
      strict
    );
    validateNonNegative(`${alt}.energy_price`, v.energy_price.value);
    if (alt !== 'biometano') {
      if (!v.consumption) {
        throw new Error(`Parameter '${alt}.consumption' is required`);
      }
      validateBounds(
        `${alt}.consumption`,
        v.consumption.value,
        v.consumption.min,
        v.consumption.max,
        strict
      );
      validatePositive(`${alt}.consumption`, v.consumption.value);
    }
    if (alt !== 'diesel') {
      if (!v.energy_density) {
        throw new Error(`Parameter '${alt}.energy_density' is required`);
      }
      validateBounds(
        `${alt}.energy_density`,
        v.energy_density.value,
        v.energy_density.min,
        v.energy_density.max,
        strict
      );
      validatePositive(`${alt}.energy_density`, v.energy_density.value);
      if (!v.carbon_intensity) {
        throw new Error(`Parameter '${alt}.carbon_intensity' is required`);
      }
      validateBounds(
        `${alt}.carbon_intensity`,
        v.carbon_intensity.value,
        v.carbon_intensity.min,
        v.carbon_intensity.max,
        strict
      );
      validateNonNegative(`${alt}.carbon_intensity`, v.carbon_intensity.value);
    }
    validateBounds(
      `${alt}.vehicle_purchase_price`,
      v.vehicle_purchase_price.value,
      v.vehicle_purchase_price.min,
      v.vehicle_purchase_price.max,
      strict
    );
    validateNonNegative(`${alt}.vehicle_purchase_price`, v.vehicle_purchase_price.value);
    validateBounds(
      `${alt}.maintenance_cost_per_km`,
      v.maintenance_cost_per_km.value,
      v.maintenance_cost_per_km.min,
      v.maintenance_cost_per_km.max,
      strict
    );
    validateNonNegative(
      `${alt}.maintenance_cost_per_km`,
      v.maintenance_cost_per_km.value
    );
    validateBounds(
      `${alt}.residual_value_ratio`,
      v.residual_value_ratio.value,
      v.residual_value_ratio.min,
      v.residual_value_ratio.max,
      strict
    );
    validateRatio(`${alt}.residual_value_ratio`, v.residual_value_ratio.value);

    if (v.charging_efficiency) {
      validateBounds(
        `${alt}.charging_efficiency`,
        v.charging_efficiency.value,
        v.charging_efficiency.min,
        v.charging_efficiency.max,
        strict
      );
      validateRatio(`${alt}.charging_efficiency`, v.charging_efficiency.value, false);
    }
    if (v.arla_consumption_ratio) {
      validateBounds(
        `${alt}.arla_consumption_ratio`,
        v.arla_consumption_ratio.value,
        v.arla_consumption_ratio.min,
        v.arla_consumption_ratio.max,
        strict
      );
      validateRatio(`${alt}.arla_consumption_ratio`, v.arla_consumption_ratio.value);
    }
    if (v.payload_penalty_kg) {
      validateBounds(
        `${alt}.payload_penalty_kg`,
        v.payload_penalty_kg.value,
        v.payload_penalty_kg.min,
        v.payload_penalty_kg.max,
        strict
      );
    }
    if (v.infrastructure_capex_base) {
      validateBounds(
        `${alt}.infrastructure_capex_base`,
        v.infrastructure_capex_base.value,
        v.infrastructure_capex_base.min,
        v.infrastructure_capex_base.max,
        strict
      );
      validateNonNegative(
        `${alt}.infrastructure_capex_base`,
        v.infrastructure_capex_base.value
      );
    }
    if (v.infrastructure_capex_per_vehicle) {
      validateBounds(
        `${alt}.infrastructure_capex_per_vehicle`,
        v.infrastructure_capex_per_vehicle.value,
        v.infrastructure_capex_per_vehicle.min,
        v.infrastructure_capex_per_vehicle.max,
        strict
      );
      validateNonNegative(
        `${alt}.infrastructure_capex_per_vehicle`,
        v.infrastructure_capex_per_vehicle.value
      );
    }
  }
}

/**
 * Calculates absolute and percentage variation relative to baseline value (Diesel B).
 */
export function calculateDelta(val: number, base: number): MetricComparison {
  const diff = val - base;
  const pct = Math.abs(base) < 1e-12 ? 0 : (diff / base) * 100;
  return { diff, pct };
}

export type ResidualScenarioId = 'low' | 'base' | 'high';

export const RESIDUAL_SCENARIO_DELTA: Record<ResidualScenarioId, number> = {
  low: -0.15,
  base: 0,
  high: 0.15,
};

/**
 * Returns a cloned parameter set with each vehicle's residual value ratio shifted
 * for Low / Base / High residual value sensitivity (Methodology §4.4), clamped to [min, max].
 */
export function applyResidualScenario(
  params: SimulationParameters,
  scenario: ResidualScenarioId
): SimulationParameters {
  const delta = RESIDUAL_SCENARIO_DELTA[scenario];
  const cloned = JSON.parse(JSON.stringify(params)) as SimulationParameters;
  if (Math.abs(delta) < 1e-9) return cloned;

  for (const alt of ALTERNATIVE_IDS) {
    const resItem = cloned.vehicles[alt]?.residual_value_ratio;
    if (!resItem) continue;
    // Widen the band to include the base value so scenarios never invert (Low ≤ Base ≤ High)
    // when a user-entered base already sits outside the recommended [min, max].
    const min = Math.min(resItem.min ?? 0, resItem.value);
    const max = Math.max(resItem.max ?? 0.9, resItem.value);
    const shifted = Math.min(max, Math.max(min, resItem.value + delta));
    resItem.value = Number(shifted.toFixed(4));
  }
  return cloned;
}

/** Nominal Diesel baseline payload for a 6×2 3-axle semitrailer under CONTRAN 882/2021 (V10). */
export const DEFAULT_DIESEL_PAYLOAD_KG = 30_000;
export const MIN_DIESEL_PAYLOAD_KG = 5_000;
export const MAX_DIESEL_PAYLOAD_KG = 60_000;

export const DEFAULT_PAYLOAD_CAPACITY_OPTIONS: PayloadCapacityOptions = {
  enabled: false,
  dieselPayloadKg: DEFAULT_DIESEL_PAYLOAD_KG,
};

/**
 * Simulates Low / Base / High residual value scenarios (Methodology §4.4).
 */
export function simulateResidualSensitivity(
  params: SimulationParameters,
  fleetSize = 1,
  payloadOptions?: PayloadCapacityOptions
): Record<ResidualScenarioId, SimulationResults> {
  return {
    low: simulate(applyResidualScenario(params, 'low'), fleetSize, payloadOptions),
    base: simulate(applyResidualScenario(params, 'base'), fleetSize, payloadOptions),
    high: simulate(applyResidualScenario(params, 'high'), fleetSize, payloadOptions),
  };
}

/**
 * Simulates all energy powertrain scenarios for a given set of parameters.
 * Optional `fleetSize` (N ≥ 1) dilutes `infrastructure_capex_base` across the fleet (`Infra_base / N`).
 * Optional `payloadOptions` monetizes net payload loss via NREL V13 §2.3.3 ("Buy" method).
 */
export function simulate(
  params: SimulationParameters,
  fleetSize = 1,
  payloadOptions?: PayloadCapacityOptions
): SimulationResults {
  validateSimulationParameters(params);
  const safeFleetSize = Number.isFinite(fleetSize) && fleetSize >= 1 ? fleetSize : 1;
  const payloadEnabled = Boolean(payloadOptions?.enabled);
  const dieselPayloadKg = payloadOptions?.dieselPayloadKg ?? DEFAULT_DIESEL_PAYLOAD_KG;
  if (payloadEnabled && (!Number.isFinite(dieselPayloadKg) || dieselPayloadKg <= 0)) {
    throw new Error(
      `Payload capacity 'dieselPayloadKg' must be positive (received: ${dieselPayloadKg})`
    );
  }

  const g = params.general;
  const annualDistanceKm = g.annual_distance_km.value;
  const horizonYears = Math.max(1, Math.round(g.horizon_years.value));
  const discountRate = g.discount_rate.value;
  const biodieselBlend = g.biodiesel_blend.value;
  const dieselFossilCarbonIntensity = g.diesel_fossil_carbon_intensity.value;
  const biodieselCarbonIntensity = g.biodiesel_carbon_intensity.value;
  const arlaPrice = g.arla_price.value;

  const rawResults: Partial<SimulationResults> = {};

  for (const alt of ALTERNATIVE_IDS) {
    const v: VehicleParameters = params.vehicles[alt];
    const isDiesel = alt === 'diesel';
    const consumptionValue = resolveVehicleConsumption(params, alt);
    const energyDensityValue = resolveVehicleEnergyDensity(params, alt);
    const carbonIntensityValue = isDiesel
      ? resolveDieselCarbonIntensity(params)
      : (v.carbon_intensity?.value ?? 0);

    // 1. Operational Cost
    const cost = calculateOperationalCost({
      energyPrice: v.energy_price.value,
      consumption: consumptionValue,
      maintenanceCostPerKm: v.maintenance_cost_per_km.value,
      annualDistanceKm,
      chargingEfficiency: v.charging_efficiency?.value,
      arlaPrice,
      arlaConsumptionRatio: v.arla_consumption_ratio?.value,
      isDiesel,
    });

    // 2. TCO and Present Value breakdown (plus optional NREL V13 §2.3.3 payload capacity cost)
    const infrastructureCapexUnit = Math.max(
      0,
      v.infrastructure_capex_per_vehicle?.value ?? 0
    );
    const infrastructureCapexFixedPerVehicle =
      Math.max(0, v.infrastructure_capex_base?.value ?? 0) / safeFleetSize;
    const tcoResult = calculateTco({
      vehiclePurchasePrice: v.vehicle_purchase_price.value,
      infrastructureCapexUnit,
      infrastructureCapexFixedPerVehicle,
      residualValueRatio: v.residual_value_ratio.value,
      annualDistanceKm,
      horizonYears,
      discountRate,
      energyCostPerKm: cost.energyCostPerKm,
      arlaCostPerKm: cost.arlaCostPerKm,
      maintenanceCostPerKm: cost.maintenanceCostPerKm,
    });

    const payloadPenaltyKg = v.payload_penalty_kg?.value ?? 0;
    const effectivePayloadKg = dieselPayloadKg + payloadPenaltyKg;
    if (
      payloadEnabled &&
      (!Number.isFinite(effectivePayloadKg) || effectivePayloadKg <= 0)
    ) {
      throw new Error(
        `Effective payload for '${alt}' must be positive (dieselPayloadKg=${dieselPayloadKg}, payloadPenaltyKg=${payloadPenaltyKg})`
      );
    }
    const payloadMultiplier =
      payloadEnabled && payloadPenaltyKg < 0 ? dieselPayloadKg / effectivePayloadKg : 1;
    const capacityCostPv = tcoResult.tco * (payloadMultiplier - 1);
    const totalTco = tcoResult.tco + capacityCostPv;
    const totalLevelizedCostPerKm = totalTco / tcoResult.levelizedKm;
    const payloadCapacity: PayloadCapacityImpact = {
      enabled: payloadEnabled,
      dieselPayloadKg,
      effectivePayloadKg,
      multiplier: payloadMultiplier,
      extraCostPct: (payloadMultiplier - 1) * 100,
      capacityCostPv,
    };

    // 3. Emissions and Energy
    const emissionsResult = calculateEmissions({
      energyDensity: energyDensityValue,
      effectiveConsumption: cost.effectiveConsumption,
      carbonIntensity: carbonIntensityValue,
      annualDistanceKm,
      isDiesel,
      biodieselBlend,
      dieselFossilCarbonIntensity,
      biodieselCarbonIntensity,
    });

    rawResults[alt] = {
      alternativeId: alt,
      label: v.label,
      energyCostPerKm: cost.energyCostPerKm,
      arlaCostPerKm: cost.arlaCostPerKm,
      maintenanceCostPerKm: cost.maintenanceCostPerKm,
      operationalCostPerKm: cost.operationalCostPerKm,
      annualOperationalCost: cost.annualOperationalCost,
      tcoBreakdown: {
        ...tcoResult.tcoBreakdown,
        pvPayloadCapacity: capacityCostPv,
      },
      tco: totalTco,
      levelizedKm: tcoResult.levelizedKm,
      levelizedCostPerKm: totalLevelizedCostPerKm,
      effectiveCarbonIntensity: emissionsResult.effectiveCarbonIntensity,
      energyMjPerKm: emissionsResult.energyMjPerKm,
      emissionsGPerKm: emissionsResult.emissionsGPerKm,
      annualEmissionsTon: emissionsResult.annualEmissionsTon,
      payloadPenaltyKg,
      payloadCapacity,
    };
  }

  // 4. Calculate comparative deltas against Diesel B baseline & payload impact
  const results = rawResults as SimulationResults;
  const dieselBase = results.diesel;

  for (const alt of ALTERNATIVE_IDS) {
    const r = results[alt];
    const v = params.vehicles[alt];
    r.payloadPenaltyKg = v.payload_penalty_kg?.value ?? 0;

    r.deltas = {
      operationalCostPerKm: calculateDelta(
        r.operationalCostPerKm,
        dieselBase.operationalCostPerKm
      ),
      tco: calculateDelta(r.tco, dieselBase.tco),
      annualEmissionsTon: calculateDelta(
        r.annualEmissionsTon,
        dieselBase.annualEmissionsTon
      ),
    };
  }

  return results;
}
