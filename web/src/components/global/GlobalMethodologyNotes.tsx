import React from 'react';
import { getSource } from '../../lib/data/sources';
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
      id: eletrico.energy_price.source_id,
      context: 'Tarifa elétrica A4 Verde (ANEEL / CELESC)',
    },
    {
      id: biometano.energy_price.source_id,
      context: 'Referência de biometano (Brasil)',
    },
    {
      id: biometano.carbon_intensity?.source_id ?? 'E01',
      context: 'Intensidade regulatória de biometano (CNPE 4/2026)',
    },
    {
      id: parameters.vehicles.gnv.energy_density?.source_id ?? 'E08',
      context: 'Poderes caloríficos inferiores (BEN/EPE)',
    },
  ];

  return (
    <ChapterMethodology
      title="Metodologia do comparativo internacional e fontes"
      sources={sources}
    >
      <p>
        <strong>Emissões WtW por matriz elétrica (gCO₂eq/t·km):</strong> compara um mesmo
        perfil de carga pesada sob a intensidade média de geração elétrica de cada bloco
        frente ao Diesel fóssil de referência. A barra de biometano de vinhaça exibe
        crédito ilustrativo de metano evitado da literatura internacional, distinto do
        fator regulatório conservador CNPE nº 4/2026 (
        {formatNumber(biometano.carbon_intensity?.value ?? 8.55, 2)} gCO₂eq/MJ) adotado no
        simulador nacional.
      </p>
      <p>
        <strong>Custo no virabrequim (R$/MWh-eq):</strong> converte os preços ativos no
        simulador em energia mecânica útil no eixo usando eficiência térmica de referência
        de {formatNumber(dieselThermalEfficiency * 100, 0)}% para o Diesel, eficiência
        implícita do motor ciclo Otto escalonada por 42% × (MJ_diesel/km ÷ MJ_gás/km) (
        {formatNumber(bioImpliedEfficiency * 100, 0)}%) e eficiência rede-eixo de
        η_recarga × 90% ({formatNumber(elecGridToShaftEff * 100, 0)}%) para o elétrico.
      </p>
      <p>
        <strong>Regulação, subsídios e PBTC:</strong> bônus de aquisição, compensações de
        peso de baterias e mecanismos de precificação de carbono refletem normas de
        referência dos blocos (EU-27, EUA, China e Brasil) para contextualização
        educacional e não equivalem a contratos comerciais de frotistas.
      </p>
    </ChapterMethodology>
  );
};
