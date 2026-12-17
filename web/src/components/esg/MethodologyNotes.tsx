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
        <strong>O que significa WtW (Poço à Roda):</strong> sigla de{' '}
        <em>Well-to-Wheel</em>, soma as emissões da produção, refino/geração e transporte
        do combustível ou eletricidade (<strong>WtT</strong>, <em>Well-to-Tank</em> / poço
        ao tanque) com as emissões no uso/combustão do caminhão (<strong>TtW</strong>,{' '}
        <em>Tank-to-Wheel</em> / tanque à roda). Diferencia-se de números apenas de
        escapamento (TtW) e não inclui fabricação ou descarte do veículo e das baterias
        (ACV completa).
      </p>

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
        Comparações comerciais que reportam redução de CO₂ para GNV fóssil normalmente
        usam apenas emissões de escapamento (TtW) contra diesel fóssil puro (B0) ou
        rendimento volumétrico idêntico; na base regulatória brasileira WtW com{' '}
        {dieselBlendLabel}, o ganho climático estrutural do caminhão a gás se concretiza
        na migração para o biometano (mesmo veículo), somado à redução imediata de
        poluentes locais (NOx e MP2,5).
      </p>

      <div>
        <p className="text-base-content font-semibold">
          Enquadramento por Escopo (Programa Brasileiro GHG Protocol):
        </p>
        <ul className="mt-1 list-disc space-y-1 pl-4">
          <li>
            <strong>
              Escopo 1* (combustão fóssil direta — {dieselBlendLabel} e GNV):
            </strong>{' '}
            emissões no escapamento da frota própria. Por convenção WtW harmonizada, os
            valores exibidos agregam a etapa upstream (WtT) sem desagregação para o Escopo
            3.
          </li>
          <li>
            <strong>Escopo 2 (eletricidade adquirida — Elétrico BEV):</strong> geração
            elétrica do SIN em base WtW MOVER/EPE (inclui perdas de rede; geração direta
            SIRENE 2025: 46,1 kg CO₂/MWh).
          </li>
          <li>
            <strong>Escopo 3 (cadeia upstream — Biometano):</strong> produção, purificação
            e compressão (CNPE nº 4/2026). O CO₂ da queima no escapamento é biogênico e
            neutro no inventário. Os fatores da Resolução CNPE nº 4/2026 (76,85 gCO₂eq/MJ
            para GNV e 8,55 gCO₂eq/MJ para biometano) são valores regulatórios padrão do
            mandato de descarbonização, sem usar uma planta específica.
          </li>
        </ul>
      </div>

      <p>
        <strong>Poluentes locais e escorregamento de CH₄:</strong> valores por propulsão
        são referências indicativas comparadas aos tetos WHTC do PROCONVE P8 (CONAMA
        490/2018), incluindo o limite de CH₄ ≤ 0,5 g/kWh para motores ciclo Otto a gás. O
        CH₄ residual de escapamento (<code>g/km</code>, fonte E07) é mantido separado e
        não é adicionado como CO₂e (sem sensibilidade GWP20/GWP100) ao cálculo WtW
        harmonizado acima. Em veículos elétricos (BEV), não há emissão de escapamento,
        restringindo o material particulado ao desgaste de pneus e freios.
      </p>
    </ChapterMethodology>
  );
};
