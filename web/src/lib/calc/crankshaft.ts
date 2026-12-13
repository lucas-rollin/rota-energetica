import type { SimulationParameters } from '../types/parameters';
import { resolveVehicleConsumption, resolveVehicleEnergyDensity } from './cost';

export const REFERENCE_DIESEL_THERMAL_EFFICIENCY = 0.42;
export const REFERENCE_ELECTRIC_DRIVETRAIN_EFFICIENCY = 0.9;

export type CrankshaftBrId = 'eletrico' | 'biometano' | 'diesel';

export interface CrankshaftComparisonMetrics {
  dieselPriceBrl: number;
  bioPriceBrl: number;
  elecPriceBrl: number;
  payloadPenaltyAbsKg: number;
  bioImpliedEfficiency: number;
  elecGridToShaftEff: number;
  dieselMwhEq: number;
  bioMwhEq: number;
  elecMwhEq: number;
  cheapestBrId: CrankshaftBrId;
  cheapestBrMwhEq: number;
}

/**
 * Convert volumetric/electric energy price (R$/unit) to levelized crankshaft cost (R$/MWh-eq).
 */
export function calculateMwhEqCost(
  priceBrlPerUnit: number,
  energyDensityMjPerUnit: number,
  efficiency: number
): number {
  if (
    !Number.isFinite(priceBrlPerUnit) ||
    !Number.isFinite(energyDensityMjPerUnit) ||
    energyDensityMjPerUnit <= 0 ||
    !Number.isFinite(efficiency) ||
    efficiency <= 0
  ) {
    throw new Error(
      'Price, energy density, and efficiency must be finite positive numbers for MWh-eq calculation.'
    );
  }
  const kwhPerUnit = energyDensityMjPerUnit / 3.6;
  return (priceBrlPerUnit / kwhPerUnit / efficiency) * 1000;
}

/**
 * Derive crankshaft mechanical energy cost (R$/MWh-eq) across Diesel, Biometano, and Electric.
 */
export function calculateCrankshaftMetrics(
  params: SimulationParameters
): CrankshaftComparisonMetrics {
  const { diesel, biometano, eletrico } = params.vehicles;
  const dieselPriceBrl = diesel.energy_price.value;
  const bioPriceBrl = biometano.energy_price.value;
  const elecPriceBrl = eletrico.energy_price.value;
  const payloadPenaltyAbsKg = Math.abs(eletrico.payload_penalty_kg?.value ?? 2400);

  const dieselLhv = resolveVehicleEnergyDensity(params, 'diesel');
  const bioLhv = resolveVehicleEnergyDensity(params, 'biometano');
  const elecLhv = resolveVehicleEnergyDensity(params, 'eletrico');
  const dieselConsumption = resolveVehicleConsumption(params, 'diesel');
  const bioConsumption = resolveVehicleConsumption(params, 'biometano');
  const elecChargingEff = eletrico.charging_efficiency?.value ?? 0.9;
  if (!Number.isFinite(elecChargingEff) || elecChargingEff <= 0) {
    throw new Error(
      `Electric charging efficiency must be positive (received: ${elecChargingEff})`
    );
  }

  const dieselMjPerKm = dieselLhv / dieselConsumption;
  const bioMjPerKm = bioLhv / bioConsumption;
  const bioImpliedEfficiency =
    REFERENCE_DIESEL_THERMAL_EFFICIENCY * (dieselMjPerKm / bioMjPerKm);
  const elecGridToShaftEff = elecChargingEff * REFERENCE_ELECTRIC_DRIVETRAIN_EFFICIENCY;

  const dieselMwhEq = calculateMwhEqCost(
    dieselPriceBrl,
    dieselLhv,
    REFERENCE_DIESEL_THERMAL_EFFICIENCY
  );
  const bioMwhEq = calculateMwhEqCost(bioPriceBrl, bioLhv, bioImpliedEfficiency);
  const elecMwhEq = calculateMwhEqCost(elecPriceBrl, elecLhv, elecGridToShaftEff);

  let cheapestBrId: CrankshaftBrId = 'eletrico';
  let cheapestBrMwhEq = elecMwhEq;
  if (bioMwhEq < cheapestBrMwhEq) {
    cheapestBrId = 'biometano';
    cheapestBrMwhEq = bioMwhEq;
  }
  if (dieselMwhEq < cheapestBrMwhEq) {
    cheapestBrId = 'diesel';
    cheapestBrMwhEq = dieselMwhEq;
  }

  return {
    dieselPriceBrl,
    bioPriceBrl,
    elecPriceBrl,
    payloadPenaltyAbsKg,
    bioImpliedEfficiency,
    elecGridToShaftEff,
    dieselMwhEq,
    bioMwhEq,
    elecMwhEq,
    cheapestBrId,
    cheapestBrMwhEq,
  };
}
