import type { AlternativeId, SimulationParameters } from '../types/parameters';
import { resolveDieselEnergyDensity } from './emissions';

export interface CostResult {
  /** Effective fuel/grid consumption efficiency (km/unit) */
  effectiveConsumption: number;
  /** Energy or fuel cost per kilometer (BRL/km = P / C_effective) */
  energyCostPerKm: number;
  /** DEF/ARLA 32 cost per kilometer (BRL/km, zero for non-diesel) */
  arlaCostPerKm: number;
  /** Maintenance and tire wear cost per kilometer (BRL/km) */
  maintenanceCostPerKm: number;
  /** Total undiscounted operational cost per kilometer (BRL/km) */
  operationalCostPerKm: number;
  /** Annual operational expenditure (BRL/year = operationalCostPerKm × D) */
  annualOperationalCost: number;
}

export interface CalculateCostParams {
  /** Energy price per unit of consumption (BRL/L, BRL/m³, or BRL/kWh) */
  energyPrice: number;
  /** Fuel economy or vehicle efficiency (km/L, km/m³, or km/kWh) */
  consumption: number;
  /** Maintenance and tire cost per kilometer (BRL/km) */
  maintenanceCostPerKm: number;
  /** Average annual driving distance (km/year) */
  annualDistanceKm: number;
  /** Battery charging efficiency factor (decimal fraction, electric only) */
  chargingEfficiency?: number;
  /** DEF/ARLA 32 price per liter (BRL/L, diesel only) */
  arlaPrice?: number;
  /** DEF/ARLA 32 consumption ratio per liter of diesel (L/L, diesel only) */
  arlaConsumptionRatio?: number;
  /** Powertrain identifier flag for diesel-specific calculation */
  isDiesel?: boolean;
}

/**
 * Calculates unitary and annual costs per kilometer according to methodology §4.2.
 */
export function calculateOperationalCost(params: CalculateCostParams): CostResult {
  const {
    energyPrice,
    consumption,
    maintenanceCostPerKm,
    annualDistanceKm,
    chargingEfficiency,
    arlaPrice,
    arlaConsumptionRatio,
    isDiesel = false,
  } = params;

  if (consumption <= 0) {
    throw new Error(`Consumption efficiency must be positive (received: ${consumption})`);
  }

  // Electric powertrain grid consumption adjustment: C_grid = C_battery × η
  let effectiveConsumption = consumption;
  if (chargingEfficiency !== undefined && chargingEfficiency !== null) {
    if (chargingEfficiency <= 0) {
      throw new Error(
        `Charging efficiency must be positive (received: ${chargingEfficiency})`
      );
    }
    effectiveConsumption = consumption * chargingEfficiency;
  }

  const energyCostPerKm = energyPrice / effectiveConsumption;

  // DEF/ARLA 32 cost: cost_arla/km = a × P_arla / C_diesel (diesel only)
  let arlaCostPerKm = 0;
  if (isDiesel && arlaPrice !== undefined && arlaConsumptionRatio !== undefined) {
    arlaCostPerKm = (arlaConsumptionRatio * arlaPrice) / consumption;
  }

  const operationalCostPerKm = energyCostPerKm + arlaCostPerKm + maintenanceCostPerKm;
  const annualOperationalCost = operationalCostPerKm * annualDistanceKm;

  return {
    effectiveConsumption,
    energyCostPerKm,
    arlaCostPerKm,
    maintenanceCostPerKm,
    operationalCostPerKm,
    annualOperationalCost,
  };
}

/**
 * Derives volumetric biomethane consumption (km/m³) from GNV consumption and the
 * BEN/EPE LHV ratio (`PCI_biometano / PCI_gnv`), keeping MJ/km equal across both Otto gases.
 */
export function resolveBiomethaneConsumption(params: SimulationParameters): number {
  const gnv = params.vehicles.gnv;
  const bio = params.vehicles.biometano;
  const gnvConsumption = gnv.consumption?.value ?? 0;
  const gnvLhv = gnv.energy_density?.value ?? 0;
  const bioLhv = bio.energy_density?.value ?? 0;
  if (gnvConsumption <= 0 || gnvLhv <= 0 || bioLhv <= 0) {
    throw new Error(
      'GNV consumption and gas energy densities must be positive to derive biomethane consumption'
    );
  }
  return gnvConsumption * (bioLhv / gnvLhv);
}

/**
 * Resolves vehicle fuel/energy consumption (input for diesel/gnv/eletrico, derived for biometano).
 */
export function resolveVehicleConsumption(
  params: SimulationParameters,
  alt: AlternativeId
): number {
  if (alt === 'biometano') {
    return resolveBiomethaneConsumption(params);
  }
  const value = params.vehicles[alt]?.consumption?.value;
  if (value === undefined) {
    throw new Error(`Missing required consumption input for '${alt}'`);
  }
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`Consumption for '${alt}' must be positive (received: ${value})`);
  }
  return value;
}

/**
 * Resolves vehicle energy density (derived from biodiesel blend for diesel, input otherwise).
 */
export function resolveVehicleEnergyDensity(
  params: SimulationParameters,
  alt: AlternativeId
): number {
  if (alt === 'diesel') {
    return resolveDieselEnergyDensity(params);
  }
  const value = params.vehicles[alt]?.energy_density?.value;
  if (value === undefined) {
    throw new Error(`Missing required energy_density input for '${alt}'`);
  }
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`Energy density for '${alt}' must be positive (received: ${value})`);
  }
  return value;
}
