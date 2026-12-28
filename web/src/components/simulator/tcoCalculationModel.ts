import {
  calculateAnnuityDiscountFactor,
  calculateDepotPower,
  resolveVehicleConsumption,
  type DepotPowerEstimate,
} from '../../lib/calc';
import { FUEL_THEME, getDieselLabel } from '../../lib/theme/fuels';
import type { AlternativeId, SimulationParameters } from '../../lib/types/parameters';
import type { PayloadCapacityImpact, ScenarioResult } from '../../lib/types/scenario';
import { formatNumber } from '../../lib/utils/format';

export type TcoLedgerRowKind = 'capex' | 'opex' | 'residual' | 'payload';

export interface TcoLedgerRow {
  id: string;
  year: number;
  label: string;
  kind: TcoLedgerRowKind;
  nominalFlow: number;
  discountFactor: number;
  presentValue: number;
  cumulativePv: number;
}

export interface TcoCalculationBreakdown {
  alt: AlternativeId;
  label: string;
  fleetSize: number;
  horizonYears: number;
  discountRate: number;
  annualDistanceKm: number;
  pvifa: number;
  residualDiscountFactor: number;

  // Step 1 — Operational cost per km
  energyPrice: number;
  energyUnit: string;
  rawConsumption: number;
  effectiveConsumption: number;
  consumptionUnit: string;
  biomethaneDerivation?: {
    gnvConsumption: number;
    bioLhv: number;
    gnvLhv: number;
  };
  chargingEfficiency?: number;
  arla?: {
    ratio: number;
    price: number;
    costPerKm: number;
  };
  energyCostPerKm: number;
  arlaCostPerKm: number;
  maintenanceCostPerKm: number;
  operationalCostPerKm: number;
  annualOperationalCost: number;

  // Step 2 — Present Value of OPEX
  pvEnergy: number;
  pvArla: number;
  pvMaintenance: number;
  pvOperational: number;

  // Step 3 — Net CAPEX (Investment - PV Residual)
  vehiclePurchasePrice: number;
  infrastructureCapexUnit: number;
  infrastructureCapexTotal: number;
  infrastructureCapexFixedPerVehicle: number;
  infrastructureCapexPerVehicle: number;
  depotPower?: DepotPowerEstimate;
  residualValueRatio: number;
  nominalResidualValue: number;
  pvResidual: number;
  netInvestment: number;

  // Step 4 — TCO & Levelized Cost
  directTcoPerVehicle: number;
  payloadCapacity?: PayloadCapacityImpact;
  tcoPerVehicle: number;
  tcoFleet: number;
  nominalTotalKm: number;
  levelizedKm: number;
  levelizedCostPerKm: number;

  // Detailed mode — Year-by-year PV ledger
  ledgerRows: TcoLedgerRow[];
  ledgerTotals: {
    nominalFlow: number;
    presentValue: number;
  };
}

const ENERGY_UNITS: Record<AlternativeId, { energy: string; consumption: string }> = {
  diesel: { energy: 'L', consumption: 'km/L' },
  gnv: { energy: 'm³', consumption: 'km/m³' },
  biometano: { energy: 'm³', consumption: 'km/m³' },
  eletrico: { energy: 'kWh', consumption: 'km/kWh' },
};

/**
 * Assembles every intermediate term and year-by-year Present Value cash flow
 * for a single powertrain so the UI can display live-substituted TCO formulas
 * that reconcile exactly with `ScenarioResult.tco` and `levelizedCostPerKm`.
 */
export function buildTcoCalculationBreakdown(
  params: SimulationParameters,
  result: ScenarioResult,
  alt: AlternativeId,
  fleetSize = 1
): TcoCalculationBreakdown {
  const safeFleet = Math.max(1, Math.round(fleetSize));
  const horizonYears = Math.max(1, Math.round(params.general.horizon_years.value));
  const discountRate = params.general.discount_rate.value;
  const annualDistanceKm = params.general.annual_distance_km.value;

  const pvifa = calculateAnnuityDiscountFactor(discountRate, horizonYears);
  const residualDiscountFactor =
    Math.abs(discountRate) < 1e-12 ? 1 : Math.pow(1 + discountRate, -horizonYears);

  const vehicle = params.vehicles[alt];
  const label =
    alt === 'diesel'
      ? getDieselLabel(params.general.biodiesel_blend.value)
      : FUEL_THEME[alt].label;

  const rawConsumption = resolveVehicleConsumption(params, alt);
  const chargingEfficiency =
    alt === 'eletrico' ? vehicle.charging_efficiency?.value : undefined;
  const effectiveConsumption =
    chargingEfficiency !== undefined
      ? rawConsumption * chargingEfficiency
      : rawConsumption;

  const biomethaneDerivation =
    alt === 'biometano'
      ? {
          gnvConsumption: params.vehicles.gnv.consumption?.value ?? 0,
          bioLhv: params.vehicles.biometano.energy_density?.value ?? 0,
          gnvLhv: params.vehicles.gnv.energy_density?.value ?? 0,
        }
      : undefined;

  const arla =
    alt === 'diesel'
      ? {
          ratio: vehicle.arla_consumption_ratio?.value ?? 0,
          price: params.general.arla_price.value,
          costPerKm: result.arlaCostPerKm,
        }
      : undefined;

  const vehiclePurchasePrice = result.tcoBreakdown.vehiclePurchasePrice;
  const infrastructureCapexUnit = result.tcoBreakdown.infrastructureCapexUnit;
  const infrastructureCapexTotal = Math.max(
    0,
    vehicle.infrastructure_capex_base?.value ?? 0
  );
  const infrastructureCapexFixedPerVehicle =
    result.tcoBreakdown.infrastructureCapexFixedPerVehicle;
  const infrastructureCapexPerVehicle = result.tcoBreakdown.infrastructureCapex;
  const depotPower =
    alt === 'eletrico' ? calculateDepotPower(params, safeFleet) : undefined;
  const residualValueRatio = vehicle.residual_value_ratio.value;
  const nominalResidualValue = residualValueRatio * vehiclePurchasePrice;

  // Build year-by-year Present Value ledger (per vehicle)
  const initialOutflow = vehiclePurchasePrice + infrastructureCapexPerVehicle;
  const ledgerRows: TcoLedgerRow[] = [];
  let cumulativePv = initialOutflow;

  ledgerRows.push({
    id: 'capex-0',
    year: 0,
    label:
      infrastructureCapexPerVehicle > 0
        ? 'Aquisição (V₀) + Infra/un'
        : 'Aquisição do veículo (V₀)',
    kind: 'capex',
    nominalFlow: initialOutflow,
    discountFactor: 1,
    presentValue: initialOutflow,
    cumulativePv,
  });

  for (let year = 1; year <= horizonYears; year++) {
    const discountFactor =
      Math.abs(discountRate) < 1e-12 ? 1 : Math.pow(1 + discountRate, -year);
    const presentValue = result.annualOperationalCost * discountFactor;
    cumulativePv += presentValue;
    ledgerRows.push({
      id: `opex-${year}`,
      year,
      label: `Operação anual (OPEX)`,
      kind: 'opex',
      nominalFlow: result.annualOperationalCost,
      discountFactor,
      presentValue,
      cumulativePv,
    });
  }

  const pvResidualOutflow = -result.tcoBreakdown.pvResidual;
  cumulativePv += pvResidualOutflow;
  ledgerRows.push({
    id: `residual-${horizonYears}`,
    year: horizonYears,
    label: `Revenda residual (${Math.round(residualValueRatio * 100)}%)`,
    kind: 'residual',
    nominalFlow: -nominalResidualValue,
    discountFactor: residualDiscountFactor,
    presentValue: pvResidualOutflow,
    cumulativePv,
  });

  const directNominalTotal = ledgerRows.reduce((acc, row) => acc + row.nominalFlow, 0);
  const directTcoPerVehicle =
    result.tcoBreakdown.netInvestment + result.tcoBreakdown.pvOperational;
  const payloadCapacityCostPv = result.tcoBreakdown.pvPayloadCapacity ?? 0;

  if (payloadCapacityCostPv > 1e-6 && result.payloadCapacity) {
    const mult = result.payloadCapacity.multiplier;
    const nominalPayloadAdj = directNominalTotal * (mult - 1);
    cumulativePv += payloadCapacityCostPv;
    ledgerRows.push({
      id: 'payload-capacity',
      year: horizonYears,
      label: `Custo de carga útil (NREL V13: +${formatNumber(result.payloadCapacity.extraCostPct, 1)}%)`,
      kind: 'payload',
      nominalFlow: nominalPayloadAdj,
      discountFactor: 1,
      presentValue: payloadCapacityCostPv,
      cumulativePv,
    });
  }

  const ledgerTotals = ledgerRows.reduce(
    (acc, row) => ({
      nominalFlow: acc.nominalFlow + row.nominalFlow,
      presentValue: acc.presentValue + row.presentValue,
    }),
    { nominalFlow: 0, presentValue: 0 }
  );

  return {
    alt,
    label,
    fleetSize: safeFleet,
    horizonYears,
    discountRate,
    annualDistanceKm,
    pvifa,
    residualDiscountFactor,
    energyPrice: vehicle.energy_price.value,
    energyUnit: ENERGY_UNITS[alt].energy,
    rawConsumption,
    effectiveConsumption,
    consumptionUnit: ENERGY_UNITS[alt].consumption,
    biomethaneDerivation,
    chargingEfficiency,
    arla,
    energyCostPerKm: result.energyCostPerKm,
    arlaCostPerKm: result.arlaCostPerKm,
    maintenanceCostPerKm: result.maintenanceCostPerKm,
    operationalCostPerKm: result.operationalCostPerKm,
    annualOperationalCost: result.annualOperationalCost,
    pvEnergy: result.tcoBreakdown.pvEnergy,
    pvArla: result.tcoBreakdown.pvArla,
    pvMaintenance: result.tcoBreakdown.pvMaintenance,
    pvOperational: result.tcoBreakdown.pvOperational,
    vehiclePurchasePrice,
    infrastructureCapexUnit,
    infrastructureCapexTotal,
    infrastructureCapexFixedPerVehicle,
    infrastructureCapexPerVehicle,
    depotPower,
    residualValueRatio,
    nominalResidualValue,
    pvResidual: result.tcoBreakdown.pvResidual,
    netInvestment: result.tcoBreakdown.netInvestment,
    directTcoPerVehicle,
    payloadCapacity: result.payloadCapacity,
    tcoPerVehicle: result.tco,
    tcoFleet: result.tco * safeFleet,
    nominalTotalKm: annualDistanceKm * horizonYears,
    levelizedKm: result.levelizedKm,
    levelizedCostPerKm: result.levelizedCostPerKm,
    ledgerRows,
    ledgerTotals,
  };
}
