import type { AlternativeId } from './parameters';

export interface PayloadCapacityOptions {
  /** When true, monetizes net payload loss via NREL V13 §2.3.3 ("Buy" method). */
  enabled: boolean;
  /** Nominal Diesel baseline payload (kg), e.g. 30,000 kg for 6×2 3-axle carreta (V10). */
  dieselPayloadKg: number;
}

export interface PayloadCapacityImpact {
  enabled: boolean;
  dieselPayloadKg: number;
  effectivePayloadKg: number;
  /** Equivalent fleet multiplier M = P_diesel / (P_diesel + Δm) (1.0 when inactive or Δm >= 0). */
  multiplier: number;
  /** Percentage TCO uplift ((M - 1) × 100). */
  extraCostPct: number;
  /** Present Value of capacity cost added to TCO (= directTco × (M - 1)). */
  capacityCostPv: number;
}

export interface TcoBreakdown {
  /** Initial acquisition cost of the vehicle (V₀, BRL) */
  vehiclePurchasePrice: number;
  /** Total base/garage infrastructure CAPEX allocated per vehicle (I_unit + I_base / N, BRL) */
  infrastructureCapex: number;
  /** Per-vehicle bay/charger/dispenser infrastructure CAPEX (I_unit, BRL) */
  infrastructureCapexUnit: number;
  /** Shared fixed depot infrastructure CAPEX diluted by fleet size (I_base / N, BRL) */
  infrastructureCapexFixedPerVehicle: number;
  /** Present Value of all operational costs (energy + DEF/ARLA + maintenance) */
  pvOperational: number;
  /** Present Value of fuel or electricity expenditures */
  pvEnergy: number;
  /** Present Value of DEF/ARLA 32 expenditures */
  pvArla: number;
  /** Present Value of maintenance and tire costs */
  pvMaintenance: number;
  /** Present Value of the residual vehicle value at horizon year h */
  pvResidual: number;
  /** Discounted net investment cost (V₀ + Infra_base/N - PV residual) */
  netInvestment: number;
  /** Optional Present Value capacity cost for weight-limited payload loss (NREL V13 §2.3.3, 0 when off) */
  pvPayloadCapacity: number;
}

export interface MetricComparison {
  /** Absolute difference relative to Diesel B baseline (value - base) */
  diff: number;
  /** Percentage difference relative to Diesel B baseline ((value - base) / base * 100) */
  pct: number;
}

export interface ScenarioResult {
  alternativeId: AlternativeId;
  label: string;

  /** Energy/fuel cost per kilometer (BRL/km) */
  energyCostPerKm: number;
  /** DEF/ARLA 32 cost per kilometer (BRL/km, zero for non-diesel alternatives) */
  arlaCostPerKm: number;
  /** Maintenance and tire cost per kilometer (BRL/km) */
  maintenanceCostPerKm: number;
  /** Total undiscounted operational cost per kilometer (BRL/km) */
  operationalCostPerKm: number;
  /** Annual operational expenditure (BRL/year = operationalCostPerKm × D) */
  annualOperationalCost: number;

  /** Detailed breakdown of TCO components in Present Value */
  tcoBreakdown: TcoBreakdown;
  /** Discounted Total Cost of Ownership (direct TCO + optional payload capacity cost) */
  tco: number;

  /** Discounted levelized kilometers over the financial horizon */
  levelizedKm: number;
  /** Levelized cost per kilometer (BRL/km = TCO / levelizedKm) */
  levelizedCostPerKm: number;

  /** Effective Well-to-Wheel carbon intensity (gCO₂eq/MJ) */
  effectiveCarbonIntensity: number;
  /** Energy consumption per kilometer (MJ/km) */
  energyMjPerKm: number;
  /** Well-to-wheel greenhouse gas emissions per kilometer (gCO₂eq/km) */
  emissionsGPerKm: number;
  /** Total annual emissions (tCO₂eq/year = D × emissionsGPerKm / 1,000,000) */
  annualEmissionsTon: number;

  /** Tare / payload penalty under Lei da Balança (kg vs diesel baseline) */
  payloadPenaltyKg?: number;
  /** Optional weight-limited payload capacity impact (NREL V13 §2.3.3) */
  payloadCapacity?: PayloadCapacityImpact;

  /** Metric comparisons (absolute and percentage) against Diesel B baseline */
  deltas?: {
    operationalCostPerKm: MetricComparison;
    tco: MetricComparison;
    annualEmissionsTon: MetricComparison;
  };
}

export type SimulationResults = Record<AlternativeId, ScenarioResult>;
