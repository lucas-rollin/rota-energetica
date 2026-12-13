import React, { useEffect } from 'react';
import type { SimulationParameters } from '../../lib/types/parameters';
import { formatNumber } from '../../lib/utils/format';
import {
  ChapterMethodology,
  type ChapterMethodologySource,
} from '../common/ChapterMethodology';
import {
  METHODOLOGY_LIMITATIONS,
  TCO_BOUNDARY_LIMITATION_ID,
} from '../common/TransparencyDisclaimer';

/** DOM id of the methodology block, targeted by the simulator's inline disclaimer link. */
export const TCO_METHODOLOGY_ID = 'simulador-metodologia';

/** Limitation #5 (TCO boundary) is already spelled out in the exclusions paragraph. */
const TCO_LIMITATIONS = METHODOLOGY_LIMITATIONS.filter(
  (item) => item.id !== TCO_BOUNDARY_LIMITATION_ID
).map((item) => ({ ...item, title: item.title.replace(/^\d+\.\s*/, '') }));

interface TcoMethodologyNotesProps {
  parameters: SimulationParameters;
}

export const TcoMethodologyNotes: React.FC<TcoMethodologyNotesProps> = ({
  parameters,
}) => {
  const { general, vehicles } = parameters;

  useEffect(() => {
    const openOnHash = () => {
      if (window.location.hash !== `#${TCO_METHODOLOGY_ID}`) return;
      const target = document.getElementById(TCO_METHODOLOGY_ID);
      if (target instanceof HTMLDetailsElement) {
        target.open = true;
      }
    };
    openOnHash();
    window.addEventListener('hashchange', openOnHash);
    return () => window.removeEventListener('hashchange', openOnHash);
  }, []);

  const sources: ChapterMethodologySource[] = [
    {
      id: vehicles.diesel.energy_price.source_id,
      context: 'Preços públicos ANP (Diesel e GNV)',
    },
    {
      id: vehicles.eletrico.energy_price.source_id,
      context: 'Tarifa homologada ANEEL A4 Verde (CELESC)',
    },
    {
      id: vehicles.biometano.energy_price.source_id,
      context: 'Referência adaptada de biometano em bomba (SC)',
    },
    {
      id: 'P09',
      context: 'Parcela PV+PR de gás natural SCGÁS / ARESC (base de P05)',
    },
    {
      id: vehicles.diesel.maintenance_cost_per_km.source_id,
      context: 'Manutenção, ARLA e operação (NTC/CNT)',
    },
    {
      id: vehicles.diesel.residual_value_ratio.source_id,
      context: 'Valor residual de referência (FIPE)',
    },
    {
      id: 'V07',
      context: 'Especificações Scania R/G 460 (Diesel e Gás)',
    },
    {
      id: vehicles.eletrico.vehicle_purchase_price.source_id,
      context: 'Especificações Sany SE 588 (Elétrico)',
    },
    {
      id: vehicles.diesel.consumption?.source_id ?? 'V02',
      context: 'Consumo ilustrativo de veículos pesados',
    },
    {
      id: 'V03',
      context: 'Sobrepreço inicial de caminhões elétricos (Mirow & Co)',
    },
    {
      id: vehicles.gnv.vehicle_purchase_price.source_id,
      context: 'Referência de aquisição de veículos a gás',
    },
  ];

  const horizonYears = Math.max(1, Math.round(general.horizon_years.value));

  return (
    <ChapterMethodology
      id={TCO_METHODOLOGY_ID}
      title="Metodologia do TCO, payback, limitações e fontes"
      sources={sources}
    >
      <p>
        <strong>TCO descontado e custo nivelado (R$/km):</strong> soma o preço de
        aquisição (V₀) ao valor presente dos custos operacionais anuais descontados a{' '}
        {formatNumber(general.discount_rate.value * 100, 1)}% a.a. em {horizonYears}{' '}
        {horizonYears === 1 ? 'ano' : 'anos'}, subtraindo o valor presente da revenda
        residual. O custo nivelado divide o TCO pelos quilômetros descontados no mesmo
        horizonte.
      </p>
      <p>
        <strong>Parcelas operacionais e premissas:</strong> inclui energia (considerando a
        eficiência de recarga na tomada para elétricos e tarifa A4 Verde amortizada em 40
        MWh-mês / ~3 caminhões para carregador de 400 kW; para 1 caminhão dedicado ~13,9
        MWh-mês a tarifa efetiva sobe para ~R$ 1,40/kWh), manutenção/pneus e ARLA 32
        (apenas no Diesel). O consumo padrão de 0,80 km/kWh equivale a ~376 km em 80% de
        SoC útil de um pack de 588 kWh (V08; autonomia declarada de ~350 km carregado ≈
        0,74 km/kWh com margem). Resultado ilustrativo sensível à tarifa elétrica,
        eficiência e valor residual; assume compra à vista e preços constantes em termos
        reais durante o horizonte.
      </p>
      <p>
        <strong>Valor residual, payback e exclusões:</strong> o TCO deduz o valor residual
        em três cenários (Baixo -15 p.p., Base e Alto +15 p.p.). A curva de{' '}
        <em>payback</em> acompanha o fluxo acumulado descontado de aquisição e operação
        até o fim do horizonte e aplica a dedução do valor residual na etapa final de
        revenda (TCO). O modelo não inclui infraestrutura própria de abastecimento ou
        recarga, reforço de rede, financiamento, seguros, IPVA ou impacto de carga útil na
        receita.
      </p>
      <p>
        <strong>Análise de sensibilidade:</strong> o gráfico tornado varia uma premissa
        por vez mantendo as demais fixas no cenário ativo, medindo o impacto sobre a
        diferença de TCO frente ao Diesel, e informa os pontos de empate para as premissas
        lineares.
      </p>
      <div>
        <strong>Limitações:</strong>
        <ul className="mt-1.5 grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2">
          {TCO_LIMITATIONS.map((item) => (
            <li key={item.id}>
              <span className="text-base-content font-semibold">{item.title}:</span>{' '}
              {item.body}
            </li>
          ))}
        </ul>
      </div>
    </ChapterMethodology>
  );
};
