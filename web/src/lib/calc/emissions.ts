import type { SimulationParameters } from '../types/parameters';

export interface EmissionsResult {
  /** Effective carbon intensity of energy source (gCO₂eq/MJ) */
  effectiveCarbonIntensity: number;
  /** Energy consumption per kilometer (MJ/km) */
  energyMjPerKm: number;
  /** Greenhouse gas emissions per kilometer (gCO₂eq/km) */
  emissionsGPerKm: number;
  /** Total annual emissions (tCO₂eq/year) */
  annualEmissionsTon: number;
  /** Fossil vs biogenic decomposition for blended Diesel B */
  dieselBreakdown?: {
    fossilShare: number;
    biodieselShare: number;
    fossilIntensity: number;
    biodieselIntensity: number;
    fossilEmissionsGPerKm: number;
    biodieselEmissionsGPerKm: number;
  };
}

export interface CalculateEmissionsParams {
  /** Energy density or lower heating value (PCI, MJ/L, MJ/m³, or MJ/kWh) */
  energyDensity: number;
  /** Effective fuel economy (km/unit, factoring in charging efficiency for EV) */
  effectiveConsumption: number;
  /** Stated carbon intensity (gCO₂eq/MJ) */
  carbonIntensity: number;
  /** Average annual driving distance (km/year) */
  annualDistanceKm: number;
  /** Flag indicating Diesel B to compute weighted fossil/biodiesel blend */
  isDiesel?: boolean;
  /** Biodiesel blend mandate fraction (decimal fraction, e.g. 0.15) */
  biodieselBlend?: number;
  /** Well-to-wheel carbon intensity of fossil diesel (gCO₂eq/MJ) */
  dieselFossilCarbonIntensity?: number;
  /** Well-to-wheel carbon intensity of biodiesel (gCO₂eq/MJ) */
  biodieselCarbonIntensity?: number;
}

/** BEN/EPE reference Lower Heating Value (PCI) for pure fossil Diesel A (MJ/L). */
export const BEN_DIESEL_FOSSIL_LHV_MJ_PER_L = 35.5;

/** BEN/EPE reference Lower Heating Value (PCI) for pure Biodiesel B100 (MJ/L). */
export const BEN_BIODIESEL_LHV_MJ_PER_L = 33.14;

export interface DieselBBlendEnergyShares {
  /** Volumetric fraction of fossil Diesel A (1 - b) */
  fossilVolumeShare: number;
  /** Volumetric fraction of biodiesel B100 (b) */
  biodieselVolumeShare: number;
  /** Energy fraction of fossil Diesel A in the blend */
  fossilEnergyShare: number;
  /** Energy fraction of biodiesel B100 in the blend */
  biodieselEnergyShare: number;
  /** Weighted volumetric Lower Heating Value of the blend (MJ/L) */
  blendedLhvMjPerL: number;
}

/**
 * Converts a volumetric biodiesel mandate fraction (v/v) into energy shares
 * using BEN/EPE Lower Heating Values (35.50 MJ/L Diesel A; 33.14 MJ/L Biodiesel B100).
 */
export function calculateDieselBBlendEnergyShares(
  biodieselBlend: number,
  dieselFossilLhv: number = BEN_DIESEL_FOSSIL_LHV_MJ_PER_L,
  biodieselLhv: number = BEN_BIODIESEL_LHV_MJ_PER_L
): DieselBBlendEnergyShares {
  const fossilVolumeShare = 1 - biodieselBlend;
  const biodieselVolumeShare = biodieselBlend;
  const blendedLhvMjPerL =
    fossilVolumeShare * dieselFossilLhv + biodieselVolumeShare * biodieselLhv;
  const biodieselEnergyShare =
    blendedLhvMjPerL > 0
      ? (biodieselVolumeShare * biodieselLhv) / blendedLhvMjPerL
      : biodieselBlend;
  const fossilEnergyShare = 1 - biodieselEnergyShare;

  return {
    fossilVolumeShare,
    biodieselVolumeShare,
    fossilEnergyShare,
    biodieselEnergyShare,
    blendedLhvMjPerL,
  };
}

/**
 * Calculates energy-weighted carbon intensity for commercial Diesel B blend:
 * I_dieselB = e_fossil × I_fossil + e_biodiesel × I_biodiesel
 * where e_biodiesel converts the volumetric blend b (v/v) to energy basis via BEN/EPE PCIs.
 */
export function calculateDieselBBlendIntensity(
  biodieselBlend: number,
  fossilIntensity: number,
  biodieselIntensity: number,
  dieselFossilLhv: number = BEN_DIESEL_FOSSIL_LHV_MJ_PER_L,
  biodieselLhv: number = BEN_BIODIESEL_LHV_MJ_PER_L
): number {
  const { fossilEnergyShare, biodieselEnergyShare } = calculateDieselBBlendEnergyShares(
    biodieselBlend,
    dieselFossilLhv,
    biodieselLhv
  );
  return fossilEnergyShare * fossilIntensity + biodieselEnergyShare * biodieselIntensity;
}

/**
 * Derives Diesel B volumetric Lower Heating Value (MJ/L) from `general.biodiesel_blend`.
 */
export function resolveDieselEnergyDensity(params: SimulationParameters): number {
  return calculateDieselBBlendEnergyShares(params.general.biodiesel_blend.value)
    .blendedLhvMjPerL;
}

/**
 * Derives Diesel B energy-weighted WtW carbon intensity (gCO₂eq/MJ).
 */
export function resolveDieselCarbonIntensity(params: SimulationParameters): number {
  const g = params.general;
  return calculateDieselBBlendIntensity(
    g.biodiesel_blend.value,
    g.diesel_fossil_carbon_intensity.value,
    g.biodiesel_carbon_intensity.value
  );
}

/**
 * Calculates specific energy consumption and well-to-wheel emissions
 * according to methodology §5.2.
 */
export function calculateEmissions(params: CalculateEmissionsParams): EmissionsResult {
  const {
    energyDensity,
    effectiveConsumption,
    carbonIntensity,
    annualDistanceKm,
    isDiesel = false,
    biodieselBlend,
    dieselFossilCarbonIntensity,
    biodieselCarbonIntensity,
  } = params;

  if (effectiveConsumption <= 0) {
    throw new Error(
      `Effective consumption must be positive (received: ${effectiveConsumption})`
    );
  }

  // Energy consumption per km: MJ/km = LHV / C_effective
  const energyMjPerKm = energyDensity / effectiveConsumption;

  let effectiveCarbonIntensity = carbonIntensity;
  let dieselBreakdown: EmissionsResult['dieselBreakdown'] | undefined;

  if (
    isDiesel &&
    biodieselBlend !== undefined &&
    dieselFossilCarbonIntensity !== undefined &&
    biodieselCarbonIntensity !== undefined
  ) {
    const { fossilEnergyShare, biodieselEnergyShare } =
      calculateDieselBBlendEnergyShares(biodieselBlend);

    const fossilIntensity = fossilEnergyShare * dieselFossilCarbonIntensity;
    const biodieselIntensity = biodieselEnergyShare * biodieselCarbonIntensity;
    effectiveCarbonIntensity = fossilIntensity + biodieselIntensity;

    dieselBreakdown = {
      fossilShare: fossilEnergyShare,
      biodieselShare: biodieselEnergyShare,
      fossilIntensity,
      biodieselIntensity,
      fossilEmissionsGPerKm: energyMjPerKm * fossilIntensity,
      biodieselEmissionsGPerKm: energyMjPerKm * biodieselIntensity,
    };
  }

  // Emissions per km: gCO₂eq/km = MJ/km × gCO₂eq/MJ
  const emissionsGPerKm = energyMjPerKm * effectiveCarbonIntensity;

  // Annual emissions: tCO₂eq/year = (D × gCO₂eq/km) / 1,000,000
  const annualEmissionsTon = (annualDistanceKm * emissionsGPerKm) / 1_000_000;

  return {
    effectiveCarbonIntensity,
    energyMjPerKm,
    emissionsGPerKm,
    annualEmissionsTon,
    dieselBreakdown,
  };
}
