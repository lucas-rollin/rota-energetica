import React from 'react';
import type { AlternativeId, SimulationParameters } from '../../lib/types/parameters';
import { formatNumber } from '../../lib/utils/format';
import {
  ChapterMethodology,
  type ChapterMethodologySource,
} from '../common/ChapterMethodology';

interface MethodologyNotesProps {
  parameters: SimulationParameters;
  dieselBlendLabel: string;
  energyMjPerKm: Record<AlternativeId, number>;
  carbonIntensityGPerMj: Record<AlternativeId, number>;
  pollutantsSourceId: string;
}

export const MethodologyNotes: React.FC<MethodologyNotesProps> = ({
  parameters,
  dieselBlendLabel,
  energyMjPerKm,
  carbonIntensityGPerMj,
  pollutantsSourceId,
}) => {
  const sources: ChapterMethodologySource[] = [
    {
      id: parameters.vehicles.eletrico.carbon_intensity?.source_id ?? 'E09',
      context: 'Base WtW harmonizada — Programa MOVER / EPE',
    },
    {
      id: parameters.vehicles.biometano.carbon_intensity?.source_id ?? 'E01',
      context: 'Metas de biometano e GNV — CNPE nº 4/2026',
    },
    {
      id: parameters.general.diesel_fossil_carbon_intensity.source_id,
      context: 'Diesel fóssil WtW — ANP RenovaCalc',
    },
    {
      id: parameters.general.biodiesel_blend.source_id,
      context: 'Mandato de biodiesel — Lei nº 14.993/2024',
    },
    {
      id: parameters.vehicles.gnv.energy_density?.source_id ?? 'E08',
      context: 'Poderes caloríficos inferiores — BEN/EPE',
    },
    {
      id: 'E02',
      context: 'Fator de geração direta SIN — MCTI/SIRENE',
    },
    {
      id: parameters.vehicles.diesel.consumption?.source_id ?? 'V02',
      context: 'Consumo ilustrativo de veículos pesados',
    },
    {
      id: pollutantsSourceId,
      context: 'Limites WHTC — CONAMA nº 490/2018',
    },
    {
      id: parameters.general.cbio_price?.source_id ?? 'P11',
      context: 'Referência CBIO B3 — RenovaBio',
    },
  ];

  return (
    <ChapterMethodology title="Metodologia, escopos e fontes" sources={sources}>
      <p>
        <strong>Cálculo WtW por quilômetro:</strong> multiplica demanda energética (MJ/km)
        pela intensidade de carbono (gCO₂eq/MJ) poço à roda: Diesel{' '}
        {formatNumber(energyMjPerKm.diesel, 1)}×
        {formatNumber(carbonIntensityGPerMj.diesel, 1)} · Biometano{' '}
        {formatNumber(energyMjPerKm.biometano, 1)}×
        {formatNumber(carbonIntensityGPerMj.biometano, 1)} · Elétrico{' '}
        {formatNumber(energyMjPerKm.eletrico, 1)}×
        {formatNumber(carbonIntensityGPerMj.eletrico, 1)} · GNV{' '}
        {formatNumber(energyMjPerKm.gnv, 1)}×{formatNumber(carbonIntensityGPerMj.gnv, 1)}.
      </p>

      <div>
        <p className="text-base-content font-semibold">
          Escopos GHG Protocol (quem emite onde na cadeia):
        </p>
        <ul className="mt-1 list-disc space-y-1 pl-4">
          <li>
            <strong>Escopo 1 (escapamento do veículo):</strong> queima de combustível
            fóssil ({dieselBlendLabel} e GNV). Como os fatores adotados são WtW integrais,
            incluem aqui também a etapa de produção/transporte.
          </li>
          <li>
            <strong>Escopo 2 (eletricidade comprada):</strong> energia da rede (SIN) para
            recarga de caminhões elétricos em base WtW MOVER/EPE (inclui perdas de rede;
            geração direta SIRENE 2025: 46,1 kg CO₂/MWh).
          </li>
          <li>
            <strong>Escopo 3 (produção do combustível / WtT):</strong> purificação,
            compressão e entrega do biometano (sua queima no escape é biogênica e não
            conta no Escopo 1).
          </li>
        </ul>
      </div>

      <p>
        <strong>Poluentes locais:</strong> valores por propulsão são referências
        indicativas comparadas aos tetos WHTC do PROCONVE P8 (CONAMA 490/2018); CH₄ é
        exibido em g/km conforme a base catalogada. Em veículos elétricos (BEV), não há
        emissão de escapamento — o material particulado residual restringe-se ao desgaste
        de pneus e freios.
      </p>
    </ChapterMethodology>
  );
};
