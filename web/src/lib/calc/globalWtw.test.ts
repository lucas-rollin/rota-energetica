import { describe, expect, it } from 'vitest';
import defaultParametersJson from '../../../../data/parameters.json';
import globalBenchmarksJson from '../../../../data/processed/global_benchmarks.json';
import type { GlobalBenchmarksCatalog } from '../types/catalogs';
import type { SimulationParameters } from '../types/parameters';
import { calculateGlobalGridWtw, simulate } from './index';

const defaultParams = defaultParametersJson as unknown as SimulationParameters;
const benchmarks = globalBenchmarksJson as unknown as GlobalBenchmarksCatalog;

describe('globalWtw.ts', () => {
  it('matches Brazil BEV emissions with simulator output and enforces non-negative gCO2eq/km ordering', () => {
    const sim = simulate(defaultParams);
    const comparison = calculateGlobalGridWtw(benchmarks.regions, defaultParams, sim);

    const brBev = comparison.rows.find((r) => r.key === 'br-bev');
    const euBev = comparison.rows.find((r) => r.key === 'eu-bev');
    const usBev = comparison.rows.find((r) => r.key === 'us-bev');
    const cnBev = comparison.rows.find((r) => r.key === 'cn-bev');
    const brDiesel = comparison.rows.find((r) => r.key === 'br-diesel');

    expect(brBev).toBeDefined();
    expect(euBev).toBeDefined();
    expect(usBev).toBeDefined();
    expect(cnBev).toBeDefined();
    expect(brDiesel).toBeDefined();

    // Brazil BEV row must agree identically with the active national simulator
    expect(brBev!.emissionsGPerKm).toBeCloseTo(sim.eletrico.emissionsGPerKm, 6);
    expect(brDiesel!.emissionsGPerKm).toBeCloseTo(sim.diesel.emissionsGPerKm, 6);

    // Reference SIN grid intensity (~75.06 g/kWh) agrees closely with benchmarks catalog (75.1)
    expect(brBev!.gridCarbonIntensityGKwh!).toBeCloseTo(
      benchmarks.regions.brasil.grid_carbon_intensity_g_kwh,
      1
    );

    // Monotonic regional ordering: BR < EU < US < CN < Diesel B15
    expect(brBev!.emissionsGPerKm).toBeGreaterThan(0);
    expect(brBev!.emissionsGPerKm).toBeLessThan(euBev!.emissionsGPerKm);
    expect(euBev!.emissionsGPerKm).toBeLessThan(usBev!.emissionsGPerKm);
    expect(usBev!.emissionsGPerKm).toBeLessThan(cnBev!.emissionsGPerKm);
    expect(cnBev!.emissionsGPerKm).toBeLessThan(brDiesel!.emissionsGPerKm);
  });

  it('scales regional BEV gCO2eq/km dynamically when BEV consumption or charging efficiency changes', () => {
    const params = structuredClone(defaultParams);
    params.vehicles.eletrico.consumption!.value = 0.6;
    params.vehicles.eletrico.charging_efficiency!.value = 0.85;

    const comparison = calculateGlobalGridWtw(benchmarks.regions, params);
    expect(comparison.gridKwhPerKm).toBeCloseTo(1 / (0.6 * 0.85), 6);

    const euBev = comparison.rows.find((r) => r.key === 'eu-bev')!;
    expect(euBev.emissionsGPerKm).toBeCloseTo(
      benchmarks.regions.uniao_europeia.grid_carbon_intensity_g_kwh / (0.6 * 0.85),
      6
    );
  });
});
