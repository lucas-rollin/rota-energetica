import { describe, expect, it } from 'vitest';
import { simulate } from '../../lib/calc';
import { DEFAULT_PARAMETERS, resolveSegmentParameters } from '../../lib/data/parameters';
import { FUEL_ORDER } from '../../lib/theme/fuels';
import { buildTcoCalculationBreakdown } from './tcoCalculationModel';

describe('buildTcoCalculationBreakdown', () => {
  it('reconciles year-by-year PV ledger totals exactly with ScenarioResult.tco for every fuel', () => {
    const results = simulate(DEFAULT_PARAMETERS, 1);

    for (const alt of FUEL_ORDER) {
      const breakdown = buildTcoCalculationBreakdown(
        DEFAULT_PARAMETERS,
        results[alt],
        alt,
        1
      );

      expect(breakdown.ledgerRows).toHaveLength(breakdown.horizonYears + 2);
      expect(breakdown.ledgerTotals.presentValue).toBeCloseTo(results[alt].tco, 4);
      expect(
        breakdown.ledgerRows[breakdown.ledgerRows.length - 1].cumulativePv
      ).toBeCloseTo(results[alt].tco, 4);
      expect(breakdown.netInvestment + breakdown.pvOperational).toBeCloseTo(
        results[alt].tco,
        4
      );
      expect(breakdown.tcoPerVehicle / breakdown.levelizedKm).toBeCloseTo(
        results[alt].levelizedCostPerKm,
        6
      );
    }
  });

  it('surfaces fuel-specific derivations (ARLA for diesel, LHV ratio for biometano, charging efficiency for eletrico)', () => {
    const results = simulate(DEFAULT_PARAMETERS, 1);

    const diesel = buildTcoCalculationBreakdown(
      DEFAULT_PARAMETERS,
      results.diesel,
      'diesel',
      1
    );
    expect(diesel.arla).toBeDefined();
    expect(diesel.arla?.costPerKm).toBeGreaterThan(0);
    expect(diesel.biomethaneDerivation).toBeUndefined();
    expect(diesel.chargingEfficiency).toBeUndefined();

    const bio = buildTcoCalculationBreakdown(
      DEFAULT_PARAMETERS,
      results.biometano,
      'biometano',
      1
    );
    expect(bio.biomethaneDerivation).toBeDefined();
    expect(bio.rawConsumption).toBeCloseTo(
      bio.biomethaneDerivation!.gnvConsumption *
        (bio.biomethaneDerivation!.bioLhv / bio.biomethaneDerivation!.gnvLhv),
      6
    );
    expect(bio.arla).toBeUndefined();

    const bev = buildTcoCalculationBreakdown(
      DEFAULT_PARAMETERS,
      results.eletrico,
      'eletrico',
      1
    );
    expect(bev.chargingEfficiency).toBeCloseTo(0.9, 6);
    expect(bev.effectiveConsumption).toBeCloseTo(
      bev.rawConsumption * bev.chargingEfficiency!,
      6
    );
  });

  it('handles zero discount rate and fleet infrastructure allocation cleanly', () => {
    const params = structuredClone(DEFAULT_PARAMETERS);
    params.general.discount_rate.value = 0;
    params.general.horizon_years.value = 6;
    params.vehicles.gnv.infrastructure_capex_base = {
      value: 1_200_000,
      unit: 'R$',
      source_id: 'I18',
      badge: 'Ilustrativa',
      notes: 'Compressor de garagem',
    };

    const fleetSize = 20;
    const results = simulate(params, fleetSize);
    const gnv = buildTcoCalculationBreakdown(params, results.gnv, 'gnv', fleetSize);

    expect(gnv.pvifa).toBe(6);
    expect(gnv.residualDiscountFactor).toBe(1);
    expect(gnv.infrastructureCapexPerVehicle).toBe(60_000);
    expect(gnv.ledgerRows[0].label).toContain('Infra/un');
    expect(gnv.ledgerRows[0].nominalFlow).toBe(
      gnv.vehiclePurchasePrice + gnv.infrastructureCapexPerVehicle
    );
    expect(gnv.ledgerTotals.presentValue).toBeCloseTo(results.gnv.tco, 4);
    expect(gnv.ledgerTotals.nominalFlow).toBeCloseTo(results.gnv.tco, 4);
    expect(gnv.tcoFleet).toBeCloseTo(results.gnv.tco * fleetSize, 4);
  });

  it('adds a reconciled payload capacity ledger row when weight-limited mode is enabled', () => {
    const results = simulate(DEFAULT_PARAMETERS, 1, {
      enabled: true,
      dieselPayloadKg: 30_000,
    });
    const bev = buildTcoCalculationBreakdown(
      DEFAULT_PARAMETERS,
      results.eletrico,
      'eletrico',
      1
    );

    const payloadRow = bev.ledgerRows.find((r) => r.kind === 'payload');
    expect(payloadRow).toBeDefined();
    expect(payloadRow?.presentValue).toBeGreaterThan(0);
    expect(bev.ledgerTotals.presentValue).toBeCloseTo(results.eletrico.tco, 4);
    expect(bev.ledgerRows[bev.ledgerRows.length - 1].cumulativePv).toBeCloseTo(
      results.eletrico.tco,
      4
    );
  });

  it('reconciles 10-year urban bus breakdown across all powertrains without freight payload rows', () => {
    const busParams = resolveSegmentParameters(DEFAULT_PARAMETERS, 'bus');
    const results = simulate(busParams, 1);

    for (const alt of FUEL_ORDER) {
      const breakdown = buildTcoCalculationBreakdown(busParams, results[alt], alt, 1);
      expect(breakdown.horizonYears).toBe(10);
      expect(breakdown.ledgerRows).toHaveLength(12); // capex + 10 opex + residual
      expect(breakdown.ledgerRows.some((r) => r.kind === 'payload')).toBe(false);
      expect(breakdown.ledgerTotals.presentValue).toBeCloseTo(results[alt].tco, 4);
    }
  });

  it('splits I_unit and I_base / N cleanly and flags unpriced HV electric depots', () => {
    const busParams = resolveSegmentParameters(DEFAULT_PARAMETERS, 'bus');
    const unpricedHvResults = simulate(busParams, 120);
    const unpricedBev = buildTcoCalculationBreakdown(
      busParams,
      unpricedHvResults.eletrico,
      'eletrico',
      120
    );
    expect(unpricedBev.depotPower?.gridTier).toBe('hv_required');
    expect(unpricedBev.depotPower?.isHvUnpriced).toBe(true);

    const partialMvParams = structuredClone(busParams);
    partialMvParams.vehicles.eletrico.infrastructure_capex_per_vehicle!.value = 615_000;
    partialMvParams.vehicles.eletrico.infrastructure_capex_base!.value = 0;
    const partialMvResults = simulate(partialMvParams, 120);
    const partialMvBev = buildTcoCalculationBreakdown(
      partialMvParams,
      partialMvResults.eletrico,
      'eletrico',
      120
    );
    // MV bays alone at 5.94 MW must still flag missing HV fixed substation
    expect(partialMvBev.depotPower?.isHvUnpriced).toBe(true);
    expect(partialMvBev.depotPower?.isHvMissingOnlyFixedSubstation).toBe(true);

    const pricedParams = structuredClone(busParams);
    pricedParams.vehicles.eletrico.infrastructure_capex_per_vehicle!.value = 615_000;
    pricedParams.vehicles.eletrico.infrastructure_capex_base!.value = 36_000_000;
    const pricedResults = simulate(pricedParams, 120);
    const pricedBev = buildTcoCalculationBreakdown(
      pricedParams,
      pricedResults.eletrico,
      'eletrico',
      120
    );
    expect(pricedBev.infrastructureCapexUnit).toBe(615_000);
    expect(pricedBev.infrastructureCapexFixedPerVehicle).toBe(300_000);
    expect(pricedBev.infrastructureCapexPerVehicle).toBe(915_000);
    expect(pricedBev.depotPower?.isHvUnpriced).toBe(false);
    expect(pricedBev.ledgerTotals.presentValue).toBeCloseTo(
      pricedResults.eletrico.tco,
      4
    );
  });
});
