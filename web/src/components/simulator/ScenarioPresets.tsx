import React from 'react';
import { SlidersHorizontal } from 'lucide-react';
import {
  BUS_BEV_INFRA_UNIT_REF,
  getIllustrativeBevDepotCapex,
} from '../../lib/calc/depotPower';
import type { SimulationParameters, VehicleSegmentId } from '../../lib/types/parameters';
import { formatNumber } from '../../lib/utils/format';

export const LONG_HAUL_ANNUAL_KM = 140_000;
export const REGIONAL_ANNUAL_KM = 50_000;
export const AGRO_ANNUAL_KM = 110_000;
export const AGRO_BIOMETHANE_PRICE = 3.2;
export const BUS_BRT_ANNUAL_KM = 105_000;
export const BUS_MUNICIPAL_BIOMETHANE_PRICE = 3.5;
export const BUS_DEPOT_120_FLEET_SIZE = 120;
export const BUS_DEPOT_120_BEV_UNIT_CAPEX = BUS_BEV_INFRA_UNIT_REF;
export const BUS_DEPOT_120_BEV_FIXED_CAPEX = getIllustrativeBevDepotCapex(
  'bus',
  'hv_required',
  BUS_DEPOT_120_FLEET_SIZE
).fixedCapex;
export const BUS_DEPOT_120_GAS_FIXED_CAPEX = 6_000_000;
export const GARAGE_TG6_GNV_PRICE = 3.12;
export const GARAGE_TG6_INFRA_CAPEX = 1_200_000;
export const GARAGE_TG6_FLEET_SIZE = 20;
export const FLEET_PINNED_PRESET_IDS = new Set(['gnv-garage-tg6', 'bus-depot-120']);
export const AGRO_BIOMETHANE_NOTES =
  'Premissa ilustrativa de biometano próprio ou contrato direto em usina agroindustrial (R$ 3,20/m³, editável), sem série oficial ANP em bomba.';
export const BUS_MUNICIPAL_BIOMETHANE_NOTES =
  'Premissa ilustrativa de biometano em contrato municipal/aterro sanitário para transporte coletivo (R$ 3,50/m³, editável), sem série oficial ANP em bomba.';
export const GARAGE_TG6_GNV_NOTES =
  'Tarifa final com tributos (TG6 Frotista SCGÁS) na entrada da garagem (Res. ARESC nº 410/2026, vigência jul/2026: R$ 3,1165/m³ com ICMS 12% e PIS/COFINS 9,25%; exclui energia elétrica de compressão interna).';

function formatDistanceBadge(annualKm: number): string {
  if (!Number.isFinite(annualKm)) return '-';
  const thousands = annualKm / 1000;
  if (Number.isInteger(thousands)) {
    return `${thousands}k km/ano`;
  }
  return `${formatNumber(thousands, 1)}k km/ano`;
}

function formatBiomethanePriceBadge(price: number): string {
  return `Bio R$ ${formatNumber(price, 2)}/m³`;
}

function formatGnvPriceBadge(price: number): string {
  return `GNV R$ ${formatNumber(price, 2)}/m³`;
}

export interface ScenarioPreset {
  id: string;
  label: string;
  getBadge: (defaults: SimulationParameters) => string;
  description: string;
  recommendedFleetSize?: number;
  apply: (defaults: SimulationParameters) => SimulationParameters;
}

interface ScenarioPresetsProps {
  defaults: SimulationParameters;
  segment?: VehicleSegmentId;
  onApplyPreset: (
    newParams: SimulationParameters,
    presetId: string,
    recommendedFleetSize?: number
  ) => void;
  activePresetId: string | null;
}

const TRUCK_PRESETS: ScenarioPreset[] = [
  {
    id: 'default',
    label: 'Padrão SC',
    getBadge: (def) => formatDistanceBadge(def.general.annual_distance_km.value),
    description:
      'Operação média rodoviária em Santa Catarina com preços e parâmetros originais.',
    apply: (def) => structuredClone(def),
  },
  {
    id: 'long-haul',
    label: 'Longa Distância',
    getBadge: () => formatDistanceBadge(LONG_HAUL_ANNUAL_KM),
    description:
      'Rotas rodoviárias intensivas (BR-101 / Grãos) onde a economia por km é maximizada.',
    apply: (def) => {
      const p = structuredClone(def);
      p.general.annual_distance_km.value = LONG_HAUL_ANNUAL_KM;
      return p;
    },
  },
  {
    id: 'regional',
    label: 'Regional',
    getBadge: () => formatDistanceBadge(REGIONAL_ANNUAL_KM),
    description:
      'Operação de tiro curto com retorno diário à base e menor rodagem anual.',
    apply: (def) => {
      const p = structuredClone(def);
      p.general.annual_distance_km.value = REGIONAL_ANNUAL_KM;
      return p;
    },
  },
  {
    id: 'biomethane-agro',
    label: 'Agro / Usina',
    getBadge: () => formatBiomethanePriceBadge(AGRO_BIOMETHANE_PRICE),
    description:
      'Operação sucroalcooleira ou de suinocultura com biometano próprio a preço de custo.',
    apply: (def) => {
      const p = structuredClone(def);
      p.general.annual_distance_km.value = AGRO_ANNUAL_KM;
      p.vehicles.biometano.energy_price.value = AGRO_BIOMETHANE_PRICE;
      p.vehicles.biometano.energy_price.badge = 'Ilustrativa';
      p.vehicles.biometano.energy_price.notes = AGRO_BIOMETHANE_NOTES;
      return p;
    },
  },
  {
    id: 'gnv-garage-tg6',
    label: 'Garagem SC (TG6)',
    getBadge: () =>
      `${formatGnvPriceBadge(GARAGE_TG6_GNV_PRICE)} · ${GARAGE_TG6_FLEET_SIZE} un`,
    description:
      'GNV na garagem via tarifa TG6 SCGÁS (R$ 3,12/m³) + compressor ilustrativo de R$ 1,2 mi (I18) diluído em 20 veículos (sem energia de compressão).',
    recommendedFleetSize: GARAGE_TG6_FLEET_SIZE,
    apply: (def) => {
      const p = structuredClone(def);
      p.vehicles.gnv.energy_price.value = GARAGE_TG6_GNV_PRICE;
      p.vehicles.gnv.energy_price.source_id = 'P09';
      p.vehicles.gnv.energy_price.badge = 'Primária';
      p.vehicles.gnv.energy_price.notes = GARAGE_TG6_GNV_NOTES;
      if (p.vehicles.gnv.infrastructure_capex_base) {
        p.vehicles.gnv.infrastructure_capex_base.value = GARAGE_TG6_INFRA_CAPEX;
      }
      return p;
    },
  },
];

export const PRESETS: ScenarioPreset[] = TRUCK_PRESETS;

export const BUS_PRESETS: ScenarioPreset[] = [
  {
    id: 'default',
    label: 'Urbano Padrão SC',
    getBadge: (def) => formatDistanceBadge(def.general.annual_distance_km.value),
    description:
      'Operação urbana típica em Santa Catarina com chassis Scania K 4×2 encarroçados (10 anos) e tarifas padrão.',
    apply: (def) => structuredClone(def),
  },
  {
    id: 'gnv-garage-tg6',
    label: 'Garagem SC (TG6)',
    getBadge: () =>
      `${formatGnvPriceBadge(GARAGE_TG6_GNV_PRICE)} · ${GARAGE_TG6_FLEET_SIZE} un`,
    description:
      'GNV canalizado na garagem via tarifa TG6 SCGÁS (R$ 3,12/m³) + compressor ilustrativo de R$ 1,2 mi (I18) diluído em 20 ônibus (sem energia de compressão).',
    recommendedFleetSize: GARAGE_TG6_FLEET_SIZE,
    apply: (def) => {
      const p = structuredClone(def);
      p.vehicles.gnv.energy_price.value = GARAGE_TG6_GNV_PRICE;
      p.vehicles.gnv.energy_price.source_id = 'P09';
      p.vehicles.gnv.energy_price.badge = 'Primária';
      p.vehicles.gnv.energy_price.notes = GARAGE_TG6_GNV_NOTES;
      if (p.vehicles.gnv.infrastructure_capex_base) {
        p.vehicles.gnv.infrastructure_capex_base.value = GARAGE_TG6_INFRA_CAPEX;
      }
      return p;
    },
  },
  {
    id: 'biomethane-municipal',
    label: 'Biometano Municipal',
    getBadge: () => formatBiomethanePriceBadge(BUS_MUNICIPAL_BIOMETHANE_PRICE),
    description:
      'Frota urbana abastecida por contrato municipal ou aterro sanitário com biometano local (R$ 3,50/m³, editável).',
    apply: (def) => {
      const p = structuredClone(def);
      p.vehicles.biometano.energy_price.value = BUS_MUNICIPAL_BIOMETHANE_PRICE;
      p.vehicles.biometano.energy_price.badge = 'Ilustrativa';
      p.vehicles.biometano.energy_price.notes = BUS_MUNICIPAL_BIOMETHANE_NOTES;
      return p;
    },
  },
  {
    id: 'bus-brt',
    label: 'Alta Rodagem / BRT',
    getBadge: () => formatDistanceBadge(BUS_BRT_ANNUAL_KM),
    description:
      'Corredor tronco ou BRT com rodagem intensiva (~290 km/dia), acelerando o retorno de tecnologias de menor OPEX/km.',
    apply: (def) => {
      const p = structuredClone(def);
      p.general.annual_distance_km.value = BUS_BRT_ANNUAL_KM;
      return p;
    },
  },
  {
    id: 'bus-depot-120',
    label: 'Garagem 120 un',
    getBadge: () => 'MT/AT',
    description:
      'Garagem urbana completa de 120 ônibus (~5,9 MW em 6 h): Elétrico com R$ 615 mil/un + R$ 36 mi subestação AT (I20) vs. GNV TG6 / Biometano municipal com estação de compressão de R$ 6 mi (R$ 50 mil/un, I18).',
    recommendedFleetSize: BUS_DEPOT_120_FLEET_SIZE,
    apply: (def) => {
      const p = structuredClone(def);
      p.vehicles.gnv.energy_price.value = GARAGE_TG6_GNV_PRICE;
      p.vehicles.gnv.energy_price.source_id = 'P09';
      p.vehicles.gnv.energy_price.badge = 'Primária';
      p.vehicles.gnv.energy_price.notes = GARAGE_TG6_GNV_NOTES;
      if (p.vehicles.gnv.infrastructure_capex_base) {
        p.vehicles.gnv.infrastructure_capex_base.value = BUS_DEPOT_120_GAS_FIXED_CAPEX;
      }
      p.vehicles.biometano.energy_price.value = BUS_MUNICIPAL_BIOMETHANE_PRICE;
      p.vehicles.biometano.energy_price.badge = 'Ilustrativa';
      p.vehicles.biometano.energy_price.notes = BUS_MUNICIPAL_BIOMETHANE_NOTES;
      if (p.vehicles.biometano.infrastructure_capex_base) {
        p.vehicles.biometano.infrastructure_capex_base.value =
          BUS_DEPOT_120_GAS_FIXED_CAPEX;
      }
      if (p.vehicles.eletrico.infrastructure_capex_per_vehicle) {
        p.vehicles.eletrico.infrastructure_capex_per_vehicle.value =
          BUS_DEPOT_120_BEV_UNIT_CAPEX;
      }
      if (p.vehicles.eletrico.infrastructure_capex_base) {
        p.vehicles.eletrico.infrastructure_capex_base.value =
          BUS_DEPOT_120_BEV_FIXED_CAPEX;
      }
      return p;
    },
  },
];

export function getPresetsForSegment(segment: VehicleSegmentId): ScenarioPreset[] {
  return segment === 'bus' ? BUS_PRESETS : TRUCK_PRESETS;
}

export const ScenarioPresets: React.FC<ScenarioPresetsProps> = ({
  defaults,
  segment = 'truck',
  onApplyPreset,
  activePresetId,
}) => {
  const presets = getPresetsForSegment(segment);
  return (
    <div className="bg-base-100 border-base-300/70 flex flex-col gap-2 rounded-xl border px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-2.5">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="flex items-center justify-between gap-2">
          <span className="text-base-content/75 text-xs font-bold tracking-wider uppercase">
            Cenário
          </span>
          {activePresetId === 'custom' && (
            <span className="badge badge-outline badge-warning badge-sm gap-1 text-xs font-medium sm:hidden">
              <SlidersHorizontal className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Personalizado</span>
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-1.5 sm:flex sm:flex-wrap sm:items-center">
          {presets.map((preset) => {
            const isActive = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                title={preset.description}
                onClick={() =>
                  onApplyPreset(
                    preset.apply(defaults),
                    preset.id,
                    preset.recommendedFleetSize
                  )
                }
                className={`inline-flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors sm:w-auto sm:justify-start sm:gap-1.5 sm:py-1 ${
                  isActive
                    ? 'border-primary bg-primary text-primary-content'
                    : 'border-base-300/80 bg-base-100 text-base-content/85 hover:bg-base-200/70'
                }`}
                aria-pressed={isActive}
              >
                <span>{preset.label}</span>
                <span
                  className={`font-mono text-xs ${
                    isActive ? 'text-primary-content/90' : 'text-base-content/75'
                  }`}
                >
                  {preset.getBadge(defaults)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {activePresetId === 'custom' && (
        <span className="badge badge-outline badge-warning badge-sm hidden shrink-0 gap-1 text-xs font-medium sm:inline-flex">
          <SlidersHorizontal className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Personalizado</span>
        </span>
      )}
    </div>
  );
};
