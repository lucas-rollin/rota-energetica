import type { GlobalBenchmarksCatalog } from '../types/catalogs';
import type { SimulationParameters } from '../types/parameters';
import type { SimulationResults } from '../types/scenario';
import { resolveVehicleConsumption } from './cost';
import { simulate } from './simulator';

export interface GlobalWtwBarRow {
  key: 'br-bev' | 'eu-bev' | 'us-bev' | 'cn-bev' | 'br-diesel';
  regionCode: string;
  isElectric: boolean;
  isBrazil: boolean;
  gridCarbonIntensityGKwh: number | null;
  gridReferenceYear: number | null;
  emissionsGPerKm: number;
}

export interface GlobalWtwComparison {
  bevConsumptionKmPerKwh: number;
  bevChargingEfficiency: number;
  gridKwhPerKm: number;
  dieselEmissionsGPerKm: number;
  rows: GlobalWtwBarRow[];
}

/**
 * Derive regional BEV WtW emissions (gCO2eq/km) from each grid's carbon intensity
 * using the active simulator's electric tractor profile, ensuring exact BR BEV parity.
 */
export function calculateGlobalGridWtw(
  regions: GlobalBenchmarksCatalog['regions'],
  params: SimulationParameters,
  precomputedResults?: SimulationResults
): GlobalWtwComparison {
  const results = precomputedResults ?? simulate(params);
  const bevConsumptionKmPerKwh = resolveVehicleConsumption(params, 'eletrico');
  const bevChargingEfficiency =
    params.vehicles.eletrico.charging_efficiency?.value ?? 0.9;
  if (!Number.isFinite(bevChargingEfficiency) || bevChargingEfficiency <= 0) {
    throw new Error(
      `Electric charging efficiency must be positive (received: ${bevChargingEfficiency})`
    );
  }
  const effectiveKmPerKwh = bevConsumptionKmPerKwh * bevChargingEfficiency;
  const gridKwhPerKm = 1 / effectiveKmPerKwh;
  const dieselEmissionsGPerKm = results.diesel.emissionsGPerKm;

  const br = regions.brasil;
  const eu = regions.uniao_europeia;
  const us = regions.estados_unidos;
  const cn = regions.china;

  const rows: GlobalWtwBarRow[] = [
    {
      key: 'br-bev',
      regionCode: br.code,
      isElectric: true,
      isBrazil: true,
      gridCarbonIntensityGKwh: results.eletrico.effectiveCarbonIntensity * 3.6,
      gridReferenceYear: br.grid_reference_year,
      emissionsGPerKm: results.eletrico.emissionsGPerKm,
    },
    {
      key: 'eu-bev',
      regionCode: eu.code,
      isElectric: true,
      isBrazil: false,
      gridCarbonIntensityGKwh: eu.grid_carbon_intensity_g_kwh,
      gridReferenceYear: eu.grid_reference_year,
      emissionsGPerKm: eu.grid_carbon_intensity_g_kwh * gridKwhPerKm,
    },
    {
      key: 'us-bev',
      regionCode: us.code,
      isElectric: true,
      isBrazil: false,
      gridCarbonIntensityGKwh: us.grid_carbon_intensity_g_kwh,
      gridReferenceYear: us.grid_reference_year,
      emissionsGPerKm: us.grid_carbon_intensity_g_kwh * gridKwhPerKm,
    },
    {
      key: 'cn-bev',
      regionCode: cn.code,
      isElectric: true,
      isBrazil: false,
      gridCarbonIntensityGKwh: cn.grid_carbon_intensity_g_kwh,
      gridReferenceYear: cn.grid_reference_year,
      emissionsGPerKm: cn.grid_carbon_intensity_g_kwh * gridKwhPerKm,
    },
    {
      key: 'br-diesel',
      regionCode: 'BR',
      isElectric: false,
      isBrazil: true,
      gridCarbonIntensityGKwh: null,
      gridReferenceYear: null,
      emissionsGPerKm: dieselEmissionsGPerKm,
    },
  ];

  return {
    bevConsumptionKmPerKwh,
    bevChargingEfficiency,
    gridKwhPerKm,
    dieselEmissionsGPerKm,
    rows,
  };
}
