import type { SimulationParameters, VehicleSegmentId } from '../types/parameters';
import { resolveBiomethaneConsumption } from './cost';

export type DepotGridTier = 'mv_standard' | 'mv_ceiling' | 'hv_required';

/** ANEEL REN 1.000/2021 & ICCT/ZEBRA standard medium-voltage (A4) depot planning ceiling (MW). */
export const MV_STANDARD_CEILING_MW = 2.5;
/** Observed upper medium-voltage depot ceiling with smart charging (Sambaíba G4: 4 MW / ~124 buses). */
export const MV_UPPER_CEILING_MW = 4.0;
/** Default overnight off-peak charging window (hours/day). */
export const DEFAULT_DEPOT_CHARGING_WINDOW_HOURS = 6;
/** Informational electricity intensity for on-site gas compression to 200–250 bar (kWh/m³). */
export const GAS_COMPRESSION_REF_KWH_PER_M3 = 0.15;

/** Illustrative BEV depot CAPEX references (user-editable; 0 by default in baseline). */
export const TRUCK_BEV_INFRA_UNIT_REF = 350_000;
export const TRUCK_BEV_HV_SUBSTATION_REF = 25_000_000;
export const BUS_BEV_INFRA_UNIT_REF = 615_000;
export const BUS_BEV_HV_SUBSTATION_REF = 35_000_000;

export interface DepotPowerEstimate {
  fleetSize: number;
  chargingWindowHours: number;
  dailyDistanceKm: number;
  /** Grid electricity drawn per km including charging losses (kWh/km). */
  bevGridKwhPerKm: number;
  /** Daily grid energy required per electric vehicle (kWh/vehicle/day). */
  bevDailyEnergyKwhPerVehicle: number;
  /** Aggregate daily grid energy for the full electric fleet (MWh/day). */
  bevDailyEnergyMwh: number;
  /** Average charging power required per electric vehicle inside the window (kW/vehicle). */
  bevPowerPerVehicleKw: number;
  /** Total average electric depot demand inside the overnight charging window (MW). */
  bevRequiredPowerMw: number;
  /** Grid connection tier classification against 2.5 MW and 4.0 MW MV ceilings. */
  gridTier: DepotGridTier;
  /** Maximum fleet size supported within 2.5 MW under active duty cycle and window. */
  maxVehiclesMvStandard: number;
  /** Maximum fleet size supported within 4.0 MW under active duty cycle and window. */
  maxVehiclesMvUpper: number;
  /** Daily volumetric biomethane demand per vehicle for compression reference (m³/vehicle/day). */
  gasDailyM3PerVehicle: number;
  /** Informational depot electric power for compressing piped gas over the same window (MW). */
  gasCompressionPowerMw: number;
  /** Ratio of BEV charging power to gas compression electric power (e.g., ~16×). */
  bevToGasPowerRatio: number;
  /** Active BEV per-vehicle depot CAPEX (I_unit, BRL/vehicle). */
  bevInfraUnit: number;
  /** Active BEV shared fixed depot CAPEX (I_base, BRL total). */
  bevInfraFixed: number;
  /** Combined BEV depot CAPEX allocated per vehicle (I_unit + I_base / N, BRL/vehicle). */
  bevInfraPerVehicle: number;
  /** Combined BEV depot CAPEX across the whole fleet (N × I_unit + I_base, BRL). */
  bevInfraTotal: number;
  /** True when BEV depot CAPEX is still R$ 0 (no charger/grid CAPEX priced in TCO). */
  isBevInfraUnpriced: boolean;
  /** True when required power exceeds 4.0 MW (HV required) while BEV depot CAPEX is R$ 0. */
  isHvUnpriced: boolean;
}

export function classifyDepotGridTier(requiredPowerMw: number): DepotGridTier {
  if (requiredPowerMw > MV_UPPER_CEILING_MW) return 'hv_required';
  if (requiredPowerMw > MV_STANDARD_CEILING_MW) return 'mv_ceiling';
  return 'mv_standard';
}

/**
 * Returns illustrative BEV depot CAPEX figures for the active segment and grid tier.
 * Used by 1-click helper actions in DepotPowerStrip and Wizard Step 3.
 */
export function getIllustrativeBevDepotCapex(
  segment: VehicleSegmentId,
  gridTier: DepotGridTier
): { unitCapex: number; fixedCapex: number } {
  if (segment === 'bus') {
    return {
      unitCapex: BUS_BEV_INFRA_UNIT_REF,
      fixedCapex: gridTier === 'hv_required' ? BUS_BEV_HV_SUBSTATION_REF : 0,
    };
  }
  return {
    unitCapex: TRUCK_BEV_INFRA_UNIT_REF,
    fixedCapex: gridTier === 'hv_required' ? TRUCK_BEV_HV_SUBSTATION_REF : 0,
  };
}

/**
 * Computes overnight BEV depot power demand (MW), medium/high-voltage grid tier,
 * MV fleet capacity ceilings, and comparative gas compression power from active
 * simulation parameters and fleet size.
 */
export function calculateDepotPower(
  params: SimulationParameters,
  fleetSize: number,
  chargingWindowHours?: number
): DepotPowerEstimate {
  const safeFleet =
    Number.isFinite(fleetSize) && fleetSize >= 1 ? Math.round(fleetSize) : 1;
  const rawWindow =
    chargingWindowHours ??
    params.general.depot_charging_window_hours?.value ??
    DEFAULT_DEPOT_CHARGING_WINDOW_HOURS;
  const safeWindow =
    Number.isFinite(rawWindow) && rawWindow > 0
      ? rawWindow
      : DEFAULT_DEPOT_CHARGING_WINDOW_HOURS;

  const annualDistanceKm = Math.max(0, params.general.annual_distance_km.value);
  const dailyDistanceKm = annualDistanceKm / 365;

  const bev = params.vehicles.eletrico;
  const bevConsumption = bev.consumption?.value ?? 0.8;
  const chargingEff = bev.charging_efficiency?.value ?? 0.9;
  const effectiveBevConsumption =
    bevConsumption > 0 && chargingEff > 0 ? bevConsumption * chargingEff : 0.72;

  const bevGridKwhPerKm = 1 / effectiveBevConsumption;
  const bevDailyEnergyKwhPerVehicle = dailyDistanceKm * bevGridKwhPerKm;
  const bevDailyEnergyMwh = (safeFleet * bevDailyEnergyKwhPerVehicle) / 1000;
  const bevPowerPerVehicleKw = bevDailyEnergyKwhPerVehicle / safeWindow;
  const bevRequiredPowerMw = bevDailyEnergyMwh / safeWindow;
  const gridTier = classifyDepotGridTier(bevRequiredPowerMw);

  const maxVehiclesMvStandard =
    bevDailyEnergyKwhPerVehicle > 1e-9
      ? Math.floor(
          (MV_STANDARD_CEILING_MW * 1000 * safeWindow) / bevDailyEnergyKwhPerVehicle
        )
      : 0;
  const maxVehiclesMvUpper =
    bevDailyEnergyKwhPerVehicle > 1e-9
      ? Math.floor(
          (MV_UPPER_CEILING_MW * 1000 * safeWindow) / bevDailyEnergyKwhPerVehicle
        )
      : 0;

  let bioConsumption = 1.76;
  try {
    const resolved = resolveBiomethaneConsumption(params);
    if (Number.isFinite(resolved) && resolved > 0) {
      bioConsumption = resolved;
    }
  } catch {
    bioConsumption = params.vehicles.gnv.consumption?.value ?? 2.0;
  }
  const gasDailyM3PerVehicle = dailyDistanceKm / bioConsumption;
  const gasDailyEnergyMwh =
    (safeFleet * gasDailyM3PerVehicle * GAS_COMPRESSION_REF_KWH_PER_M3) / 1000;
  const gasCompressionPowerMw = gasDailyEnergyMwh / safeWindow;
  const bevToGasPowerRatio =
    gasCompressionPowerMw > 1e-9 ? bevRequiredPowerMw / gasCompressionPowerMw : 0;

  const bevInfraUnit = Math.max(0, bev.infrastructure_capex_per_vehicle?.value ?? 0);
  const bevInfraFixed = Math.max(0, bev.infrastructure_capex_base?.value ?? 0);
  const bevInfraPerVehicle = bevInfraUnit + bevInfraFixed / safeFleet;
  const bevInfraTotal = safeFleet * bevInfraUnit + bevInfraFixed;
  const isBevInfraUnpriced = bevInfraPerVehicle <= 1e-6;
  const isHvUnpriced = gridTier === 'hv_required' && isBevInfraUnpriced;

  return {
    fleetSize: safeFleet,
    chargingWindowHours: safeWindow,
    dailyDistanceKm,
    bevGridKwhPerKm,
    bevDailyEnergyKwhPerVehicle,
    bevDailyEnergyMwh,
    bevPowerPerVehicleKw,
    bevRequiredPowerMw,
    gridTier,
    maxVehiclesMvStandard,
    maxVehiclesMvUpper,
    gasDailyM3PerVehicle,
    gasCompressionPowerMw,
    bevToGasPowerRatio,
    bevInfraUnit,
    bevInfraFixed,
    bevInfraPerVehicle,
    bevInfraTotal,
    isBevInfraUnpriced,
    isHvUnpriced,
  };
}
