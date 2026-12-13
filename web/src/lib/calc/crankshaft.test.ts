import { describe, expect, it } from 'vitest';
import defaultParametersJson from '../../../../data/parameters.json';
import type { SimulationParameters } from '../types/parameters';
import {
  calculateCrankshaftMetrics,
  calculateMwhEqCost,
  REFERENCE_DIESEL_THERMAL_EFFICIENCY,
  REFERENCE_ELECTRIC_DRIVETRAIN_EFFICIENCY,
  resolveVehicleConsumption,
  resolveVehicleEnergyDensity,
} from './index';

const defaultParams = defaultParametersJson as unknown as SimulationParameters;

describe('crankshaft.ts', () => {
  it('converts fuel price and energy density to R$/MWh-eq consistently', () => {
    // 36 MJ/L = 10 kWh/L; R$ 5.00/L at 50% efficiency => R$ 1000/MWh-eq
    expect(calculateMwhEqCost(5.0, 36.0, 0.5)).toBeCloseTo(1000, 6);
  });

  it('derives implied efficiencies and identifies cheapest BR alternative', () => {
    const params = structuredClone(defaultParams);
    const metrics = calculateCrankshaftMetrics(params);

    const dieselMjPerKm =
      resolveVehicleEnergyDensity(params, 'diesel') /
      resolveVehicleConsumption(params, 'diesel');
    const bioMjPerKm =
      resolveVehicleEnergyDensity(params, 'biometano') /
      resolveVehicleConsumption(params, 'biometano');

    expect(metrics.bioImpliedEfficiency).toBeCloseTo(
      REFERENCE_DIESEL_THERMAL_EFFICIENCY * (dieselMjPerKm / bioMjPerKm),
      6
    );
    expect(metrics.elecGridToShaftEff).toBeCloseTo(
      (params.vehicles.eletrico.charging_efficiency?.value ?? 0.9) *
        REFERENCE_ELECTRIC_DRIVETRAIN_EFFICIENCY,
      6
    );
    expect(metrics.dieselMwhEq).toBeGreaterThan(0);
    expect(metrics.bioMwhEq).toBeGreaterThan(0);
    expect(metrics.elecMwhEq).toBeGreaterThan(0);
    expect(metrics.cheapestBrMwhEq).toBeCloseTo(
      Math.min(metrics.dieselMwhEq, metrics.bioMwhEq, metrics.elecMwhEq),
      6
    );
    expect(metrics.cheapestBrId).toBe('eletrico');
  });

  it('handles electric, biometano, and diesel cheapest flips and fallback defaults', () => {
    const params = structuredClone(defaultParams);
    delete params.vehicles.eletrico.charging_efficiency;
    delete params.vehicles.eletrico.payload_penalty_kg;
    params.vehicles.eletrico.energy_price.value = 0.3;
    params.vehicles.biometano.energy_price.value = 8.0;
    params.vehicles.diesel.energy_price.value = 8.0;

    const elecCheapest = calculateCrankshaftMetrics(params);
    expect(elecCheapest.payloadPenaltyAbsKg).toBe(2400);
    expect(elecCheapest.elecGridToShaftEff).toBeCloseTo(
      0.9 * REFERENCE_ELECTRIC_DRIVETRAIN_EFFICIENCY,
      6
    );
    expect(elecCheapest.cheapestBrId).toBe('eletrico');
    expect(elecCheapest.cheapestBrMwhEq).toBeCloseTo(elecCheapest.elecMwhEq, 6);

    params.vehicles.eletrico.energy_price.value = 3.5;
    params.vehicles.biometano.energy_price.value = 2.0;
    const bioCheapest = calculateCrankshaftMetrics(params);
    expect(bioCheapest.cheapestBrId).toBe('biometano');
    expect(bioCheapest.cheapestBrMwhEq).toBeCloseTo(bioCheapest.bioMwhEq, 6);

    params.vehicles.biometano.energy_price.value = 7.5;
    params.vehicles.diesel.energy_price.value = 3.5;
    const dieselCheapest = calculateCrankshaftMetrics(params);
    expect(dieselCheapest.cheapestBrId).toBe('diesel');
    expect(dieselCheapest.cheapestBrMwhEq).toBeCloseTo(dieselCheapest.dieselMwhEq, 6);
  });

  it('throws on zero or non-positive divisors instead of returning Infinity', () => {
    const zeroDiesel = structuredClone(defaultParams);
    zeroDiesel.vehicles.diesel.consumption!.value = 0;
    expect(() => calculateCrankshaftMetrics(zeroDiesel)).toThrow(/positive/);

    const zeroGnv = structuredClone(defaultParams);
    zeroGnv.vehicles.gnv.consumption!.value = 0;
    expect(() => calculateCrankshaftMetrics(zeroGnv)).toThrow(/positive/);

    const zeroCharge = structuredClone(defaultParams);
    zeroCharge.vehicles.eletrico.charging_efficiency!.value = 0;
    expect(() => calculateCrankshaftMetrics(zeroCharge)).toThrow(/positive/);
  });
});
