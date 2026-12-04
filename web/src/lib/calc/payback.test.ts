import { describe, expect, it } from 'vitest';
import defaultParametersJson from '../../../../data/parameters.json';
import type { AlternativeId, SimulationParameters } from '../types/parameters';
import {
  calculateDieselPaybackCrossovers,
  calculateYearlyCumulativeCosts,
  simulate,
} from './index';

const defaultParams = defaultParametersJson as unknown as SimulationParameters;

function cloneParams(): SimulationParameters {
  return structuredClone(defaultParams);
}

describe('payback.ts', () => {
  it('computes yearly cumulative discounted cash outflow without terminal residual cliff', () => {
    const params = cloneParams();
    const fleetSize = 3;
    const results = simulate(params);
    const horizon = Math.round(params.general.horizon_years.value);

    const { years, seriesData } = calculateYearlyCumulativeCosts(
      results,
      params,
      fleetSize
    );

    expect(years).toHaveLength(horizon + 1);
    expect(years[0]).toBe(0);
    expect(years[horizon]).toBe(horizon);

    // At t = 0, cumulative cost equals initial purchase price * fleetSize
    expect(seriesData.diesel[0]).toBeCloseTo(
      params.vehicles.diesel.vehicle_purchase_price.value * fleetSize,
      6
    );
    // At t = horizon, cumulative cash outflow equals TCO + PV_residual (no year-h residual cliff)
    expect(seriesData.diesel[horizon]).toBeCloseTo(
      (results.diesel.tco + results.diesel.tcoBreakdown.pvResidual) * fleetSize,
      4
    );
    expect(seriesData.biometano[horizon]).toBeCloseTo(
      (results.biometano.tco + results.biometano.tcoBreakdown.pvResidual) * fleetSize,
      4
    );
    expect(seriesData.eletrico[horizon]).toBeCloseTo(
      (results.eletrico.tco + results.eletrico.tcoBreakdown.pvResidual) * fleetSize,
      4
    );
  });

  it('handles zero discount rate without NaN and excludes residual value from cumulative curve', () => {
    const params = cloneParams();
    params.general.discount_rate.value = 0;
    params.general.horizon_years.value = 4;
    const results = simulate(params);

    const { years, seriesData } = calculateYearlyCumulativeCosts(results, params, 1);

    expect(years).toEqual([0, 1, 2, 3, 4]);
    const v0 = params.vehicles.diesel.vehicle_purchase_price.value;
    const expectedYear4 = v0 + results.diesel.annualOperationalCost * 4;
    expect(seriesData.diesel[4]).toBeCloseTo(expectedYear4, 4);
  });

  it('supports h = 1 positive integer horizon edge case', () => {
    const params = cloneParams();
    params.general.horizon_years.value = 1;
    const results = simulate(params);

    const { years, seriesData } = calculateYearlyCumulativeCosts(results, params, 1);
    expect(years).toEqual([0, 1]);
    const r = params.general.discount_rate.value;
    const expectedYear1 =
      params.vehicles.diesel.vehicle_purchase_price.value +
      results.diesel.annualOperationalCost / (1 + r);
    expect(seriesData.diesel[1]).toBeCloseTo(expectedYear1, 4);
  });

  it('interpolates linear diesel payback crossover year accurately', () => {
    const seriesData: Record<AlternativeId, number[]> = {
      diesel: [100, 160, 220, 280],
      gnv: [130, 180, 230, 280], // catches up exactly at year 3
      biometano: [120, 160, 200, 240], // crosses exactly at year 1
      eletrico: [150, 175, 200, 225], // prevDiff=+15 (t=1), currDiff=-20 (t=2) => 1 + 15/35
    };

    const crossovers = calculateDieselPaybackCrossovers(seriesData, 3, [
      { id: 'diesel', name: 'Diesel B15' },
      { id: 'gnv', name: 'GNV' },
      { id: 'biometano', name: 'Biometano' },
      { id: 'eletrico', name: 'Elétrico' },
    ]);

    expect(crossovers).toEqual([
      { id: 'gnv', name: 'GNV', years: 3 },
      { id: 'biometano', name: 'Biometano', years: 1 },
      { id: 'eletrico', name: 'Elétrico', years: 1 + 15 / 35 },
    ]);
  });

  it('returns empty crossovers when diesel series is missing or alternatives never break even', () => {
    const missingDiesel: Record<AlternativeId, number[]> = {
      diesel: [],
      gnv: [100, 120],
      biometano: [100, 120],
      eletrico: [100, 120],
    };
    expect(
      calculateDieselPaybackCrossovers(missingDiesel, 1, [
        { id: 'diesel', name: 'Diesel' },
        { id: 'eletrico', name: 'Elétrico' },
      ])
    ).toEqual([]);

    const neverPaysBack: Record<AlternativeId, number[]> = {
      diesel: [100, 110, 120],
      gnv: [],
      biometano: [200, 220, 240],
      eletrico: [300, 320, 340],
    };
    expect(
      calculateDieselPaybackCrossovers(neverPaysBack, 2, [
        { id: 'diesel', name: 'Diesel' },
        { id: 'gnv', name: 'GNV' },
        { id: 'biometano', name: 'Biometano' },
        { id: 'eletrico', name: 'Elétrico' },
      ])
    ).toEqual([]);
  });
});
