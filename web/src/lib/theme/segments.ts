import type { VehicleSegmentId } from '../types/parameters';

export interface VehicleSegmentMeta {
  id: VehicleSegmentId;
  label: string;
  subtitle: string;
  unitSingular: string;
  unitPlural: string;
  supportsPayloadPenalty: boolean;
  horizonQuickOptions: readonly number[];
  defaultEsgFleetSize: number;
  defaultEsgMonthlyKm: number;
  acquisitionLabel: string;
  modalAcquisitionLabel: string;
  fleetSliderAriaLabel: string;
  mileageSliderAriaLabel: string;
  wizardDieselHint: string;
}

export const SEGMENT_ORDER: readonly VehicleSegmentId[] = ['truck', 'bus'] as const;

export const SEGMENT_META: Record<VehicleSegmentId, VehicleSegmentMeta> = {
  truck: {
    id: 'truck',
    label: 'Caminhão Pesado',
    subtitle: 'Scania 6×2 · Sany 6×4',
    unitSingular: 'caminhão',
    unitPlural: 'caminhões',
    supportsPayloadPenalty: true,
    horizonQuickOptions: [5, 7, 10],
    defaultEsgFleetSize: 45,
    defaultEsgMonthlyKm: 10000,
    acquisitionLabel: 'Preço de aquisição do cavalo mecânico',
    modalAcquisitionLabel: 'Aquisição do caminhão (V₀)',
    fleetSliderAriaLabel: 'Tamanho da frota em número de cavalos mecânicos',
    mileageSliderAriaLabel: 'Quilometragem média anual por caminhão',
    wizardDieselHint: 'Ex.: 1,8–2,2 (bitrem/serra) · 2,5–3,0 (6x2 rodoviário)',
  },
  bus: {
    id: 'bus',
    label: 'Ônibus Urbano',
    subtitle: 'Scania K 4×2 encarroçado',
    unitSingular: 'ônibus',
    unitPlural: 'ônibus',
    supportsPayloadPenalty: false,
    horizonQuickOptions: [5, 10, 15],
    defaultEsgFleetSize: 30,
    defaultEsgMonthlyKm: 6500,
    acquisitionLabel: 'Preço de aquisição do ônibus encarroçado',
    modalAcquisitionLabel: 'Aquisição do ônibus (V₀)',
    fleetSliderAriaLabel: 'Tamanho da frota em número de ônibus urbanos',
    mileageSliderAriaLabel: 'Quilometragem média anual por ônibus',
    wizardDieselHint: 'Ex.: 1,6–2,0 (tráfego intenso + AC) · 2,2–2,6 (corredor urbano)',
  },
};

export function formatFleetCount(count: number, segment: VehicleSegmentId): string {
  const meta = SEGMENT_META[segment];
  return `${count} ${count === 1 ? meta.unitSingular : meta.unitPlural}`;
}
