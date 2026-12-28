import { describe, expect, it } from 'vitest';
import defaultParametersJson from '../../../../data/parameters.json';
import type { AlternativeId, SimulationParameters } from '../types/parameters';
import {
  applyResidualScenario,
  calculateDieselPaybackCrossovers,
  calculateYearlyCumulativeCosts,
  getDieselPaybackOutcomes,
  getPaybackMarkerPoints,
  getPostResaleTcoWinnersVsDiesel,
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

    const { years, seriesData, postResaleTco } = calculateYearlyCumulativeCosts(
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
    // Post-resale endpoint matches TCO * fleetSize
    expect(postResaleTco.diesel).toBeCloseTo(results.diesel.tco * fleetSize, 4);
    expect(postResaleTco.biometano).toBeCloseTo(results.biometano.tco * fleetSize, 4);
    expect(postResaleTco.eletrico).toBeCloseTo(results.eletrico.tco * fleetSize, 4);
  });

  it('reconciles cumulative cash outflow with two-part depot infrastructure CAPEX (I_unit * N + I_base)', () => {
    const params = cloneParams();
    const fleetSize = 50;
    params.vehicles.eletrico.infrastructure_capex_per_vehicle!.value = 350_000;
    params.vehicles.eletrico.infrastructure_capex_base!.value = 25_000_000;

    const results = simulate(params, fleetSize);
    const horizon = Math.round(params.general.horizon_years.value);
    const { seriesData, postResaleTco } = calculateYearlyCumulativeCosts(
      results,
      params,
      fleetSize
    );

    const expectedV0 =
      (params.vehicles.eletrico.vehicle_purchase_price.value + 350_000) * fleetSize +
      25_000_000;
    expect(seriesData.eletrico[0]).toBeCloseTo(expectedV0, 4);
    expect(seriesData.eletrico[horizon]).toBeCloseTo(
      (results.eletrico.tco + results.eletrico.tcoBreakdown.pvResidual) * fleetSize,
      4
    );
    expect(postResaleTco.eletrico).toBeCloseTo(results.eletrico.tco * fleetSize, 4);
  });

  it('updates postResaleTco across residual scenarios without altering operational 0..h curve', () => {
    const baseParams = cloneParams();
    const lowParams = applyResidualScenario(baseParams, 'low');
    const highParams = applyResidualScenario(baseParams, 'high');

    const baseCosts = calculateYearlyCumulativeCosts(simulate(baseParams), baseParams, 2);
    const lowCosts = calculateYearlyCumulativeCosts(simulate(lowParams), lowParams, 2);
    const highCosts = calculateYearlyCumulativeCosts(simulate(highParams), highParams, 2);

    // Operational trajectory 0..h is invariant to residual scenario
    expect(lowCosts.seriesData).toEqual(baseCosts.seriesData);
    expect(highCosts.seriesData).toEqual(baseCosts.seriesData);

    // Higher residual value lowers post-resale TCO; lower residual raises it
    for (const alt of ['diesel', 'gnv', 'biometano', 'eletrico'] as const) {
      expect(highCosts.postResaleTco[alt]).toBeLessThan(baseCosts.postResaleTco[alt]);
      expect(baseCosts.postResaleTco[alt]).toBeLessThan(lowCosts.postResaleTco[alt]);
    }
  });

  it('keeps residual scenarios ordered when the base value sits outside the recommended band', () => {
    const params = cloneParams();
    const residual = params.vehicles.eletrico.residual_value_ratio;
    residual.value = (residual.max ?? 0.9) + 0.05;

    const low = applyResidualScenario(params, 'low').vehicles.eletrico
      .residual_value_ratio.value;
    const high = applyResidualScenario(params, 'high').vehicles.eletrico
      .residual_value_ratio.value;

    expect(low).toBeLessThan(residual.value);
    expect(high).toBe(residual.value);
  });

  it('identifies non-Diesel alternatives that win post-resale TCO even without operational payback', () => {
    const params = cloneParams();
    const results = simulate(params);
    const { seriesData, postResaleTco } = calculateYearlyCumulativeCosts(
      results,
      params,
      1
    );

    const alts = [
      { id: 'diesel', name: 'Diesel B15' },
      { id: 'gnv', name: 'GNV' },
      { id: 'biometano', name: 'Biometano' },
      { id: 'eletrico', name: 'Elétrico' },
    ] as const;

    const crossovers = calculateDieselPaybackCrossovers(seriesData, 5, alts);
    const postResaleWinners = getPostResaleTcoWinnersVsDiesel(postResaleTco, alts);

    // Baseline 5y: Elétrico does not break even operationally, yet wins TCO after resale
    expect(crossovers.some((c) => c.id === 'eletrico')).toBe(false);
    expect(postResaleWinners.some((w) => w.id === 'eletrico')).toBe(true);

    const dieselAlwaysCheapest = getPostResaleTcoWinnersVsDiesel(
      { diesel: 100, gnv: 110, biometano: 100, eletrico: 120 },
      alts
    );
    expect(dieselAlwaysCheapest).toEqual([]);

    const mixedOutcomes = getDieselPaybackOutcomes(
      {
        years: [0, 1, 2, 3],
        seriesData: {
          diesel: [100, 160, 220, 280],
          gnv: [120, 165, 200, 235], // operational crossover between 1 and 2 (1 + 5/25 = 1.2)
          biometano: [130, 190, 250, 310], // never wins
          eletrico: [150, 195, 240, 285], // no operational crossover, wins via resale
        },
        postResaleTco: {
          diesel: 250,
          gnv: 220,
          biometano: 280,
          eletrico: 230,
        },
      },
      3,
      alts
    );

    expect(mixedOutcomes).toHaveLength(2);
    expect(mixedOutcomes[0]).toMatchObject({
      id: 'gnv',
      name: 'GNV',
      mode: 'operational',
    });
    expect(mixedOutcomes[0].years).toBeCloseTo(1 + 5 / 25, 6);
    expect(mixedOutcomes[1]).toEqual({
      id: 'eletrico',
      name: 'Elétrico',
      mode: 'resale',
      years: 3,
    });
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

  it('reports zero payback without interpolating when the alternative is not pricier at t=0', () => {
    const seriesData: Record<AlternativeId, number[]> = {
      diesel: [850, 1000, 1150],
      gnv: [700, 900, 1100], // cheaper upfront, costlier opex, still cheaper at h: Δ0=-150, Δ2=-50
      biometano: [850, 1000, 1150], // equal throughout
      eletrico: [800, 1000, 1200], // cheaper upfront but overtaken by Diesel: Δ2=+50
    };

    const crossovers = calculateDieselPaybackCrossovers(seriesData, 2, [
      { id: 'diesel', name: 'Diesel' },
      { id: 'gnv', name: 'GNV' },
      { id: 'biometano', name: 'Biometano' },
      { id: 'eletrico', name: 'Elétrico' },
    ]);

    expect(crossovers).toEqual([
      { id: 'gnv', name: 'GNV', years: 0 },
      { id: 'biometano', name: 'Biometano', years: 0 },
    ]);
  });

  it('defers to the resale/TCO check when a cheaper-upfront alternative is overtaken by Diesel', () => {
    const alts = [
      { id: 'diesel', name: 'Diesel' },
      { id: 'gnv', name: 'GNV' },
      { id: 'eletrico', name: 'Elétrico' },
    ] as const;

    const outcomes = getDieselPaybackOutcomes(
      {
        years: [0, 1, 2],
        seriesData: {
          diesel: [850, 1000, 1150],
          gnv: [800, 1000, 1200], // overtaken, but resale makes TCO cheaper
          biometano: [],
          eletrico: [800, 1000, 1200], // overtaken and TCO still pricier
        },
        postResaleTco: { diesel: 900, gnv: 880, biometano: 0, eletrico: 950 },
      },
      2,
      alts
    );

    expect(outcomes).toEqual([{ id: 'gnv', name: 'GNV', mode: 'resale', years: 2 }]);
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

  it('computes marker coordinates for operational crossovers, zero-year payback, and post-resale wins', () => {
    const alts = [
      { id: 'diesel', name: 'Diesel B15' },
      { id: 'gnv', name: 'GNV' },
      { id: 'biometano', name: 'Biometano' },
      { id: 'eletrico', name: 'Elétrico' },
    ] as const;

    const markers = getPaybackMarkerPoints(
      {
        years: [0, 1, 2, 3],
        seriesData: {
          diesel: [100, 160, 220, 280],
          // Operational crossover between 1 and 2: prevDiff=+5, currDiff=-20 => 1.2
          // Interpolated y on GNV: 165 + 0.2 * (200 - 165) = 172 (same as Diesel: 160 + 0.2 * 60 = 172)
          gnv: [120, 165, 200, 235],
          // Cheaper from t=0 and stays cheaper => operational marker at x = 0, y = 90
          biometano: [90, 150, 210, 270],
          // No operational crossover, wins after resale => resale marker at x = 4, y = 230
          eletrico: [150, 195, 240, 285],
        },
        postResaleTco: {
          diesel: 250,
          gnv: 220,
          biometano: 240,
          eletrico: 230,
        },
      },
      3,
      alts
    );

    expect(markers).toHaveLength(3);
    expect(markers[0]).toMatchObject({
      id: 'gnv',
      mode: 'operational',
    });
    expect(markers[0].x).toBeCloseTo(1.2, 6);
    expect(markers[0].y).toBeCloseTo(172, 6);

    expect(markers[1]).toEqual({
      id: 'biometano',
      name: 'Biometano',
      mode: 'operational',
      x: 0,
      y: 90,
      years: 0,
    });

    expect(markers[2]).toEqual({
      id: 'eletrico',
      name: 'Elétrico',
      mode: 'resale',
      x: 4,
      y: 230,
      years: 3,
    });
  });

  it('preserves Fluxo_acum(h) = N * (TCO + VP_residual) when base infrastructure CAPEX is set', () => {
    const params = cloneParams();
    params.vehicles.gnv.infrastructure_capex_base!.value = 1_200_000;
    const fleetSize = 20;
    const results = simulate(params, fleetSize);
    const yearly = calculateYearlyCumulativeCosts(results, params, fleetSize);
    const horizon = Math.round(params.general.horizon_years.value);

    expect(yearly.seriesData.gnv[0]).toBeCloseTo(
      params.vehicles.gnv.vehicle_purchase_price.value * fleetSize + 1_200_000,
      2
    );
    expect(yearly.seriesData.gnv[horizon]).toBeCloseTo(
      fleetSize * (results.gnv.tco + results.gnv.tcoBreakdown.pvResidual),
      2
    );
  });
});
