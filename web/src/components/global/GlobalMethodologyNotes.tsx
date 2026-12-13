import React from 'react';
import { getSource } from '../../lib/data/sources';
import { getDieselLabel } from '../../lib/theme/fuels';
import type { SimulationParameters } from '../../lib/types/parameters';
import { formatNumber } from '../../lib/utils/format';
import {
  ChapterMethodology,
  type ChapterMethodologySource,
} from '../common/ChapterMethodology';

interface GlobalMethodologyNotesProps {
  benchmarkSourceIds?: string[];
  parameters: SimulationParameters;
  dieselThermalEfficiency: number;
  bioImpliedEfficiency: number;
  elecGridToShaftEff: number;
}

export const GlobalMethodologyNotes: React.FC<GlobalMethodologyNotesProps> = ({
  benchmarkSourceIds = [],
  parameters,
  dieselThermalEfficiency,
  bioImpliedEfficiency,
  elecGridToShaftEff,
}) => {
  const { diesel, biometano, eletrico } = parameters.vehicles;
  const dieselLabel = getDieselLabel(parameters.general.biodiesel_blend.value);
  const brGridGKwh = (eletrico.carbon_intensity?.value ?? 20.85) * 3.6;

  const sources: ChapterMethodologySource[] = [
    ...benchmarkSourceIds.map((id) => ({
      id,
      context: getSource(id)?.name ?? 'Comparativo Internacional',
    })),
    {
      id: diesel.energy_price.source_id,
      context: 'Preços públicos ANP (Brasil)',
    },
    {
      id: biometano.energy_price.source_id,
      context: 'Referência de biometano (Brasil)',
    },
    {
      id: biometano.carbon_intensity?.source_id ?? 'E01',
      context: 'Intensidade regulatória de biometano (CNPE 4/2026)',
    },
  ];

  return (
    <ChapterMethodology
      title="Metodologia do comparativo internacional e fontes"
      sources={sources}
    >
      <p>
        <strong>Emissões WtW de caminhão elétrico (gCO₂eq/km):</strong> aplica o mesmo
        consumo e eficiência de recarga ativos no simulador (
        {formatNumber(eletrico.consumption?.value ?? 0.8, 2)} km/kWh e{' '}
        {formatNumber((eletrico.charging_efficiency?.value ?? 0.9) * 100, 0)}%) sobre a
        intensidade elétrica de cada região em 2024 frente ao {dieselLabel} nacional. O
        Brasil adota a intensidade WtW do Programa MOVER/EPE (E09:{' '}
        {formatNumber(brGridGKwh, 1)} gCO₂eq/kWh incluindo T&amp;D), enquanto União
        Europeia, Estados Unidos e China usam fatores de geração direta (Ember 2025, I17).
        Eventuais créditos negativos de metano evitado (ex.: vinhaça em rotas específicas)
        ficam fora desta fronteira conservadora CNPE/simulador.
      </p>
      <p>
        <strong>Custo no virabrequim Brasil (R$/MWh-eq):</strong> converte os preços
        ativos no simulador em energia mecânica útil no eixo usando eficiência térmica de
        referência de {formatNumber(dieselThermalEfficiency * 100, 0)}% para o Diesel,
        eficiência implícita do motor ciclo Otto escalonada por 42% × (MJ_diesel/km ÷
        MJ_gás/km) ({formatNumber(bioImpliedEfficiency * 100, 0)}%) e eficiência rede-eixo
        de η_recarga × 90% ({formatNumber(elecGridToShaftEff * 100, 0)}%) para o elétrico.
      </p>
      <p>
        <strong>Regulação, subsídios e PBTC:</strong> sínteses qualitativas de incentivos,
        tolerâncias de peso de baterias e marcos regulatórios (EU-27, EUA, China e Brasil)
        para contextualização comparativa, evitando cotações pontuais ou cambiais
        voláteis.
      </p>
    </ChapterMethodology>
  );
};
