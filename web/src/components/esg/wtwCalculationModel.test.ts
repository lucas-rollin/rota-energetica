import { describe, expect, it } from 'vitest';
import { calculateFleetEsg, simulate } from '../../lib/calc';
import { DEFAULT_PARAMETERS } from '../../lib/data/parameters';
import { FUEL_ORDER } from '../../lib/theme/fuels';
import { buildWtwCalculationBreakdown } from './wtwCalculationModel';

describe('buildWtwCalculationBreakdown', () => {
  it('reconciles energy demand, carbon intensity, emissions per km, and annual emissions with simulate() for every fuel', () => {
    const results = simulate(DEFAULT_PARAMETERS, 1);

    for (const alt of FUEL_ORDER) {
      const breakdown = buildWtwCalculationBreakdown(DEFAULT_PARAMETERS, results, alt, 1);

      expect(breakdown.energyDensity / breakdown.effectiveConsumption).toBeCloseTo(
        results[alt].energyMjPerKm,
        6
      );
      expect(breakdown.energyMjPerKm).toBeCloseTo(results[alt].energyMjPerKm, 6);
      expect(breakdown.carbonIntensityGPerMj).toBeCloseTo(
        results[alt].effectiveCarbonIntensity,
        6
      );
      expect(breakdown.energyMjPerKm * breakdown.carbonIntensityGPerMj).toBeCloseTo(
        results[alt].emissionsGPerKm,
        6
      );
      expect(breakdown.annualEmissionsPerVehicleTon).toBeCloseTo(
        results[alt].annualEmissionsTon,
        6
      );
    }
  });

  it('decomposes Diesel B volumetric blend into BEN/EPE energy shares and weighted intensities', () => {
    const results = simulate(DEFAULT_PARAMETERS, 1);
    const diesel = buildWtwCalculationBreakdown(DEFAULT_PARAMETERS, results, 'diesel', 1);

    expect(diesel.dieselBlend).toBeDefined();
    const blend = diesel.dieselBlend!;

    expect(blend.fossilVolumeShare + blend.biodieselVolumeShare).toBeCloseTo(1, 6);
    expect(blend.fossilEnergyShare + blend.biodieselEnergyShare).toBeCloseTo(1, 6);
    expect(blend.blendedLhv).toBeCloseTo(diesel.energyDensity, 6);
    expect(blend.fossilWeightedIntensity + blend.biodieselWeightedIntensity).toBeCloseTo(
      diesel.carbonIntensityGPerMj,
      6
    );
    expect(blend.fossilEmissionsGPerKm + blend.biodieselEmissionsGPerKm).toBeCloseTo(
      diesel.emissionsGPerKm,
      6
    );
    expect(diesel.emissionsDeltaVsDieselPct).toBeCloseTo(0, 6);
    expect(diesel.intensityDeltaVsDieselPct).toBeCloseTo(0, 6);
  });

  it('surfaces biomethane LHV derivation and BEV charging efficiency adjustment', () => {
    const results = simulate(DEFAULT_PARAMETERS, 1);

    const bio = buildWtwCalculationBreakdown(DEFAULT_PARAMETERS, results, 'biometano', 1);
    expect(bio.biomethaneDerivation).toBeDefined();
    expect(bio.rawConsumption).toBeCloseTo(
      bio.biomethaneDerivation!.gnvConsumption *
        (bio.biomethaneDerivation!.bioLhv / bio.biomethaneDerivation!.gnvLhv),
      6
    );
    expect(bio.energyMjPerKm).toBeCloseTo(results.gnv.energyMjPerKm, 6);
    expect(bio.dieselBlend).toBeUndefined();

    const bev = buildWtwCalculationBreakdown(DEFAULT_PARAMETERS, results, 'eletrico', 1);
    expect(bev.chargingEfficiency).toBeCloseTo(0.9, 6);
    expect(bev.effectiveConsumption).toBeCloseTo(
      bev.rawConsumption * bev.chargingEfficiency!,
      6
    );
    expect(bev.efficiencyMultipleVsDiesel).toBeGreaterThan(2.5);
  });

  it('reconciles annual fleet emissions with calculateFleetEsg() for custom fleet size and mileage', () => {
    const fleetSize = 45;
    const monthlyMileage = 12000;
    const esg = calculateFleetEsg({
      parameters: DEFAULT_PARAMETERS,
      targetFuel: 'biometano',
      fleetSize,
      monthlyMileage,
    });

    for (const alt of FUEL_ORDER) {
      const breakdown = buildWtwCalculationBreakdown(
        DEFAULT_PARAMETERS,
        esg.simulationResults,
        alt,
        fleetSize,
        esg.annualDistanceKm
      );

      expect(breakdown.annualDistanceKm).toBe(monthlyMileage * 12);
      expect(breakdown.annualEmissionsFleetTon).toBeCloseTo(esg.annualTonByFuel[alt], 6);
    }
  });
});
