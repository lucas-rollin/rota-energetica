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
      id: parameters.vehicles.diesel.consumption?.source_id ?? 'V11',
      context: 'Consumo rodoviário Diesel e Gás (JEC / Concawe v5)',
    },
    {
      id: parameters.vehicles.eletrico.consumption?.source_id ?? 'V12',
      context: 'Consumo e eficiência de recarga BEV (ICCT)',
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
        <strong>O que é WtW:</strong> sigla de <em>Well-to-Wheel</em>, ou poço à roda.
        Soma emissões da produção e distribuição da energia, etapa WtT, com as do uso no
        caminhão, etapa TtW. Fica de fora a fabricação e o descarte de veículos e
        baterias.
      </p>

      <p>
        <strong>Cálculo por km:</strong> multiplica demanda energética em MJ/km pela
        intensidade WtW em gCO₂eq/MJ: Diesel {formatNumber(energyMjPerKm.diesel, 1)}×
        {formatNumber(carbonIntensityGPerMj.diesel, 1)}, Biometano{' '}
        {formatNumber(energyMjPerKm.biometano, 1)}×
        {formatNumber(carbonIntensityGPerMj.biometano, 1)}, Elétrico{' '}
        {formatNumber(energyMjPerKm.eletrico, 1)}×
        {formatNumber(carbonIntensityGPerMj.eletrico, 1)} e GNV{' '}
        {formatNumber(energyMjPerKm.gnv, 1)}×{formatNumber(carbonIntensityGPerMj.gnv, 1)}.
        Na base brasileira com {dieselBlendLabel}, o GNV fóssil não reduz CO₂ no ciclo
        completo; o ganho climático ocorre ao migrar para biometano no mesmo veículo.
      </p>

      <div>
        <p className="text-base-content font-semibold">Escopos GHG Protocol:</p>
        <ul className="mt-1 list-disc space-y-1 pl-4">
          <li>
            <strong>Escopo 1*:</strong> combustão direta de {dieselBlendLabel} e GNV,
            agregando a parcela upstream na convenção WtW harmonizada.
          </li>
          <li>
            <strong>Escopo 2:</strong> eletricidade da rede SIN no elétrico em base WtW
            MOVER/EPE, já incluindo perdas de rede.
          </li>
          <li>
            <strong>Escopo 3:</strong> cadeia upstream do biometano conforme fatores
            padrão da Res. CNPE 4/2026; o CO₂ da queima é biogênico e neutro no
            inventário.
          </li>
        </ul>
      </div>

      <p>
        <strong>Poluentes locais e CH₄:</strong> valores por propulsão são referências
        ilustrativas comparadas aos limites WHTC do PROCONVE P8, com ruído regulado fora
        da CONAMA 490/2018. O escorregamento de CH₄ em g/km na tabela ao lado não é somado
        ao inventário WtW, e no elétrico o material particulado vem apenas de pneus e
        freios.
      </p>
    </ChapterMethodology>
  );
};
