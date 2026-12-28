import { describe, expect, it } from 'vitest';
import defaultParametersJson from '../../../../data/parameters.json';
import type { SimulationParameters } from '../types/parameters';
import {
  calculateTcoTornado,
  COMPARABLE_ALTERNATIVE_IDS,
  computeEnergyBreakEvenPrice,
  computeEnergyBreakEvenPrices,
  OAT_DISCOUNT_RATE_DELTA,
  OAT_RELATIVE_PERTURBATION,
  OAT_RESIDUAL_DELTA,
  simulate,
} from './index';

const defaultParams = defaultParametersJson as unknown as SimulationParameters;

function cloneParams(): SimulationParameters {
  return structuredClone(defaultParams);
}

function gap(params: SimulationParameters, alt: 'gnv' | 'biometano' | 'eletrico') {
  const r = simulate(params);
  return r[alt].tco - r.diesel.tco;
}

describe('sensitivity.ts — OAT tornado of the TCO gap vs Diesel', () => {
  it('reports the base gap and 7 drivers sorted by descending span', () => {
    const params = cloneParams();
    for (const alt of COMPARABLE_ALTERNATIVE_IDS) {
      const t = calculateTcoTornado(params, alt);
      expect(t.alternativeId).toBe(alt);
      expect(t.baseGap).toBeCloseTo(gap(params, alt), 4);
      expect(t.baseGap).toBeCloseTo(t.baseAlternativeTco - t.baseDieselTco, 4);
      expect(t.drivers).toHaveLength(7);
      expect(new Set(t.drivers.map((d) => d.id)).size).toBe(7);
      for (let i = 1; i < t.drivers.length; i++) {
        expect(t.drivers[i - 1].span).toBeGreaterThanOrEqual(t.drivers[i].span);
      }
      for (const d of t.drivers) {
        expect(d.span).toBeCloseTo(Math.abs(d.gapAtHighInput - d.gapAtLowInput), 6);
        // Monotone drivers: the base gap lies between both ends
        expect(Math.min(d.gapAtLowInput, d.gapAtHighInput)).toBeLessThanOrEqual(
          t.baseGap + 1e-6
        );
        expect(Math.max(d.gapAtLowInput, d.gapAtHighInput)).toBeGreaterThanOrEqual(
          t.baseGap - 1e-6
        );
      }
    }
  });

  it('matches simulate() for each perturbation (no re-implemented TCO math)', () => {
    const params = cloneParams();
    const t = calculateTcoTornado(params, 'eletrico');
    const byId = Object.fromEntries(t.drivers.map((d) => [d.id, d]));

    const dieselHigh = cloneParams();
    dieselHigh.vehicles.diesel.energy_price.value *= 1 + OAT_RELATIVE_PERTURBATION;
    expect(byId.dieselPrice.gapAtHighInput).toBeCloseTo(gap(dieselHigh, 'eletrico'), 4);

    const purchaseLow = cloneParams();
    purchaseLow.vehicles.eletrico.vehicle_purchase_price.value *=
      1 - OAT_RELATIVE_PERTURBATION;
    expect(byId.altPurchasePrice.gapAtLowInput).toBeCloseTo(
      gap(purchaseLow, 'eletrico'),
      4
    );

    const residualHigh = cloneParams();
    residualHigh.vehicles.eletrico.residual_value_ratio.value += OAT_RESIDUAL_DELTA;
    expect(byId.altResidual.gapAtHighInput).toBeCloseTo(gap(residualHigh, 'eletrico'), 4);

    const rateLow = cloneParams();
    rateLow.general.discount_rate.value -= OAT_DISCOUNT_RATE_DELTA;
    expect(byId.discountRate.gapAtLowInput).toBeCloseTo(gap(rateLow, 'eletrico'), 4);

    const distanceHigh = cloneParams();
    distanceHigh.general.annual_distance_km.value *= 1 + OAT_RELATIVE_PERTURBATION;
    expect(byId.annualDistance.gapAtHighInput).toBeCloseTo(
      gap(distanceHigh, 'eletrico'),
      4
    );

    // Diesel price only moves the benchmark: higher diesel → smaller gap
    expect(byId.dieselPrice.gapAtHighInput).toBeLessThan(t.baseGap);
  });

  it('solves break-even values for all 7 drivers and zeroes the gap when re-simulated', () => {
    const params = cloneParams();
    for (const alt of COMPARABLE_ALTERNATIVE_IDS) {
      const t = calculateTcoTornado(params, alt);
      expect(t.breakEvens.map((b) => b.id)).toEqual([
        'dieselPrice',
        'altEnergyPrice',
        'altPurchasePrice',
        'annualDistance',
        'altResidual',
        'altMaintenance',
        'discountRate',
      ]);
      for (const b of t.breakEvens) {
        if (b.breakEvenInput === null) continue;
        const p = cloneParams();
        if (b.id === 'dieselPrice')
          p.vehicles.diesel.energy_price.value = b.breakEvenInput;
        if (b.id === 'altEnergyPrice')
          p.vehicles[alt].energy_price.value = b.breakEvenInput;
        if (b.id === 'altPurchasePrice')
          p.vehicles[alt].vehicle_purchase_price.value = b.breakEvenInput;
        if (b.id === 'annualDistance')
          p.general.annual_distance_km.value = b.breakEvenInput;
        if (b.id === 'altResidual')
          p.vehicles[alt].residual_value_ratio.value = b.breakEvenInput;
        if (b.id === 'altMaintenance')
          p.vehicles[alt].maintenance_cost_per_km.value = b.breakEvenInput;
        if (b.id === 'discountRate') p.general.discount_rate.value = b.breakEvenInput;
        expect(Math.abs(gap(p, alt))).toBeLessThan(0.05);
        expect(b.relativeChange).toBeCloseTo(b.breakEvenInput / b.baseInput - 1, 9);
      }
      const dieselBe = t.breakEvens[0];
      if (dieselBe.breakEvenInput !== null) {
        // A pricier diesel always favors the alternative
        expect(dieselBe.alternativeWinsWhen).toBe('above');
      }
      const purchaseBe = t.breakEvens[2];
      if (purchaseBe.breakEvenInput !== null) {
        expect(purchaseBe.alternativeWinsWhen).toBe('below');
      }
    }

    // Explicitly verify nonlinear discountRate break-even when a crossing exists inside [0, 50% a.a.]
    const nearRate = cloneParams();
    nearRate.vehicles.eletrico.vehicle_purchase_price.value = 1_850_000;
    const rateTornado = calculateTcoTornado(nearRate, 'eletrico');
    const rateBe = rateTornado.breakEvens.find((b) => b.id === 'discountRate');
    expect(rateBe?.breakEvenInput).not.toBeNull();
    expect(rateBe?.alternativeWinsWhen).toBe('below');
    const checkRate = structuredClone(nearRate);
    checkRate.general.discount_rate.value = rateBe!.breakEvenInput!;
    expect(Math.abs(gap(checkRate, 'eletrico'))).toBeLessThan(0.05);
  });

  it('flags ranking flips and reports unreachable break-evens as null', () => {
    const params = cloneParams();
    // Alternative far cheaper than Diesel: cheaper energy favours it below the break-even
    params.vehicles.gnv.vehicle_purchase_price.value = 1;
    params.vehicles.gnv.energy_price.value = 0.01;
    params.vehicles.gnv.maintenance_cost_per_km.value = 0;
    const t = calculateTcoTornado(params, 'gnv');
    expect(t.baseGap).toBeLessThan(0);
    const purchase = t.breakEvens.find((b) => b.id === 'altPurchasePrice');
    expect(purchase?.breakEvenInput).not.toBeNull();
    const energy = t.breakEvens.find((b) => b.id === 'altEnergyPrice');
    expect(energy?.alternativeWinsWhen).toBe('below');

    // Near-parity: a driver crossing zero flips the ranking
    const near = cloneParams();
    const g = gap(near, 'gnv');
    near.vehicles.gnv.vehicle_purchase_price.value -= g * 0.99;
    const tn = calculateTcoTornado(near, 'gnv');
    expect(tn.drivers.some((d) => d.flipsRanking)).toBe(true);

    // Exact tie (baseGap === 0) should not report every driver as flipping the ranking
    const tied = cloneParams();
    const dieselBeForTie = calculateTcoTornado(tied, 'gnv').breakEvens[0].breakEvenInput!;
    tied.vehicles.diesel.energy_price.value = dieselBeForTie;
    const tt = calculateTcoTornado(tied, 'gnv');
    expect(Math.abs(tt.baseGap)).toBeLessThan(0.01);
    expect(tt.drivers.every((d) => !d.flipsRanking)).toBe(true);

    // Diesel price cannot be reached when the alternative wins even with free diesel
    const dominant = cloneParams();
    dominant.vehicles.eletrico.vehicle_purchase_price.value = 1;
    dominant.vehicles.eletrico.energy_price.value = 0.0001;
    dominant.vehicles.eletrico.maintenance_cost_per_km.value = 0;
    const td = calculateTcoTornado(dominant, 'eletrico');
    const dieselBe = td.breakEvens.find((b) => b.id === 'dieselPrice');
    expect(dieselBe?.breakEvenInput).toBeNull();
    expect(dieselBe?.alternativeWinsWhen).toBeNull();
  });

  it('scales by fleet size and falls back to 1 on invalid values', () => {
    const params = cloneParams();
    const one = calculateTcoTornado(params, 'biometano', 1);
    const four = calculateTcoTornado(params, 'biometano', 4);
    expect(four.baseGap).toBeCloseTo(one.baseGap * 4, 4);
    expect(four.drivers[0].span).toBeCloseTo(one.drivers[0].span * 4, 4);
    // Break-even inputs do not depend on fleet size
    expect(four.breakEvens[0].breakEvenInput).toBeCloseTo(
      one.breakEvens[0].breakEvenInput ?? NaN,
      6
    );
    expect(calculateTcoTornado(params, 'biometano', 0).fleetSize).toBe(1);
  });
});

describe('computeEnergyBreakEvenPrices — break-even energy price ceiling vs Diesel', () => {
  it('returns canonical fuel keys and plugs back into simulate() with |tco(alt) - tco(diesel)| < R$ 1', () => {
    const params = cloneParams();
    const all = computeEnergyBreakEvenPrices(params, 1);

    expect(Object.keys(all)).toEqual(['gnv', 'biometano', 'eletrico']);

    for (const alt of COMPARABLE_ALTERNATIVE_IDS) {
      const item = all[alt];
      const single = computeEnergyBreakEvenPrice(params, alt, 1);
      expect(item).toEqual(single);

      const tornadoEnergy = calculateTcoTornado(params, alt, 1).breakEvens.find(
        (b) => b.id === 'altEnergyPrice'
      );
      expect(item.breakEvenPrice).not.toBeNull();
      expect(item.breakEvenPrice!).toBeCloseTo(tornadoEnergy?.breakEvenInput ?? NaN, 6);

      const reSim = cloneParams();
      reSim.vehicles[alt].energy_price.value = item.breakEvenPrice!;
      const res = simulate(reSim, 1);
      expect(Math.abs(res[alt].tco - res.diesel.tco)).toBeLessThan(1);
    }
  });

  it('respects charging_efficiency, biomethane LHV ratio, residual_value_ratio, and fleet infrastructure dilution', () => {
    const params = cloneParams();
    params.vehicles.eletrico.charging_efficiency!.value = 0.8;
    params.vehicles.biometano.energy_density!.value = 34.0;
    params.vehicles.gnv.residual_value_ratio.value = 0.45;
    params.vehicles.gnv.infrastructure_capex_base = {
      value: 200_000,
      unit: 'R$',
      source_id: 'I18',
      badge: 'Ilustrativa',
      notes: 'Infraestrutura base',
    };

    const singleFleet = computeEnergyBreakEvenPrices(params, 1);
    const largeFleet = computeEnergyBreakEvenPrices(params, 20);

    // Diluting R$ 200k across 20 trucks raises GNV's affordable break-even energy price
    expect(singleFleet.gnv.breakEvenPrice).not.toBeNull();
    expect(largeFleet.gnv.breakEvenPrice).not.toBeNull();
    expect(largeFleet.gnv.breakEvenPrice!).toBeGreaterThan(
      singleFleet.gnv.breakEvenPrice!
    );

    for (const fleetSize of [1, 20]) {
      const beMap = fleetSize === 1 ? singleFleet : largeFleet;
      for (const alt of COMPARABLE_ALTERNATIVE_IDS) {
        const be = beMap[alt];
        expect(be.breakEvenPrice).not.toBeNull();
        const check = cloneParams();
        check.vehicles.eletrico.charging_efficiency!.value = 0.8;
        check.vehicles.biometano.energy_density!.value = 34.0;
        check.vehicles.gnv.residual_value_ratio.value = 0.45;
        check.vehicles.gnv.infrastructure_capex_base =
          params.vehicles.gnv.infrastructure_capex_base;
        check.vehicles[alt].energy_price.value = be.breakEvenPrice!;
        const res = simulate(check, fleetSize);
        expect(Math.abs(res[alt].tco - res.diesel.tco)).toBeLessThan(1);
      }
    }

    // Heavy garage CAPEX (R$ 1.2M) is unreachable for 1 truck, but viable at 20 trucks
    const garageParams = cloneParams();
    garageParams.vehicles.gnv.infrastructure_capex_base = {
      value: 1_200_000,
      unit: 'R$',
      source_id: 'I18',
      badge: 'Ilustrativa',
      notes: 'Compressor base TG6',
    };
    const garageOne = computeEnergyBreakEvenPrice(garageParams, 'gnv', 1);
    const garageTwenty = computeEnergyBreakEvenPrice(garageParams, 'gnv', 20);
    expect(garageOne.status).toBe('unreachable_positive');
    expect(garageOne.breakEvenPrice).toBeNull();
    expect(garageTwenty.breakEvenPrice).not.toBeNull();
    expect(garageTwenty.breakEvenPrice!).toBeGreaterThan(0);

    // Two-part BEV depot CAPEX (I_unit + I_base / N) reconciles exactly with simulate()
    const twoPartBev = cloneParams();
    twoPartBev.vehicles.eletrico.infrastructure_capex_per_vehicle!.value = 350_000;
    twoPartBev.vehicles.eletrico.infrastructure_capex_base!.value = 25_000_000;
    const bevBreakEven = computeEnergyBreakEvenPrice(twoPartBev, 'eletrico', 100);
    expect(bevBreakEven.breakEvenPrice).not.toBeNull();
    const checkBev = structuredClone(twoPartBev);
    checkBev.vehicles.eletrico.energy_price.value = bevBreakEven.breakEvenPrice!;
    const checkRes = simulate(checkBev, 100);
    expect(Math.abs(checkRes.eletrico.tco - checkRes.diesel.tco)).toBeLessThan(1);
  });

  it('classifies already_cheaper, needs_discount, and unreachable_positive accurately', () => {
    // already_cheaper: cheap electricity
    const cheapBev = cloneParams();
    cheapBev.vehicles.eletrico.energy_price.value = 0.3;
    const beCheap = computeEnergyBreakEvenPrice(cheapBev, 'eletrico', 1);
    expect(beCheap.status).toBe('already_cheaper');
    expect(beCheap.breakEvenPrice).toBeGreaterThan(0.3);
    expect(beCheap.relativeMargin).toBeGreaterThan(0);

    // needs_discount: expensive GNV (still positive break-even)
    const priceyGnv = cloneParams();
    priceyGnv.vehicles.gnv.energy_price.value = 9.0;
    const bePricey = computeEnergyBreakEvenPrice(priceyGnv, 'gnv', 1);
    expect(bePricey.status).toBe('needs_discount');
    expect(bePricey.breakEvenPrice).not.toBeNull();
    expect(bePricey.breakEvenPrice!).toBeLessThan(9.0);
    expect(bePricey.relativeMargin).toBeLessThan(0);

    // unreachable_positive: CAPEX gap exceeds Diesel total TCO even at free energy
    const unreachable = cloneParams();
    unreachable.vehicles.eletrico.vehicle_purchase_price.value = 6_000_000;
    const beUnreachable = computeEnergyBreakEvenPrice(unreachable, 'eletrico', 1);
    expect(beUnreachable.status).toBe('unreachable_positive');
    expect(beUnreachable.breakEvenPrice).toBeNull();
    expect(beUnreachable.rawBreakEvenPrice).not.toBeNull();
    expect(beUnreachable.rawBreakEvenPrice!).toBeLessThanOrEqual(0);
    expect(beUnreachable.relativeMargin).toBeNull();
  });

  it('handles discount_rate = 0 and currentPrice = 0 without NaN or division errors', () => {
    const params = cloneParams();
    params.general.discount_rate.value = 0;
    params.vehicles.eletrico.energy_price.value = 0;

    const beMap = computeEnergyBreakEvenPrices(params, 1);
    for (const alt of COMPARABLE_ALTERNATIVE_IDS) {
      const be = beMap[alt];
      expect(be.breakEvenPrice).not.toBeNull();
      const check = cloneParams();
      check.general.discount_rate.value = 0;
      check.vehicles[alt].energy_price.value = be.breakEvenPrice!;
      const res = simulate(check, 1);
      expect(Math.abs(res[alt].tco - res.diesel.tco)).toBeLessThan(1);
    }
    expect(beMap.eletrico.status).toBe('already_cheaper');
    expect(beMap.eletrico.relativeMargin).toBeNull();
  });
});
