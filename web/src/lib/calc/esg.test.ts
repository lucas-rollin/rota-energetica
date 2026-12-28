import { describe, expect, it } from 'vitest';
import rawParams from '../../../../data/parameters.json';
import { resolveSegmentParameters } from '../data/parameters';
import type { SimulationParameters } from '../types/parameters';
import { calculateFleetEsg } from './esg';
import { simulate } from './simulator';

const defaultParams = rawParams as unknown as SimulationParameters;

describe('calculateFleetEsg', () => {
  it('computes Scope 2 in tCO2e/year (not kg) for 45 electric trucks', () => {
    const res = calculateFleetEsg({
      parameters: defaultParams,
      targetFuel: 'eletrico',
      fleetSize: 45,
      monthlyMileage: 10000,
    });

    expect(res.scope1Ton).toBe(0);
    expect(res.scope3Ton).toBe(0);
    // ~563 tCO2e/year for 45 BEVs at 120,000 km/yr using harmonized EPE/MOVER WtW SIN factor (20.85 gCO2eq/MJ)
    expect(res.scope2Ton).toBeGreaterThan(500);
    expect(res.scope2Ton).toBeLessThan(650);
    expect(res.reductionScope1Percent).toBe(100);
    expect(res.reductionPercent).toBeGreaterThan(88);
    expect(res.reductionPercent).toBeLessThan(93);
  });

  it('attributes biomethane WtW footprint to Scope 3 and matches ~87% WtW reduction', () => {
    const res = calculateFleetEsg({
      parameters: defaultParams,
      targetFuel: 'biometano',
      fleetSize: 45,
      monthlyMileage: 10000,
    });

    expect(res.scope1Ton).toBe(0);
    expect(res.scope2Ton).toBe(0);
    expect(res.scope3Ton).toBeCloseTo(res.annualAltTon, 6);
    expect(res.reductionPercent).toBeGreaterThan(80);
    expect(res.reductionPercent).toBeLessThan(92);
  });

  it('reports negative reduction for GNV when WtW emissions exceed Diesel B', () => {
    const res = calculateFleetEsg({
      parameters: defaultParams,
      targetFuel: 'gnv',
      fleetSize: 45,
      monthlyMileage: 10000,
    });

    expect(res.reductionPercent).toBeLessThan(0);
    expect(res.reductionScope1Percent).toBeCloseTo(res.reductionPercent, 6);
    expect(res.tonsAvoided).toBe(0);
    expect(res.netEmissionsDeltaTon).toBeGreaterThan(0);
  });

  it('exposes annual fleet emissions for every powertrain, independent of the target', () => {
    const input = { parameters: defaultParams, fleetSize: 45, monthlyMileage: 10000 };
    const bio = calculateFleetEsg({ ...input, targetFuel: 'biometano' });
    const gnv = calculateFleetEsg({ ...input, targetFuel: 'gnv' });

    expect(bio.annualTonByFuel).toEqual(gnv.annualTonByFuel);
    expect(bio.annualTonByFuel.diesel).toBeCloseTo(bio.annualDieselTon, 6);
    expect(bio.annualTonByFuel.biometano).toBeCloseTo(bio.annualAltTon, 6);
    expect(gnv.annualTonByFuel.gnv).toBeCloseTo(gnv.annualAltTon, 6);
  });

  it('captures the per-MJ vs per-km inversion for GNV and BEV under harmonized WtW defaults', () => {
    const sim = simulate(defaultParams);

    // Per MJ (fuel intensity): Biometano < Eletrico < GNV < Diesel B15
    expect(sim.biometano.effectiveCarbonIntensity).toBeLessThan(
      sim.eletrico.effectiveCarbonIntensity
    );
    expect(sim.eletrico.effectiveCarbonIntensity).toBeLessThan(
      sim.gnv.effectiveCarbonIntensity
    );
    expect(sim.gnv.effectiveCarbonIntensity).toBeLessThan(
      sim.diesel.effectiveCarbonIntensity
    );

    // Per km (vehicle WtW): Eletrico < Biometano < Diesel B15 < GNV
    expect(sim.eletrico.emissionsGPerKm).toBeLessThan(sim.biometano.emissionsGPerKm);
    expect(sim.biometano.emissionsGPerKm).toBeLessThan(sim.diesel.emissionsGPerKm);
    expect(sim.diesel.emissionsGPerKm).toBeLessThan(sim.gnv.emissionsGPerKm);
  });

  it('computes urban bus fleet ESG emissions cleanly using the bus segment profile', () => {
    const busParams = resolveSegmentParameters(defaultParams, 'bus');
    const res = calculateFleetEsg({
      parameters: busParams,
      targetFuel: 'eletrico',
      fleetSize: 30,
      monthlyMileage: 6500,
    });

    expect(res.annualDistanceKm).toBe(78000);
    expect(res.scope1Ton).toBe(0);
    expect(res.scope2Ton).toBeGreaterThan(200);
    expect(res.scope2Ton).toBeLessThan(300);
    expect(res.reductionPercent).toBeGreaterThan(90);
    expect(res.reductionPercent).toBeLessThan(93);
  });
});
