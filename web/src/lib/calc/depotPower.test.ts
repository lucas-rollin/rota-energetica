import { describe, expect, it } from 'vitest';
import defaultParametersJson from '../../../../data/parameters.json';
import { resolveSegmentParameters } from '../data/parameters';
import type { SimulationParameters } from '../types/parameters';
import {
  BUS_BEV_HV_SUBSTATION_PER_VEHICLE_REF,
  BUS_BEV_INFRA_UNIT_REF,
  calculateDepotPower,
  classifyDepotGridTier,
  getIllustrativeBevDepotCapex,
  MV_STANDARD_CEILING_MW,
  MV_UPPER_CEILING_MW,
  TRUCK_BEV_HV_SUBSTATION_PER_VEHICLE_REF,
  TRUCK_BEV_INFRA_UNIT_REF,
} from './depotPower';

const truckDefaults = resolveSegmentParameters(
  defaultParametersJson as unknown as SimulationParameters,
  'truck'
);
const busDefaults = resolveSegmentParameters(
  defaultParametersJson as unknown as SimulationParameters,
  'bus'
);

describe('depotPower.ts', () => {
  it('classifies exact boundary values for 2.5 MW and 4.0 MW MV ceilings', () => {
    expect(classifyDepotGridTier(0)).toBe('mv_standard');
    expect(classifyDepotGridTier(MV_STANDARD_CEILING_MW)).toBe('mv_standard');
    expect(classifyDepotGridTier(MV_STANDARD_CEILING_MW + 0.01)).toBe('mv_ceiling');
    expect(classifyDepotGridTier(MV_UPPER_CEILING_MW)).toBe('mv_ceiling');
    expect(classifyDepotGridTier(MV_UPPER_CEILING_MW + 0.01)).toBe('hv_required');
  });

  it('computes heavy truck overnight power and hits MV/HV tiers at 33 and 53 trucks', () => {
    const oneTruck = calculateDepotPower(truckDefaults, 1);
    expect(oneTruck.chargingWindowHours).toBe(6);
    expect(oneTruck.dailyDistanceKm).toBeCloseTo(120_000 / 365, 6);
    expect(oneTruck.bevGridKwhPerKm).toBeCloseTo(1 / 0.72, 6);
    expect(oneTruck.bevPowerPerVehicleKw).toBeCloseTo(76.1035, 3);
    expect(oneTruck.bevRequiredPowerMw).toBeCloseTo(0.0761035, 5);
    expect(oneTruck.gridTier).toBe('mv_standard');
    expect(oneTruck.maxVehiclesMvStandard).toBe(32);
    expect(oneTruck.maxVehiclesMvUpper).toBe(52);
    expect(oneTruck.isBevInfraUnpriced).toBe(true);
    expect(oneTruck.isHvUnpriced).toBe(false);

    const thirtyThreeTrucks = calculateDepotPower(truckDefaults, 33);
    expect(thirtyThreeTrucks.bevRequiredPowerMw).toBeGreaterThan(2.5);
    expect(thirtyThreeTrucks.gridTier).toBe('mv_ceiling');

    const fiftyThreeTrucks = calculateDepotPower(truckDefaults, 53);
    expect(fiftyThreeTrucks.bevRequiredPowerMw).toBeGreaterThan(4.0);
    expect(fiftyThreeTrucks.gridTier).toBe('hv_required');
    expect(fiftyThreeTrucks.isHvUnpriced).toBe(true);
    expect(fiftyThreeTrucks.bevToGasPowerRatio).toBeGreaterThan(15);
  });

  it('computes urban bus overnight power across 5, 51, 81, and 124 buses plus Sambaíba telemetry', () => {
    const fiveBuses = calculateDepotPower(busDefaults, 5);
    expect(fiveBuses.gridTier).toBe('mv_standard');
    expect(fiveBuses.bevPowerPerVehicleKw).toBeCloseTo(49.4673, 3);
    expect(fiveBuses.maxVehiclesMvStandard).toBe(50);
    expect(fiveBuses.maxVehiclesMvUpper).toBe(80);

    expect(calculateDepotPower(busDefaults, 51).gridTier).toBe('mv_ceiling');
    expect(calculateDepotPower(busDefaults, 81).gridTier).toBe('hv_required');

    const depot124 = calculateDepotPower(busDefaults, 124);
    expect(depot124.bevRequiredPowerMw).toBeCloseTo(6.1339, 3);
    expect(depot124.gridTier).toBe('hv_required');
    expect(depot124.gasCompressionPowerMw).toBeCloseTo(0.3764, 3);
    expect(depot124.bevToGasPowerRatio).toBeGreaterThan(14);

    // Sambaíba Garagem 4 real average (~116 km/day = 42,340 km/yr across 124 buses in 6h) fits inside 4 MW ceiling
    const sambaiba = structuredClone(busDefaults);
    sambaiba.general.annual_distance_km.value = 116 * 365;
    const sambaibaEst = calculateDepotPower(sambaiba, 124, 6);
    expect(sambaibaEst.bevRequiredPowerMw).toBeCloseTo(3.3296, 3);
    expect(sambaibaEst.gridTier).toBe('mv_ceiling');
  });

  it('scales inversely with charging window hours and detects HV missing substation & stale MV substation', () => {
    const params = structuredClone(busDefaults);
    params.vehicles.eletrico.infrastructure_capex_per_vehicle!.value = 615_000;
    params.vehicles.eletrico.infrastructure_capex_base!.value = 0;

    // MV bays priced without HV fixed substation at N=120 (>4 MW) must still flag HV unpriced
    const missingHvFixed = calculateDepotPower(params, 120, 6);
    expect(missingHvFixed.gridTier).toBe('hv_required');
    expect(missingHvFixed.isBevInfraUnpriced).toBe(false);
    expect(missingHvFixed.isHvUnpriced).toBe(true);
    expect(missingHvFixed.isHvMissingOnlyFixedSubstation).toBe(true);
    expect(missingHvFixed.isMvWithStaleFixedSubstation).toBe(false);

    // Adding HV substation clears HV warning at 6h, but triggers stale MV fixed flag when window/fleet drops back to MV
    params.vehicles.eletrico.infrastructure_capex_base!.value = 36_000_000;
    const sixHours = calculateDepotPower(params, 120, 6);
    const twelveHours = calculateDepotPower(params, 120, 12);

    expect(twelveHours.bevRequiredPowerMw).toBeCloseTo(
      sixHours.bevRequiredPowerMw / 2,
      6
    );
    expect(sixHours.gridTier).toBe('hv_required');
    expect(twelveHours.gridTier).toBe('mv_ceiling');
    expect(sixHours.bevInfraPerVehicle).toBeCloseTo(615_000 + 36_000_000 / 120, 2);
    expect(sixHours.bevInfraTotal).toBe(120 * 615_000 + 36_000_000);
    expect(sixHours.isBevInfraUnpriced).toBe(false);
    expect(sixHours.isHvUnpriced).toBe(false);
    expect(sixHours.isHvMissingOnlyFixedSubstation).toBe(false);
    expect(sixHours.isMvWithStaleFixedSubstation).toBe(false);
    expect(twelveHours.isMvWithStaleFixedSubstation).toBe(true);
  });

  it('returns segment-specific, fleet-scaled illustrative BEV depot CAPEX references by grid tier', () => {
    expect(getIllustrativeBevDepotCapex('truck', 'mv_standard', 20)).toEqual({
      unitCapex: TRUCK_BEV_INFRA_UNIT_REF,
      fixedCapex: 0,
    });
    expect(getIllustrativeBevDepotCapex('truck', 'hv_required', 60)).toEqual({
      unitCapex: TRUCK_BEV_INFRA_UNIT_REF,
      fixedCapex: TRUCK_BEV_HV_SUBSTATION_PER_VEHICLE_REF * 60,
    });
    expect(getIllustrativeBevDepotCapex('bus', 'mv_ceiling', 55)).toEqual({
      unitCapex: BUS_BEV_INFRA_UNIT_REF,
      fixedCapex: 0,
    });
    expect(getIllustrativeBevDepotCapex('bus', 'hv_required', 120)).toEqual({
      unitCapex: BUS_BEV_INFRA_UNIT_REF,
      fixedCapex: BUS_BEV_HV_SUBSTATION_PER_VEHICLE_REF * 120,
    });
    expect(getIllustrativeBevDepotCapex('bus', 'hv_required', 300)).toEqual({
      unitCapex: BUS_BEV_INFRA_UNIT_REF,
      fixedCapex: BUS_BEV_HV_SUBSTATION_PER_VEHICLE_REF * 300,
    });
  });
});
