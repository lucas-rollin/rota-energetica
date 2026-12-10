import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import defaultParametersJson from '../../../../data/parameters.json';
import { FleetImpactBanner } from '../../components/simulator/FleetImpactBanner';
import { ResultCards } from '../../components/simulator/ResultCards';
import type { SimulationParameters } from '../types/parameters';
import { calculateFleetImpactSummary } from './banner';
import { simulate } from './simulator';

const defaultParams = defaultParametersJson as unknown as SimulationParameters;

describe('calculateFleetImpactSummary and simulator banners', () => {
  it('picks lowest-TCO alternative under default params and scales linearly with fleet size', () => {
    const results = simulate(defaultParams);
    const horizonYears = Math.round(defaultParams.general.horizon_years.value);
    const summary = calculateFleetImpactSummary(results, 1, horizonYears);

    expect(summary.bestAlt?.id).toBe('gnv');
    expect(summary.maxSavings).toBeGreaterThan(0);
    expect(summary.co2AbatedTon).toBeLessThan(0);
    expect(summary.annualOpexSavings).toBeGreaterThan(0);

    const scaled = calculateFleetImpactSummary(results, 10, horizonYears);
    expect(scaled.maxSavings).toBeCloseTo(summary.maxSavings * 10, 6);
    expect(scaled.co2AbatedTon).toBeCloseTo(summary.co2AbatedTon * 10, 6);
    expect(scaled.annualOpexSavings).toBeCloseTo(summary.annualOpexSavings * 10, 6);
  });

  it('reports positive co2AbatedTon and renders "CO₂ evitado (WtW)" when Biomethane wins TCO', () => {
    const bioWinsParams = structuredClone(defaultParams);
    bioWinsParams.vehicles.biometano.energy_price.value = 3.2;

    const results = simulate(bioWinsParams);
    const horizonYears = Math.round(bioWinsParams.general.horizon_years.value);
    const summary = calculateFleetImpactSummary(results, 1, horizonYears);

    expect(summary.bestAlt?.id).toBe('biometano');
    expect(summary.maxSavings).toBeGreaterThan(0);
    expect(summary.co2AbatedTon).toBeGreaterThan(0);
    expect(summary.annualOpexSavings).toBeGreaterThan(0);

    const html = renderToStaticMarkup(
      React.createElement(FleetImpactBanner, {
        results,
        params: bioWinsParams,
        fleetSize: 1,
      })
    );
    expect(html).toContain('CO₂ evitado (WtW)');
    expect(html).not.toContain('CO₂ adicional (WtW)');
  });

  it('reports negative co2AbatedTon and renders "CO₂ adicional (WtW)" when GNV wins TCO', () => {
    const gnvWinsParams = structuredClone(defaultParams);
    gnvWinsParams.vehicles.diesel.energy_price.value = 8.5;
    gnvWinsParams.vehicles.biometano.energy_price.value = 9.0;
    gnvWinsParams.vehicles.eletrico.energy_price.value = 3.2;
    gnvWinsParams.vehicles.gnv.energy_price.value = 1.8;
    gnvWinsParams.vehicles.gnv.vehicle_purchase_price.value = 780000;

    const results = simulate(gnvWinsParams);
    const horizonYears = Math.round(gnvWinsParams.general.horizon_years.value);
    const summary = calculateFleetImpactSummary(results, 5, horizonYears);

    expect(summary.bestAlt?.id).toBe('gnv');
    expect(summary.maxSavings).toBeGreaterThan(0);
    expect(summary.co2AbatedTon).toBeLessThan(0);

    const html = renderToStaticMarkup(
      React.createElement(FleetImpactBanner, {
        results,
        params: gnvWinsParams,
        fleetSize: 5,
      })
    );
    expect(html).toContain('CO₂ adicional (WtW)');
    expect(html).not.toContain('CO₂ evitado (WtW)');
  });

  it('returns no alternative savings when Diesel keeps the lowest TCO', () => {
    const dieselWinsParams = structuredClone(defaultParams);
    dieselWinsParams.vehicles.diesel.energy_price.value = 3.5;
    dieselWinsParams.vehicles.biometano.energy_price.value = 8.5;
    dieselWinsParams.vehicles.gnv.energy_price.value = 8.5;
    dieselWinsParams.vehicles.eletrico.energy_price.value = 2.8;

    const results = simulate(dieselWinsParams);
    const summary = calculateFleetImpactSummary(results, 1, 5);

    expect(summary.bestAlt).toBeNull();
    expect(summary.maxSavings).toBe(0);
  });

  it('names Diesel after the active biodiesel blend instead of a fixed B15', () => {
    const dieselWinsParams = structuredClone(defaultParams);
    dieselWinsParams.vehicles.diesel.energy_price.value = 3.5;
    dieselWinsParams.vehicles.biometano.energy_price.value = 8.5;
    dieselWinsParams.vehicles.gnv.energy_price.value = 8.5;
    dieselWinsParams.vehicles.eletrico.energy_price.value = 2.8;
    dieselWinsParams.general.biodiesel_blend.value = 0.2;

    const html = renderToStaticMarkup(
      React.createElement(FleetImpactBanner, {
        results: simulate(dieselWinsParams),
        params: dieselWinsParams,
        fleetSize: 1,
      })
    );
    expect(html).toContain('Diesel B20 mantém o menor TCO');
    expect(html).not.toContain('B15');
  });

  it('renders only "Menor TCO" beside the winning powertrain and omits "Menor Emissão WtW"', () => {
    const elecWinsBothParams = structuredClone(defaultParams);
    elecWinsBothParams.vehicles.eletrico.energy_price.value = 0.25;
    elecWinsBothParams.vehicles.eletrico.vehicle_purchase_price.value = 900000;

    const results = simulate(elecWinsBothParams);
    const html = renderToStaticMarkup(
      React.createElement(ResultCards, {
        results,
        dieselPurchasePrice:
          elecWinsBothParams.vehicles.diesel.vehicle_purchase_price.value,
        vehiclePurchasePrices: {
          diesel: elecWinsBothParams.vehicles.diesel.vehicle_purchase_price.value,
          gnv: elecWinsBothParams.vehicles.gnv.vehicle_purchase_price.value,
          biometano: elecWinsBothParams.vehicles.biometano.vehicle_purchase_price.value,
          eletrico: elecWinsBothParams.vehicles.eletrico.vehicle_purchase_price.value,
        },
      })
    );

    expect(html).toContain('Menor TCO');
    expect(html).not.toContain('Menor Emissão WtW');
  });
});
