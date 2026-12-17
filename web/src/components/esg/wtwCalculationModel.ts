import {
  BEN_BIODIESEL_LHV_MJ_PER_L,
  BEN_DIESEL_FOSSIL_LHV_MJ_PER_L,
  calculateDieselBBlendEnergyShares,
  resolveVehicleConsumption,
  resolveVehicleEnergyDensity,
} from '../../lib/calc';
import { FUEL_THEME, getDieselLabel } from '../../lib/theme/fuels';
import type { AlternativeId, SimulationParameters } from '../../lib/types/parameters';
import type { SimulationResults } from '../../lib/types/scenario';

export interface WtwDieselBlendBreakdown {
  biodieselBlend: number;
  fossilVolumeShare: number;
  biodieselVolumeShare: number;
  fossilLhv: number;
  biodieselLhv: number;
  blendedLhv: number;
  fossilEnergyShare: number;
  biodieselEnergyShare: number;
  fossilCarbonIntensity: number;
  biodieselCarbonIntensity: number;
  fossilWeightedIntensity: number;
  biodieselWeightedIntensity: number;
  fossilEmissionsGPerKm: number;
  biodieselEmissionsGPerKm: number;
}

export interface WtwCalculationBreakdown {
  alt: AlternativeId;
  label: string;
  fleetSize: number;
  annualDistanceKm: number;
  energyUnit: string;
  consumptionUnit: string;
  lhvUnit: string;

  // Step 1 — Energy demand per km (MJ/km)
  energyDensity: number;
  rawConsumption: number;
  effectiveConsumption: number;
  energyMjPerKm: number;
  dieselEnergyMjPerKm: number;
  energyVsDieselPct: number;
  efficiencyMultipleVsDiesel: number;
  biomethaneDerivation?: {
    gnvConsumption: number;
    bioLhv: number;
    gnvLhv: number;
  };
  chargingEfficiency?: number;

  // Step 2 — WtW carbon intensity (gCO₂eq/MJ)
  carbonIntensityGPerMj: number;
  dieselCarbonIntensityGPerMj: number;
  intensityDeltaVsDieselPct: number;
  dieselBlend?: WtwDieselBlendBreakdown;

  // Step 3 — WtW emissions per km (gCO₂eq/km) & fleet annual reference
  emissionsGPerKm: number;
  dieselEmissionsGPerKm: number;
  emissionsDeltaVsDieselGPerKm: number;
  emissionsDeltaVsDieselPct: number;
  annualEmissionsPerVehicleTon: number;
  annualEmissionsFleetTon: number;

  // Source IDs for quick provenance badges
  sources: {
    consumption?: string;
    energyDensity?: string;
    carbonIntensity?: string;
    biodieselBlend?: string;
    dieselFossilIntensity?: string;
    biodieselIntensity?: string;
  };
}

const ENERGY_UNITS: Record<
  AlternativeId,
  { energy: string; consumption: string; lhv: string }
> = {
  diesel: { energy: 'L', consumption: 'km/L', lhv: 'MJ/L' },
  gnv: { energy: 'm³', consumption: 'km/m³', lhv: 'MJ/m³' },
  biometano: { energy: 'm³', consumption: 'km/m³', lhv: 'MJ/m³' },
  eletrico: { energy: 'kWh', consumption: 'km/kWh', lhv: 'MJ/kWh' },
};

/**
 * Assembles every intermediate term for Well-to-Wheel (WtW) emissions per km
 * and per MJ so the modal displays live-substituted formulas that reconcile
 * exactly with `ScenarioResult.energyMjPerKm`, `effectiveCarbonIntensity`,
 * `emissionsGPerKm`, and `annualEmissionsTon`.
 */
export function buildWtwCalculationBreakdown(
  params: SimulationParameters,
  results: SimulationResults,
  alt: AlternativeId,
  fleetSize = 1,
  annualDistanceKm?: number
): WtwCalculationBreakdown {
  const safeFleet = Math.max(1, Math.round(fleetSize));
  const effectiveAnnualDistanceKm =
    annualDistanceKm ?? params.general.annual_distance_km.value;

  const result = results[alt];
  const dieselResult = results.diesel;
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

  const energyDensity = resolveVehicleEnergyDensity(params, alt);
  const energyMjPerKm = result.energyMjPerKm;
  const dieselEnergyMjPerKm = dieselResult.energyMjPerKm;
  const energyVsDieselPct =
    dieselEnergyMjPerKm > 0 ? (energyMjPerKm / dieselEnergyMjPerKm - 1) * 100 : 0;
  const efficiencyMultipleVsDiesel =
    energyMjPerKm > 0 ? dieselEnergyMjPerKm / energyMjPerKm : 0;

  const biomethaneDerivation =
    alt === 'biometano'
      ? {
          gnvConsumption: params.vehicles.gnv.consumption?.value ?? 0,
          bioLhv: params.vehicles.biometano.energy_density?.value ?? 0,
          gnvLhv: params.vehicles.gnv.energy_density?.value ?? 0,
        }
      : undefined;

  let dieselBlend: WtwDieselBlendBreakdown | undefined;
  if (alt === 'diesel') {
    const biodieselBlend = params.general.biodiesel_blend.value;
    const fossilCarbonIntensity = params.general.diesel_fossil_carbon_intensity.value;
    const biodieselCarbonIntensity = params.general.biodiesel_carbon_intensity.value;
    const shares = calculateDieselBBlendEnergyShares(biodieselBlend);
    const fossilWeightedIntensity = shares.fossilEnergyShare * fossilCarbonIntensity;
    const biodieselWeightedIntensity =
      shares.biodieselEnergyShare * biodieselCarbonIntensity;

    dieselBlend = {
      biodieselBlend,
      fossilVolumeShare: shares.fossilVolumeShare,
      biodieselVolumeShare: shares.biodieselVolumeShare,
      fossilLhv: BEN_DIESEL_FOSSIL_LHV_MJ_PER_L,
      biodieselLhv: BEN_BIODIESEL_LHV_MJ_PER_L,
      blendedLhv: shares.blendedLhvMjPerL,
      fossilEnergyShare: shares.fossilEnergyShare,
      biodieselEnergyShare: shares.biodieselEnergyShare,
      fossilCarbonIntensity,
      biodieselCarbonIntensity,
      fossilWeightedIntensity,
      biodieselWeightedIntensity,
      fossilEmissionsGPerKm: energyMjPerKm * fossilWeightedIntensity,
      biodieselEmissionsGPerKm: energyMjPerKm * biodieselWeightedIntensity,
    };
  }

  const carbonIntensityGPerMj = result.effectiveCarbonIntensity;
  const dieselCarbonIntensityGPerMj = dieselResult.effectiveCarbonIntensity;
  const intensityDeltaVsDieselPct =
    dieselCarbonIntensityGPerMj > 0
      ? ((carbonIntensityGPerMj - dieselCarbonIntensityGPerMj) /
          dieselCarbonIntensityGPerMj) *
        100
      : 0;

  const emissionsGPerKm = result.emissionsGPerKm;
  const dieselEmissionsGPerKm = dieselResult.emissionsGPerKm;
  const emissionsDeltaVsDieselGPerKm = emissionsGPerKm - dieselEmissionsGPerKm;
  const emissionsDeltaVsDieselPct =
    dieselEmissionsGPerKm > 0
      ? (emissionsDeltaVsDieselGPerKm / dieselEmissionsGPerKm) * 100
      : 0;

  const annualEmissionsPerVehicleTon =
    (effectiveAnnualDistanceKm * emissionsGPerKm) / 1_000_000;
  const annualEmissionsFleetTon = annualEmissionsPerVehicleTon * safeFleet;

  const units = ENERGY_UNITS[alt];

  return {
    alt,
    label,
    fleetSize: safeFleet,
    annualDistanceKm: effectiveAnnualDistanceKm,
    energyUnit: units.energy,
    consumptionUnit: units.consumption,
    lhvUnit: units.lhv,

    energyDensity,
    rawConsumption,
    effectiveConsumption,
    energyMjPerKm,
    dieselEnergyMjPerKm,
    energyVsDieselPct,
    efficiencyMultipleVsDiesel,
    biomethaneDerivation,
    chargingEfficiency,

    carbonIntensityGPerMj,
    dieselCarbonIntensityGPerMj,
    intensityDeltaVsDieselPct,
    dieselBlend,

    emissionsGPerKm,
    dieselEmissionsGPerKm,
    emissionsDeltaVsDieselGPerKm,
    emissionsDeltaVsDieselPct,
    annualEmissionsPerVehicleTon,
    annualEmissionsFleetTon,

    sources: {
      consumption:
        alt === 'biometano'
          ? params.vehicles.gnv.consumption?.source_id
          : vehicle.consumption?.source_id,
      energyDensity:
        alt === 'diesel'
          ? (params.vehicles.gnv.energy_density?.source_id ?? 'E08')
          : vehicle.energy_density?.source_id,
      carbonIntensity: vehicle.carbon_intensity?.source_id,
      biodieselBlend: params.general.biodiesel_blend.source_id,
      dieselFossilIntensity: params.general.diesel_fossil_carbon_intensity.source_id,
      biodieselIntensity: params.general.biodiesel_carbon_intensity.source_id,
    },
  };
}
