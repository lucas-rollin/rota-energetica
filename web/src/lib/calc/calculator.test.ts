import { describe, it, expect } from 'vitest';
import defaultParametersJson from '../../../../data/parameters.json';
import goldenVectorsJson from '../../../../data/golden_vectors.json';
import { resolveSegmentParameters } from '../data/parameters';
import type { SimulationParameters } from '../types/parameters';
import {
  calculateAnnuityDiscountFactor,
  calculateDelta,
  calculateDepotPower,
  calculateDieselBBlendEnergyShares,
  calculateDieselBBlendIntensity,
  calculateDieselPaybackCrossovers,
  calculateEmissions,
  calculateOperationalCost,
  calculateTco,
  calculateTcoTornado,
  calculateYearlyCumulativeCosts,
  computeEnergyBreakEvenPrice,
  DEFAULT_DIESEL_PAYLOAD_KG,
  getParameterWarnings,
  resolveBiomethaneConsumption,
  simulate,
  simulateResidualSensitivity,
  validateSimulationParameters,
} from './index';

const defaultParams = defaultParametersJson as unknown as SimulationParameters;

describe('Calculator Engine Unit Tests', () => {
  describe('cost.ts', () => {
    it('calculates operational cost for diesel including ARLA 32 / DEF', () => {
      const res = calculateOperationalCost({
        energyPrice: 6.11,
        consumption: 2.5,
        maintenanceCostPerKm: 0.85,
        annualDistanceKm: 120000,
        arlaPrice: 3.5,
        arlaConsumptionRatio: 0.05,
        isDiesel: true,
      });

      // C_energy = 6.11 / 2.5 = 2.444
      expect(res.energyCostPerKm).toBeCloseTo(2.444, 4);
      // C_arla = (0.05 * 3.5) / 2.5 = 0.175 / 2.5 = 0.070
      expect(res.arlaCostPerKm).toBeCloseTo(0.07, 4);
      expect(res.maintenanceCostPerKm).toBe(0.85);
      // C_operational = 2.444 + 0.07 + 0.85 = 3.364
      expect(res.operationalCostPerKm).toBeCloseTo(3.364, 4);
      // Annual cost = 3.364 * 120000 = 403680
      expect(res.annualOperationalCost).toBeCloseTo(403680, 1);
    });

    it('calculates operational cost for electric applying charging efficiency', () => {
      const res = calculateOperationalCost({
        energyPrice: 0.82,
        consumption: 0.8,
        maintenanceCostPerKm: 0.5,
        annualDistanceKm: 120000,
        chargingEfficiency: 0.9,
      });

      // C_grid = 0.8 * 0.9 = 0.72 km/kWh
      expect(res.effectiveConsumption).toBeCloseTo(0.72, 4);
      // C_energy = 0.82 / 0.72 = 1.138888...
      expect(res.energyCostPerKm).toBeCloseTo(1.1389, 4);
      expect(res.arlaCostPerKm).toBe(0);
      expect(res.operationalCostPerKm).toBeCloseTo(1.138888 + 0.5, 4);
    });

    it('throws on non-positive consumption or efficiency', () => {
      expect(() =>
        calculateOperationalCost({
          energyPrice: 5,
          consumption: 0,
          maintenanceCostPerKm: 0.5,
          annualDistanceKm: 100000,
        })
      ).toThrow(/Consumption efficiency must be positive/);

      expect(() =>
        calculateOperationalCost({
          energyPrice: 5,
          consumption: 2,
          maintenanceCostPerKm: 0.5,
          annualDistanceKm: 100000,
          chargingEfficiency: -0.1,
        })
      ).toThrow(/Charging efficiency must be positive/);
    });
  });

  describe('tco.ts', () => {
    it('computes annuity discount factor with r > 0 and handles r = 0 cleanly', () => {
      // r = 0.1, h = 5 => (1 - 1.1^-5) / 0.1 = 3.7907867...
      const pvifa = calculateAnnuityDiscountFactor(0.1, 5);
      expect(pvifa).toBeCloseTo(3.79079, 4);

      // Edge case: r = 0 => pvifa = h
      const pvifaZero = calculateAnnuityDiscountFactor(0, 5);
      expect(pvifaZero).toBe(5);
    });

    it('satisfies TCO decomposition invariant and levelized km identity', () => {
      const res = calculateTco({
        vehiclePurchasePrice: 850000,
        residualValueRatio: 0.5,
        annualDistanceKm: 120000,
        horizonYears: 5,
        discountRate: 0.1,
        energyCostPerKm: 2.444,
        arlaCostPerKm: 0.07,
        maintenanceCostPerKm: 0.85,
      });

      const b = res.tcoBreakdown;
      // Invariant 1: netInvestment = V0 - pvResidual
      expect(b.netInvestment).toBeCloseTo(b.vehiclePurchasePrice - b.pvResidual, 6);
      // Invariant 2: pvOperational = pvEnergy + pvArla + pvMaintenance
      expect(b.pvOperational).toBeCloseTo(b.pvEnergy + b.pvArla + b.pvMaintenance, 6);
      // Invariant 3: TCO = netInvestment + pvOperational = V0 + pvOperational - pvResidual
      expect(res.tco).toBeCloseTo(b.netInvestment + b.pvOperational, 6);
      expect(res.tco).toBeCloseTo(
        b.vehiclePurchasePrice + b.pvOperational - b.pvResidual,
        6
      );
      // Invariant 4: levelizedCostPerKm = TCO / levelizedKm
      expect(res.levelizedCostPerKm).toBeCloseTo(res.tco / res.levelizedKm, 6);
    });
  });

  describe('emissions.ts', () => {
    it('calculates energy-weighted diesel blend intensity for B15 using BEN/EPE PCIs', () => {
      // BEN/EPE: Diesel A = 35.50 MJ/L, Biodiesel B100 = 33.14 MJ/L
      // B15 blended PCI = 0.85 * 35.50 + 0.15 * 33.14 = 35.146 MJ/L
      // Biodiesel energy share = (0.15 * 33.14) / 35.146 = 0.14143857...
      const shares = calculateDieselBBlendEnergyShares(0.15);
      expect(shares.blendedLhvMjPerL).toBeCloseTo(35.146, 3);
      expect(shares.biodieselEnergyShare).toBeCloseTo(0.141439, 5);
      expect(shares.fossilEnergyShare + shares.biodieselEnergyShare).toBeCloseTo(1, 10);

      // Energy-weighted CI with MOVER/RenovaCalc factors (86.50 fossil, 28.40 biodiesel):
      // 0.8585614 * 86.50 + 0.1414386 * 28.40 = 78.2824 gCO2eq/MJ
      const blend = calculateDieselBBlendIntensity(0.15, 86.5, 28.4);
      expect(blend).toBeCloseTo(78.2824, 3);
    });
  });

  describe('simulator.ts - full simulation with defaults & edge cases', () => {
    it('runs simulation with real parameters.json defaults cleanly', () => {
      const results = simulate(defaultParams);

      expect(Object.keys(results)).toEqual(['diesel', 'gnv', 'biometano', 'eletrico']);

      const diesel = results.diesel;
      const gnv = results.gnv;
      const biometano = results.biometano;
      const eletrico = results.eletrico;

      // Base deltas for diesel must be 0
      expect(diesel.deltas?.operationalCostPerKm.diff).toBe(0);
      expect(diesel.deltas?.operationalCostPerKm.pct).toBe(0);
      expect(diesel.deltas?.tco.diff).toBe(0);

      // Operational cost ordering in baseline: Eletrico < GNV < Biometano < Diesel
      expect(eletrico.operationalCostPerKm).toBeLessThan(diesel.operationalCostPerKm);
      expect(gnv.operationalCostPerKm).toBeLessThan(diesel.operationalCostPerKm);

      // Emissions ordering: Biometano & Eletrico significantly lower than Diesel B
      expect(biometano.emissionsGPerKm).toBeLessThan(diesel.emissionsGPerKm);
      expect(eletrico.emissionsGPerKm).toBeLessThan(diesel.emissionsGPerKm);
    });

    it('invariants: higher energy price strictly increases TCO', () => {
      const baseResults = simulate(defaultParams);

      const modifiedParams: SimulationParameters = JSON.parse(
        JSON.stringify(defaultParams)
      );
      modifiedParams.vehicles.diesel.energy_price.value += 0.5;

      const modifiedResults = simulate(modifiedParams);
      expect(modifiedResults.diesel.tco).toBeGreaterThan(baseResults.diesel.tco);
      expect(modifiedResults.diesel.operationalCostPerKm).toBeGreaterThan(
        baseResults.diesel.operationalCostPerKm
      );
    });

    it('invariants: TCO with r = 0 equals simple sum of cashflows', () => {
      // Custom check with calculateTco directly for r=0
      const resZero = calculateTco({
        vehiclePurchasePrice: 850000,
        residualValueRatio: 0.5,
        annualDistanceKm: 120000,
        horizonYears: 5,
        discountRate: 0,
        energyCostPerKm: 2.444,
        arlaCostPerKm: 0.07,
        maintenanceCostPerKm: 0.85,
      });

      const simpleSum = 850000 + 5 * (120000 * (2.444 + 0.07 + 0.85)) - 0.5 * 850000;
      expect(resZero.tco).toBeCloseTo(simpleSum, 4);
      expect(resZero.levelizedKm).toBe(5 * 120000);
    });

    it('generates mild warnings on parameters outside min/max bounds without breaking simulation', () => {
      const invalidParams: SimulationParameters = JSON.parse(
        JSON.stringify(defaultParams)
      );
      invalidParams.general.discount_rate.value = 0.99; // max is 0.20
      invalidParams.vehicles.diesel.energy_price.value = 12.0; // max is 9.00

      const warnings = getParameterWarnings(invalidParams);
      expect(warnings.length).toBe(2);
      expect(warnings.some((w) => w.includes('Taxa de desconto'))).toBe(true);
      expect(warnings.some((w) => w.includes('Preço do combustível (Diesel B)'))).toBe(
        true
      );

      // Simulation continues to calculate smoothly without disrupting charts
      const results = simulate(invalidParams);
      expect(results.diesel).toBeDefined();
      expect(results.diesel.tco).toBeGreaterThan(0);
    });

    it('rejects non-finite numerical parameters', () => {
      const nanParams: SimulationParameters = JSON.parse(JSON.stringify(defaultParams));
      nanParams.general.discount_rate.value = NaN;

      expect(() => simulate(nanParams)).toThrow(/must be a finite number/);
    });

    it('rejects ratios outside their physical range even in non-strict mode', () => {
      const percentBlend = structuredClone(defaultParams);
      percentBlend.general.biodiesel_blend.value = 15; // 15 typed instead of 0.15
      expect(() => simulate(percentBlend)).toThrow(/biodiesel_blend' must be a fraction/);

      const percentEta = structuredClone(defaultParams);
      percentEta.vehicles.eletrico.charging_efficiency!.value = 90;
      expect(() => simulate(percentEta)).toThrow(
        /charging_efficiency' must be a fraction/
      );

      const zeroEta = structuredClone(defaultParams);
      zeroEta.vehicles.eletrico.charging_efficiency!.value = 0;
      expect(() => validateSimulationParameters(zeroEta)).toThrow(/\(0, 1\]/);

      const negativeResidual = structuredClone(defaultParams);
      negativeResidual.vehicles.gnv.residual_value_ratio.value = -0.1;
      expect(() => simulate(negativeResidual)).toThrow(
        /residual_value_ratio' must be a fraction/
      );
    });

    it('records payload penalties relative to Diesel B baseline with identical gas-truck tare for GNV and Biometano', () => {
      const defaultRes = simulate(defaultParams);

      expect(defaultRes.diesel.payloadPenaltyKg).toBe(0);
      expect(defaultRes.gnv.payloadPenaltyKg).toBe(0);
      expect(defaultRes.biometano.payloadPenaltyKg).toBe(defaultRes.gnv.payloadPenaltyKg);
      expect(defaultRes.eletrico.payloadPenaltyKg).toBe(-1400);
    });

    it('computes Low / Base / High residual value scenarios per Methodology §4.4', () => {
      const band = simulateResidualSensitivity(defaultParams);

      for (const alt of ['diesel', 'gnv', 'biometano', 'eletrico'] as const) {
        // Higher residual value lowers net TCO; lower residual raises net TCO
        expect(band.high[alt].tco).toBeLessThan(band.base[alt].tco);
        expect(band.base[alt].tco).toBeLessThan(band.low[alt].tco);
      }
    });

    it('enforces strict bounds validation and collects below/above warnings', () => {
      const belowParams: SimulationParameters = structuredClone(defaultParams);
      belowParams.general.horizon_years.value = -1;
      expect(() => validateSimulationParameters(belowParams, true)).toThrow(
        /below minimum allowed bound/
      );

      const aboveParams: SimulationParameters = structuredClone(defaultParams);
      aboveParams.vehicles.eletrico.consumption!.value = 999;
      expect(() => validateSimulationParameters(aboveParams, true)).toThrow(
        /above maximum allowed bound/
      );

      const nonIntHorizon: SimulationParameters = structuredClone(defaultParams);
      nonIntHorizon.general.horizon_years.value = 3.5;
      expect(() => validateSimulationParameters(nonIntHorizon, true)).toThrow(
        /must be a positive integer/
      );

      const multiWarn: SimulationParameters = structuredClone(defaultParams);
      multiWarn.general.annual_distance_km.value = 100; // below min
      multiWarn.general.horizon_years.value = 100; // above max
      multiWarn.general.discount_rate.value = 0.0001; // below min
      multiWarn.general.biodiesel_blend.value = 0.99; // above max
      multiWarn.general.arla_price.value = 100; // above max
      multiWarn.vehicles.diesel.energy_price.value = 0.1; // below min
      multiWarn.vehicles.gnv.consumption!.value = 99; // above max
      multiWarn.vehicles.biometano.vehicle_purchase_price.value = 9_999_999; // above max
      multiWarn.vehicles.eletrico.maintenance_cost_per_km.value = 99; // above max
      multiWarn.vehicles.gnv.residual_value_ratio.value = 0.95; // above max
      const warnings = getParameterWarnings(multiWarn);
      expect(warnings.some((w) => w.includes('Distância anual'))).toBe(true);
      expect(warnings.some((w) => w.includes('Horizonte temporal'))).toBe(true);
      expect(warnings.some((w) => w.includes('Taxa de desconto'))).toBe(true);
      expect(warnings.some((w) => w.includes('Mandato de biodiesel'))).toBe(true);
      expect(warnings.some((w) => w.includes('Preço do ARLA 32'))).toBe(true);
      expect(warnings.some((w) => w.includes('Preço do combustível (Diesel B)'))).toBe(
        true
      );
      expect(warnings.some((w) => w.includes('Consumo (GNV)'))).toBe(true);
      expect(warnings.some((w) => w.includes('Preço de aquisição (Biometano)'))).toBe(
        true
      );
      expect(warnings.some((w) => w.includes('Custo de manutenção (Elétrico)'))).toBe(
        true
      );
      expect(warnings.some((w) => w.includes('Valor residual (GNV)'))).toBe(true);

      expect(calculateDelta(5, 0)).toEqual({ diff: 5, pct: 0 });
    });

    it('matches shared golden test vectors for baseline 5y and 6y payback crossover', () => {
      const case5 = goldenVectorsJson.baseline_5y;
      const inp = case5.inputs;
      const exp = case5.expected;

      const goldenParams: SimulationParameters = structuredClone(defaultParams);
      // Explicitly zero depot infrastructure CAPEX so vehicle-only golden vectors stay
      // decoupled from any future changes in data/parameters.json defaults.
      for (const alt of ['diesel', 'gnv', 'biometano', 'eletrico'] as const) {
        if (goldenParams.vehicles[alt].infrastructure_capex_base) {
          goldenParams.vehicles[alt].infrastructure_capex_base!.value = 0;
        }
        if (goldenParams.vehicles[alt].infrastructure_capex_per_vehicle) {
          goldenParams.vehicles[alt].infrastructure_capex_per_vehicle!.value = 0;
        }
      }
      goldenParams.general.annual_distance_km.value = inp.annual_distance_km;
      goldenParams.general.horizon_years.value = inp.horizon_years;
      goldenParams.general.discount_rate.value = inp.discount_rate;
      goldenParams.general.biodiesel_blend.value = inp.biodiesel_blend;
      goldenParams.general.diesel_fossil_carbon_intensity.value =
        inp.diesel_fossil_carbon_intensity;
      goldenParams.general.biodiesel_carbon_intensity.value =
        inp.biodiesel_carbon_intensity;
      goldenParams.general.arla_price.value = inp.arla_price;

      goldenParams.vehicles.diesel.energy_price.value = inp.diesel.energy_price;
      goldenParams.vehicles.diesel.consumption!.value = inp.diesel.consumption;
      goldenParams.vehicles.diesel.vehicle_purchase_price.value =
        inp.diesel.vehicle_purchase_price;
      goldenParams.vehicles.diesel.maintenance_cost_per_km.value =
        inp.diesel.maintenance_cost_per_km;
      goldenParams.vehicles.diesel.residual_value_ratio.value =
        inp.diesel.residual_value_ratio;
      goldenParams.vehicles.diesel.arla_consumption_ratio!.value =
        inp.diesel.arla_consumption_ratio;

      goldenParams.vehicles.eletrico.energy_price.value = inp.eletrico.energy_price;
      goldenParams.vehicles.eletrico.consumption!.value = inp.eletrico.consumption;
      goldenParams.vehicles.eletrico.charging_efficiency!.value =
        inp.eletrico.charging_efficiency;
      goldenParams.vehicles.eletrico.energy_density!.value = inp.eletrico.energy_density;
      goldenParams.vehicles.eletrico.carbon_intensity!.value =
        inp.eletrico.carbon_intensity;
      goldenParams.vehicles.eletrico.vehicle_purchase_price.value =
        inp.eletrico.vehicle_purchase_price;
      goldenParams.vehicles.eletrico.maintenance_cost_per_km.value =
        inp.eletrico.maintenance_cost_per_km;
      goldenParams.vehicles.eletrico.residual_value_ratio.value =
        inp.eletrico.residual_value_ratio;

      const res5 = simulate(goldenParams);

      expect(res5.diesel.levelizedKm).toBeCloseTo(exp.levelized_km, 4);
      expect(res5.diesel.operationalCostPerKm).toBeCloseTo(
        exp.diesel.operational_cost_per_km,
        6
      );
      expect(res5.diesel.tcoBreakdown.pvOperational).toBeCloseTo(
        exp.diesel.pv_operational,
        4
      );
      expect(res5.diesel.tcoBreakdown.pvResidual).toBeCloseTo(exp.diesel.pv_residual, 4);
      expect(res5.diesel.tco).toBeCloseTo(exp.diesel.tco, 4);
      expect(res5.diesel.levelizedCostPerKm).toBeCloseTo(
        exp.diesel.levelized_cost_per_km,
        6
      );
      expect(res5.diesel.energyMjPerKm).toBeCloseTo(exp.diesel.energy_mj_per_km, 6);
      expect(res5.diesel.emissionsGPerKm).toBeCloseTo(exp.diesel.emissions_g_per_km, 4);
      expect(res5.diesel.annualEmissionsTon).toBeCloseTo(
        exp.diesel.annual_emissions_ton,
        6
      );

      expect(res5.eletrico.tcoBreakdown.pvOperational).toBeCloseTo(
        exp.eletrico.pv_operational,
        4
      );
      expect(res5.eletrico.tcoBreakdown.pvResidual).toBeCloseTo(
        exp.eletrico.pv_residual,
        4
      );
      expect(res5.eletrico.tco).toBeCloseTo(exp.eletrico.tco, 4);
      expect(res5.eletrico.levelizedCostPerKm).toBeCloseTo(
        exp.eletrico.levelized_cost_per_km,
        6
      );
      expect(res5.eletrico.energyMjPerKm).toBeCloseTo(exp.eletrico.energy_mj_per_km, 6);
      expect(res5.eletrico.emissionsGPerKm).toBeCloseTo(
        exp.eletrico.emissions_g_per_km,
        4
      );
      expect(res5.eletrico.annualEmissionsTon).toBeCloseTo(
        exp.eletrico.annual_emissions_ton,
        6
      );

      const cum5 = calculateYearlyCumulativeCosts(res5, goldenParams, 1);
      exp.diesel.cumulative_cash_outflow.forEach((v, idx) => {
        expect(cum5.seriesData.diesel[idx]).toBeCloseTo(v, 4);
      });
      exp.eletrico.cumulative_cash_outflow.forEach((v, idx) => {
        expect(cum5.seriesData.eletrico[idx]).toBeCloseTo(v, 4);
      });
      expect(
        calculateDieselPaybackCrossovers(cum5.seriesData, 5, [
          { id: 'diesel', name: 'Diesel B15' },
          { id: 'eletrico', name: 'Elétrico' },
        ])
      ).toEqual([]);

      const params6: SimulationParameters = structuredClone(goldenParams);
      params6.general.horizon_years.value =
        goldenVectorsJson.horizon_6y_payback_crossover.horizon_years;
      const res6 = simulate(params6);
      const cum6 = calculateYearlyCumulativeCosts(res6, params6, 1);
      const exp6 = goldenVectorsJson.horizon_6y_payback_crossover.expected;
      const crossovers = calculateDieselPaybackCrossovers(cum6.seriesData, 6, [
        { id: 'diesel', name: 'Diesel B15' },
        { id: 'eletrico', name: 'Elétrico' },
      ]);
      expect(cum6.seriesData.diesel[6]).toBeCloseTo(exp6.diesel_year6_cumulative, 4);
      expect(cum6.seriesData.eletrico[6]).toBeCloseTo(exp6.eletrico_year6_cumulative, 1);
      expect(crossovers).toHaveLength(1);
      expect(crossovers[0].years).toBeCloseTo(exp6.eletrico_payback_years_vs_diesel, 6);
    });

    it('handles h = 1 unit horizon accurately', () => {
      const params: SimulationParameters = structuredClone(defaultParams);
      params.general.horizon_years.value = 1;
      const res = simulate(params);
      const r = params.general.discount_rate.value;
      const v0 = params.vehicles.diesel.vehicle_purchase_price.value;
      const fr = params.vehicles.diesel.residual_value_ratio.value;

      expect(res.diesel.levelizedKm).toBeCloseTo(
        params.general.annual_distance_km.value / (1 + r),
        4
      );
      expect(res.diesel.tco).toBeCloseTo(
        v0 + (res.diesel.annualOperationalCost - fr * v0) / (1 + r),
        4
      );
    });

    it('rejects non-positive horizon, annuity years, distance, or effective consumption', () => {
      expect(() => calculateAnnuityDiscountFactor(0.1, 0)).toThrow(
        /time horizon must be positive/i
      );
      expect(() =>
        calculateTco({
          vehiclePurchasePrice: 100000,
          residualValueRatio: 0.2,
          annualDistanceKm: 0,
          horizonYears: 5,
          discountRate: 0.1,
          energyCostPerKm: 1,
          arlaCostPerKm: 0,
          maintenanceCostPerKm: 0.5,
        })
      ).toThrow(/must be positive/i);
      expect(() =>
        calculateTco({
          vehiclePurchasePrice: 100000,
          residualValueRatio: 0.2,
          annualDistanceKm: 100000,
          horizonYears: 0,
          discountRate: 0.1,
          energyCostPerKm: 1,
          arlaCostPerKm: 0,
          maintenanceCostPerKm: 0.5,
        })
      ).toThrow(/must be positive/i);
      expect(() =>
        calculateEmissions({
          energyDensity: 36,
          effectiveConsumption: 0,
          carbonIntensity: 80,
          annualDistanceKm: 100000,
          isDiesel: false,
        })
      ).toThrow(/must be positive/i);
      expect(() => calculateAnnuityDiscountFactor(-1, 5)).toThrow(/greater than -1/i);

      const negDiscount = structuredClone(defaultParams);
      negDiscount.general.discount_rate.value = -0.1;
      expect(() => simulate(negDiscount)).toThrow(/non-negative/);

      const negBioCi = structuredClone(defaultParams);
      negBioCi.vehicles.biometano.carbon_intensity!.value = -10;
      expect(() => simulate(negBioCi)).toThrow(/non-negative/);

      const zeroDist = structuredClone(defaultParams);
      zeroDist.general.annual_distance_km.value = 0;
      expect(() => simulate(zeroDist)).toThrow(/must be positive/);

      const zeroConsumption = structuredClone(defaultParams);
      zeroConsumption.vehicles.diesel.consumption!.value = 0;
      expect(() => simulate(zeroConsumption)).toThrow(/must be positive/);

      const zeroLhv = structuredClone(defaultParams);
      zeroLhv.vehicles.gnv.energy_density!.value = 0;
      expect(() => simulate(zeroLhv)).toThrow(/must be positive/);
    });

    it('dilutes optional base infrastructure CAPEX across fleet size N without adding vehicle residual', () => {
      const base = simulate(defaultParams, 1);
      const withInfra = structuredClone(defaultParams);
      withInfra.vehicles.gnv.infrastructure_capex_base!.value = 1_200_000;

      const oneTruck = simulate(withInfra, 1);
      const twentyTrucks = simulate(withInfra, 20);

      expect(oneTruck.gnv.tcoBreakdown.infrastructureCapex).toBeCloseTo(1_200_000, 2);
      expect(twentyTrucks.gnv.tcoBreakdown.infrastructureCapex).toBeCloseTo(60_000, 2);
      expect(oneTruck.gnv.tco - base.gnv.tco).toBeCloseTo(1_200_000, 2);
      expect(twentyTrucks.gnv.tco - base.gnv.tco).toBeCloseTo(60_000, 2);
      // Vehicle residual value must not be inflated by infrastructure CAPEX
      expect(oneTruck.gnv.tcoBreakdown.pvResidual).toBeCloseTo(
        base.gnv.tcoBreakdown.pvResidual,
        6
      );
      expect(twentyTrucks.gnv.tcoBreakdown.pvResidual).toBeCloseTo(
        base.gnv.tcoBreakdown.pvResidual,
        6
      );
    });

    it('applies optional NREL V13 Buy-method payload capacity multiplier consistently across TCO, payback, and break-even', () => {
      const base = simulate(defaultParams, 1);
      const disabled = simulate(defaultParams, 1, {
        enabled: false,
        dieselPayloadKg: DEFAULT_DIESEL_PAYLOAD_KG,
      });
      expect(disabled.eletrico.tco).toBe(base.eletrico.tco);
      expect(disabled.eletrico.tcoBreakdown.pvPayloadCapacity).toBe(0);

      const payloadOpts = { enabled: true, dieselPayloadKg: 30_000 };
      const weighted = simulate(defaultParams, 1, payloadOpts);

      // Diesel, GNV, and Biometano have 0 kg net loss under CONTRAN 1.015/2024
      expect(weighted.diesel.tco).toBe(base.diesel.tco);
      expect(weighted.gnv.tco).toBe(base.gnv.tco);
      expect(weighted.biometano.tco).toBe(base.biometano.tco);

      // BEV (-1,400 kg on 30,000 kg) scales by 30,000 / 28,600
      const expectedMult = 30_000 / 28_600;
      expect(weighted.eletrico.payloadCapacity?.multiplier).toBeCloseTo(expectedMult, 8);
      expect(weighted.eletrico.tco).toBeCloseTo(base.eletrico.tco * expectedMult, 4);
      expect(weighted.eletrico.tcoBreakdown.pvPayloadCapacity).toBeCloseTo(
        base.eletrico.tco * (expectedMult - 1),
        4
      );
      expect(
        weighted.eletrico.tcoBreakdown.netInvestment +
          weighted.eletrico.tcoBreakdown.pvOperational +
          weighted.eletrico.tcoBreakdown.pvPayloadCapacity
      ).toBeCloseTo(weighted.eletrico.tco, 4);

      // Payback cumulative identity: Fluxo_acum(h) - M * PV_res === postResaleTco
      const yearly = calculateYearlyCumulativeCosts(weighted, defaultParams, 1);
      const h = defaultParams.general.horizon_years.value;
      expect(
        yearly.seriesData.eletrico[h] -
          weighted.eletrico.tcoBreakdown.pvResidual * expectedMult
      ).toBeCloseTo(yearly.postResaleTco.eletrico, 4);

      // Energy break-even & tornado reconcile with payload options enabled
      const tornado = calculateTcoTornado(defaultParams, 'eletrico', 1, payloadOpts);
      expect(tornado.baseAlternativeTco).toBeCloseTo(weighted.eletrico.tco, 4);

      const be = computeEnergyBreakEvenPrice(defaultParams, 'eletrico', 1, payloadOpts);
      expect(be.breakEvenPrice).not.toBeNull();
      const atBreakEven = structuredClone(defaultParams);
      atBreakEven.vehicles.eletrico.energy_price.value = be.breakEvenPrice!;
      const tied = simulate(atBreakEven, 1, payloadOpts);
      expect(Math.abs(tied.eletrico.tco - tied.diesel.tco)).toBeLessThan(1);
    });

    it('matches shared urban bus golden test vector (bus_baseline_10y) across all four powertrains', () => {
      const busCase = goldenVectorsJson.bus_baseline_10y;
      const binp = busCase.inputs;
      const bexp = busCase.expected;

      // Hydrate explicitly from golden_vectors.json inputs so this test remains immune
      // to weekly ANP/ANEEL baseline refreshes in data/parameters.json.
      const busGoldenParams = structuredClone(
        resolveSegmentParameters(defaultParams, 'bus')
      );
      for (const alt of ['diesel', 'gnv', 'biometano', 'eletrico'] as const) {
        if (busGoldenParams.vehicles[alt].infrastructure_capex_base) {
          busGoldenParams.vehicles[alt].infrastructure_capex_base!.value = 0;
        }
        if (busGoldenParams.vehicles[alt].infrastructure_capex_per_vehicle) {
          busGoldenParams.vehicles[alt].infrastructure_capex_per_vehicle!.value = 0;
        }
      }
      busGoldenParams.general.annual_distance_km.value = binp.annual_distance_km;
      busGoldenParams.general.horizon_years.value = binp.horizon_years;
      busGoldenParams.general.discount_rate.value = binp.discount_rate;
      busGoldenParams.general.biodiesel_blend.value = binp.biodiesel_blend;
      busGoldenParams.general.diesel_fossil_carbon_intensity.value =
        binp.diesel_fossil_carbon_intensity;
      busGoldenParams.general.biodiesel_carbon_intensity.value =
        binp.biodiesel_carbon_intensity;
      busGoldenParams.general.arla_price.value = binp.arla_price;

      busGoldenParams.vehicles.diesel.energy_price.value = binp.diesel.energy_price;
      busGoldenParams.vehicles.diesel.consumption!.value = binp.diesel.consumption;
      busGoldenParams.vehicles.diesel.vehicle_purchase_price.value =
        binp.diesel.vehicle_purchase_price;
      busGoldenParams.vehicles.diesel.maintenance_cost_per_km.value =
        binp.diesel.maintenance_cost_per_km;
      busGoldenParams.vehicles.diesel.residual_value_ratio.value =
        binp.diesel.residual_value_ratio;
      busGoldenParams.vehicles.diesel.arla_consumption_ratio!.value =
        binp.diesel.arla_consumption_ratio;

      busGoldenParams.vehicles.gnv.energy_price.value = binp.gnv.energy_price;
      busGoldenParams.vehicles.gnv.consumption!.value = binp.gnv.consumption;
      busGoldenParams.vehicles.gnv.energy_density!.value = binp.gnv.energy_density;
      busGoldenParams.vehicles.gnv.carbon_intensity!.value = binp.gnv.carbon_intensity;
      busGoldenParams.vehicles.gnv.vehicle_purchase_price.value =
        binp.gnv.vehicle_purchase_price;
      busGoldenParams.vehicles.gnv.maintenance_cost_per_km.value =
        binp.gnv.maintenance_cost_per_km;
      busGoldenParams.vehicles.gnv.residual_value_ratio.value =
        binp.gnv.residual_value_ratio;

      busGoldenParams.vehicles.biometano.energy_price.value = binp.biometano.energy_price;
      busGoldenParams.vehicles.biometano.energy_density!.value =
        binp.biometano.energy_density;
      busGoldenParams.vehicles.biometano.carbon_intensity!.value =
        binp.biometano.carbon_intensity;
      busGoldenParams.vehicles.biometano.vehicle_purchase_price.value =
        binp.biometano.vehicle_purchase_price;
      busGoldenParams.vehicles.biometano.maintenance_cost_per_km.value =
        binp.biometano.maintenance_cost_per_km;
      busGoldenParams.vehicles.biometano.residual_value_ratio.value =
        binp.biometano.residual_value_ratio;

      busGoldenParams.vehicles.eletrico.energy_price.value = binp.eletrico.energy_price;
      busGoldenParams.vehicles.eletrico.consumption!.value = binp.eletrico.consumption;
      busGoldenParams.vehicles.eletrico.charging_efficiency!.value =
        binp.eletrico.charging_efficiency;
      busGoldenParams.vehicles.eletrico.energy_density!.value =
        binp.eletrico.energy_density;
      busGoldenParams.vehicles.eletrico.carbon_intensity!.value =
        binp.eletrico.carbon_intensity;
      busGoldenParams.vehicles.eletrico.vehicle_purchase_price.value =
        binp.eletrico.vehicle_purchase_price;
      busGoldenParams.vehicles.eletrico.maintenance_cost_per_km.value =
        binp.eletrico.maintenance_cost_per_km;
      busGoldenParams.vehicles.eletrico.residual_value_ratio.value =
        binp.eletrico.residual_value_ratio;

      const res = simulate(busGoldenParams);
      expect(res.diesel.levelizedKm).toBeCloseTo(bexp.levelized_km, 4);

      for (const alt of ['diesel', 'gnv', 'biometano', 'eletrico'] as const) {
        const expectedAlt = bexp[alt];
        expect(res[alt].operationalCostPerKm).toBeCloseTo(
          expectedAlt.operational_cost_per_km,
          6
        );
        expect(res[alt].tcoBreakdown.pvOperational).toBeCloseTo(
          expectedAlt.pv_operational,
          4
        );
        expect(res[alt].tcoBreakdown.pvResidual).toBeCloseTo(expectedAlt.pv_residual, 4);
        expect(res[alt].tco).toBeCloseTo(expectedAlt.tco, 4);
        expect(res[alt].levelizedCostPerKm).toBeCloseTo(
          expectedAlt.levelized_cost_per_km,
          6
        );
        expect(res[alt].energyMjPerKm).toBeCloseTo(expectedAlt.energy_mj_per_km, 6);
        expect(res[alt].emissionsGPerKm).toBeCloseTo(expectedAlt.emissions_g_per_km, 4);
        expect(res[alt].annualEmissionsTon).toBeCloseTo(
          expectedAlt.annual_emissions_ton,
          4
        );
      }

      expect(resolveBiomethaneConsumption(busGoldenParams)).toBeCloseTo(
        bexp.biometano.derived_consumption,
        6
      );
      expect(res.eletrico.payloadPenaltyKg).toBe(0);

      const cum = calculateYearlyCumulativeCosts(res, busGoldenParams, 1);
      const crossovers = calculateDieselPaybackCrossovers(cum.seriesData, 10, [
        { id: 'diesel', name: 'Diesel B15' },
        { id: 'gnv', name: 'GNV' },
        { id: 'biometano', name: 'Biometano' },
        { id: 'eletrico', name: 'Elétrico' },
      ]);
      expect(crossovers).toHaveLength(1);
      expect(crossovers[0].id).toBe('gnv');
      expect(crossovers[0].years).toBeCloseTo(bexp.gnv.payback_years_vs_diesel, 6);

      // Verify 120-bus depot golden vector (two-part CAPEX I_unit + I_base / N + MW sizer)
      const depotCase = goldenVectorsJson.bus_depot_120_10y;
      const dinp = depotCase.inputs;
      const dexp = depotCase.expected;
      const depotParams = structuredClone(busGoldenParams);
      depotParams.general.depot_charging_window_hours!.value =
        dinp.depot_charging_window_hours;
      depotParams.vehicles.gnv.energy_price.value = dinp.gnv.energy_price;
      depotParams.vehicles.gnv.infrastructure_capex_per_vehicle!.value =
        dinp.gnv.infrastructure_capex_per_vehicle;
      depotParams.vehicles.gnv.infrastructure_capex_base!.value =
        dinp.gnv.infrastructure_capex_base;
      depotParams.vehicles.biometano.energy_price.value = dinp.biometano.energy_price;
      depotParams.vehicles.biometano.infrastructure_capex_per_vehicle!.value =
        dinp.biometano.infrastructure_capex_per_vehicle;
      depotParams.vehicles.biometano.infrastructure_capex_base!.value =
        dinp.biometano.infrastructure_capex_base;
      depotParams.vehicles.eletrico.infrastructure_capex_per_vehicle!.value =
        dinp.eletrico.infrastructure_capex_per_vehicle;
      depotParams.vehicles.eletrico.infrastructure_capex_base!.value =
        dinp.eletrico.infrastructure_capex_base;

      const depotRes = simulate(depotParams, dinp.fleet_size);
      expect(depotRes.gnv.tcoBreakdown.infrastructureCapex).toBeCloseTo(
        dexp.gnv.infrastructure_capex_per_vehicle,
        4
      );
      expect(depotRes.gnv.tco).toBeCloseTo(dexp.gnv.tco, 4);
      expect(depotRes.gnv.levelizedCostPerKm).toBeCloseTo(
        dexp.gnv.levelized_cost_per_km,
        6
      );
      expect(depotRes.biometano.tcoBreakdown.infrastructureCapex).toBeCloseTo(
        dexp.biometano.infrastructure_capex_per_vehicle,
        4
      );
      expect(depotRes.biometano.tco).toBeCloseTo(dexp.biometano.tco, 4);
      expect(depotRes.biometano.levelizedCostPerKm).toBeCloseTo(
        dexp.biometano.levelized_cost_per_km,
        6
      );
      expect(depotRes.eletrico.tcoBreakdown.infrastructureCapexUnit).toBeCloseTo(
        dexp.eletrico.infrastructure_capex_unit,
        4
      );
      expect(
        depotRes.eletrico.tcoBreakdown.infrastructureCapexFixedPerVehicle
      ).toBeCloseTo(dexp.eletrico.infrastructure_capex_fixed_per_vehicle, 4);
      expect(depotRes.eletrico.tcoBreakdown.infrastructureCapex).toBeCloseTo(
        dexp.eletrico.infrastructure_capex_per_vehicle,
        4
      );
      expect(depotRes.eletrico.tco).toBeCloseTo(dexp.eletrico.tco, 4);
      expect(depotRes.eletrico.levelizedCostPerKm).toBeCloseTo(
        dexp.eletrico.levelized_cost_per_km,
        6
      );

      const depotCum = calculateYearlyCumulativeCosts(
        depotRes,
        depotParams,
        dinp.fleet_size
      );
      expect(depotCum.seriesData.eletrico[0]).toBeCloseTo(
        dexp.eletrico.fleet_cumulative_year0,
        2
      );
      expect(depotCum.seriesData.eletrico[10]).toBeCloseTo(
        dexp.eletrico.fleet_cumulative_year10,
        2
      );
      const depotCrossovers = calculateDieselPaybackCrossovers(depotCum.seriesData, 10, [
        { id: 'diesel', name: 'Diesel B15' },
        { id: 'gnv', name: 'GNV' },
        { id: 'biometano', name: 'Biometano' },
        { id: 'eletrico', name: 'Elétrico' },
      ]);
      expect(depotCrossovers.map((c) => c.id)).toEqual(['gnv', 'biometano']);
      expect(depotCrossovers[0].years).toBeCloseTo(dexp.gnv.payback_years_vs_diesel, 6);
      expect(depotCrossovers[1].years).toBeCloseTo(
        dexp.biometano.payback_years_vs_diesel,
        6
      );

      const depotPower = calculateDepotPower(depotParams, dinp.fleet_size);
      expect(depotPower.bevDailyEnergyMwh).toBeCloseTo(
        dexp.depot_power.bev_daily_energy_mwh,
        6
      );
      expect(depotPower.bevRequiredPowerMw).toBeCloseTo(
        dexp.depot_power.bev_required_power_mw,
        6
      );
      expect(depotPower.gasCompressionPowerMw).toBeCloseTo(
        dexp.depot_power.gas_compression_power_mw,
        6
      );
      expect(depotPower.gridTier).toBe(dexp.depot_power.grid_tier);
    });

    it('rejects mixing legacy infrastructureCapexPerVehicle with split infrastructure fields in calculateTco', () => {
      expect(() =>
        calculateTco({
          vehiclePurchasePrice: 1_800_000,
          infrastructureCapexPerVehicle: 100_000,
          infrastructureCapexUnit: 50_000,
          residualValueRatio: 0.35,
          annualDistanceKm: 120_000,
          horizonYears: 5,
          discountRate: 0.1,
          energyCostPerKm: 1.25,
          arlaCostPerKm: 0,
          maintenanceCostPerKm: 0.5,
        })
      ).toThrow(/Cannot combine legacy infrastructureCapexPerVehicle/);
    });

    it('allocates two-part depot infrastructure CAPEX (I_unit + I_base / N) accurately without residual value', () => {
      const baseRes = simulate(defaultParams, 100);
      const withInfra = structuredClone(defaultParams);
      withInfra.vehicles.eletrico.infrastructure_capex_per_vehicle!.value = 350_000;
      withInfra.vehicles.eletrico.infrastructure_capex_base!.value = 25_000_000;

      const infraRes = simulate(withInfra, 100);
      const expectedInfraPerVehicle = 350_000 + 25_000_000 / 100;

      expect(infraRes.eletrico.tcoBreakdown.infrastructureCapexUnit).toBe(350_000);
      expect(infraRes.eletrico.tcoBreakdown.infrastructureCapexFixedPerVehicle).toBe(
        250_000
      );
      expect(infraRes.eletrico.tcoBreakdown.infrastructureCapex).toBe(
        expectedInfraPerVehicle
      );
      // Residual value must apply only to vehicle V0, never infrastructure
      expect(infraRes.eletrico.tcoBreakdown.pvResidual).toBeCloseTo(
        baseRes.eletrico.tcoBreakdown.pvResidual,
        6
      );
      expect(infraRes.eletrico.tco - baseRes.eletrico.tco).toBeCloseTo(
        expectedInfraPerVehicle,
        4
      );
    });
  });
});
