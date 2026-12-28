import React, { useEffect } from 'react';
import type { SimulationParameters, VehicleSegmentId } from '../../lib/types/parameters';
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
  segment?: VehicleSegmentId;
}

export const TcoMethodologyNotes: React.FC<TcoMethodologyNotesProps> = ({
  parameters,
  segment = 'truck',
}) => {
  const { general, vehicles } = parameters;
  const isBus = segment === 'bus';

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

  const gnvUsesTg6 = vehicles.gnv.energy_price.source_id === 'P09';

  const sharedEnergySources: ChapterMethodologySource[] = [
    {
      id: vehicles.diesel.energy_price.source_id,
      context: gnvUsesTg6
        ? 'Preços públicos ANP (Diesel)'
        : 'Preços públicos ANP (Diesel e GNV em bomba)',
    },
    {
      id: vehicles.eletrico.energy_price.source_id,
      context: 'Tarifa homologada ANEEL A4 Verde em base própria (CELESC)',
    },
    {
      id: vehicles.biometano.energy_price.source_id,
      context: 'Referência adaptada de biometano em bomba (SC)',
    },
    {
      id: 'P09',
      context: gnvUsesTg6
        ? 'Tarifa regulada TG6 Frotista na garagem e base PV+PR de P05 (SCGÁS / ARESC)'
        : 'Tarifas reguladas SCGÁS / ARESC (cenário garagem TG6 e base PV+PR de P05)',
    },
  ];

  const segmentVehicleSources: ChapterMethodologySource[] = isBus
    ? [
        {
          id: 'V14',
          context: 'Especificações Scania K 280 B4x2 (Ônibus Urbano Diesel Euro 6)',
        },
        {
          id: 'V15',
          context: 'Especificações Scania K 280 B4x2 Gás (GNV / Biometano 9L Otto)',
        },
        {
          id: 'V16',
          context: 'Especificações Scania K 230E B4x2 LB (Ônibus Urbano 100% Elétrico)',
        },
        {
          id: 'V17',
          context:
            'Referências de operação, consumo, manutenção e residual urbano (EPE / WRI / ICCT / NTU)',
        },
        {
          id: general.arla_price.source_id,
          context: 'Preço de referência do ARLA 32 (NTC/CNT)',
        },
        {
          id: 'V12',
          context: 'Eficiência de recarga rede-bateria em veículos pesados (ICCT)',
        },
        {
          id: 'V13',
          context: 'Fronteira metodológica de degradação e troca de baterias (NREL)',
        },
        {
          id: 'I02',
          context:
            'Diagnóstico de infraestrutura elétrica em base para pesados (Mirow & Co)',
        },
        {
          id: 'I18',
          context:
            'CAPEX ilustrativo de estação de compressão GNV em garagem (NREL VICE / BR)',
        },
        {
          id: 'I19',
          context:
            'Enquadramento regulatório de conexões em média tensão (Grupo A / Subgrupo A4 até 2,5 MW — ANEEL REN 1.000/2021)',
        },
        {
          id: 'I20',
          context:
            'Teto operacional de média tensão (~4,0 MW), janela noturna e referências ilustrativas de CAPEX de garagem elétrica (ICCT/ZEBRA, NREL V13 e operação BR)',
        },
      ]
    : [
        {
          id: vehicles.diesel.maintenance_cost_per_km.source_id,
          context: 'Manutenção, ARLA e operação (NTC/CNT)',
        },
        {
          id: vehicles.diesel.residual_value_ratio.source_id,
          context: 'Valor residual de referência (FIPE)',
        },
        {
          id: vehicles.diesel.vehicle_purchase_price.source_id,
          context: 'Especificações Scania R 460 Super (Diesel Euro 6)',
        },
        {
          id: 'V07',
          context: 'Especificações Scania G 460 (Gás / Biometano)',
        },
        {
          id: vehicles.eletrico.vehicle_purchase_price.source_id,
          context: 'Especificações Sany SE 588 (Elétrico)',
        },
        {
          id: vehicles.diesel.consumption?.source_id ?? 'V11',
          context: 'Consumo rodoviário Diesel e Gás (JEC / Concawe v5)',
        },
        {
          id: vehicles.eletrico.consumption?.source_id ?? 'V12',
          context: 'Consumo e eficiência de recarga BEV (ICCT)',
        },
        {
          id: 'V03',
          context: 'Sobrepreço inicial de caminhões elétricos (Mirow & Co)',
        },
        {
          id: vehicles.gnv.vehicle_purchase_price.source_id,
          context: 'Referência de aquisição de veículos a gás',
        },
        {
          id: 'V13',
          context: 'Penalidade de tara, O&M relativo e fronteira de baterias (NREL)',
        },
        {
          id: 'V10',
          context:
            'Lei da Balança e acréscimo de +1 t no PBT/PBTC para gás e elétricos (CONTRAN 882/2021 e 1.015/2024)',
        },
        {
          id: 'I02',
          context:
            'Diagnóstico de infraestrutura elétrica em base para pesados (Mirow & Co)',
        },
        {
          id: 'I18',
          context:
            'CAPEX ilustrativo de estação de compressão GNV em garagem (NREL VICE / BR)',
        },
        {
          id: 'I19',
          context:
            'Enquadramento regulatório de conexões em média tensão (Grupo A / Subgrupo A4 até 2,5 MW — ANEEL REN 1.000/2021)',
        },
        {
          id: 'I20',
          context:
            'Teto operacional de média tensão (~4,0 MW), janela noturna e referências ilustrativas de CAPEX de garagem elétrica (ICCT/ZEBRA, NREL V13 e operação BR)',
        },
      ];

  const sources: ChapterMethodologySource[] = [
    ...sharedEnergySources,
    ...segmentVehicleSources,
  ];

  const horizonYears = Math.max(1, Math.round(general.horizon_years.value));

  return (
    <ChapterMethodology
      id={TCO_METHODOLOGY_ID}
      title="Metodologia do TCO, payback, limitações e fontes"
      sources={sources}
    >
      <p>
        <strong>TCO e custo nivelado:</strong> soma o preço do veículo ao valor presente
        dos custos anuais descontados a{' '}
        {formatNumber(general.discount_rate.value * 100, 1)}% a.a. em {horizonYears}{' '}
        {horizonYears === 1 ? 'ano' : 'anos'}, subtraindo o valor presente da revenda. O
        custo nivelado em R$/km divide o TCO pelos quilômetros descontados no período.
      </p>
      {isBus ? (
        <>
          <p>
            <strong>Modelos urbanos, operação e convenção de preço (V₀):</strong> compara
            três chassis da mesma família <strong>Scania K 4×2</strong> (K 280 Diesel Euro
            6, K 280 Gás/Biometano 9L Otto e K 230E Elétrico BEV), padronizados como{' '}
            <strong>veículo completo encarroçado (Padron 12–13 m)</strong>. Considera
            energia, manutenção/pneus urbanos e ARLA 32 no Diesel, com compra à vista e
            preços constantes em termos reais. No elétrico, o consumo padrão de 0,80
            km/kWh (1,25 kWh/km na bateria) equivale a ~266 km úteis no pack de 416 kWh
            (ou ~333 km no de 520 kWh, a 80% DoD) e recebe 90% de eficiência de recarga
            (CCS2 130 kW) até 0,72 km/kWh na tomada.
          </p>
          <p>
            <strong>Garagem, potência (MW) e infraestrutura:</strong> a tarifa ANEEL A4
            Verde reflete recarga em garagem própria; o CAPEX de garagem combina parcela
            proporcional por ônibus (
            <em>
              I<sub>unit</sub>
            </em>
            ) e parcela fixa compartilhada diluída por <em>N</em> (
            <em>
              I<sub>base</sub>/N
            </em>
            , sem valor residual). O dimensionador de potência estima a demanda elétrica
            na janela noturna (padrão 6 h) frente aos tetos de média tensão de 2,5 MW (REN
            ANEEL 1.000/2021 / ICCT-ZEBRA) e 4,0 MW (teto operacional MT), sinalizando a
            transição para alta tensão acima de 4,0 MW. Em <em>Garagem SC (TG6)</em>, o
            GNV aplica R$ 3,12/m³ + R$ 1,2 mi em 20 ônibus; em <em>Garagem 120 un</em>,
            compara infraestrutura completa MT/AT (BEV vs. compressão de gás).
          </p>
          <p>
            <strong>Payback, residual e exclusões:</strong> a curva de <em>payback</em>{' '}
            acompanha o desembolso descontado e aplica a revenda ao fim do horizonte,
            testada em ±15 p.p. Ficam de fora troca intermediária de baterias em
            concessões longas, energia de compressão do GNV em garagem, reforço de rede,
            financiamento, subvenções municipais, seguros e IPVA.
          </p>
          <p>
            <strong>Peso, lotação e ausência de penalidade de frete:</strong> a penalidade
            de carga útil em kg (frete) não se aplica ao modo Ônibus. O peso adicional dos
            packs NMC (~2,4–3,0 t no K 230E) é acomodado pelo PBT técnico de 21,2 t (8,2 t
            dianteiro + 13,0 t traseiro), podendo influenciar layout de assentos ou
            lotação máxima conforme a carroceria.
          </p>
        </>
      ) : (
        <>
          <p>
            <strong>Operação e energia:</strong> considera energia, manutenção/pneus e
            ARLA 32 no Diesel, com compra à vista e preços constantes em termos reais. No
            elétrico, o consumo padrão de 0,80 km/kWh refere-se à bateria, cerca de 376 km
            úteis no pack de 588 kWh, e recebe 90% de eficiência de recarga até chegar a
            0,72 km/kWh na tomada.
          </p>
          <p>
            <strong>Garagem, potência (MW) e infraestrutura:</strong> na ausência de rede
            pública rodoviária pesada (MCS ≥400 kW), o elétrico pesado depende de recarga
            em base própria (ANEEL A4 Verde para ~3 caminhões por carregador de 400 kW;
            para 1 veículo dedicado sobe para ~R$ 1,38/kWh). O CAPEX de base soma a
            parcela proporcional por veículo (
            <em>
              I<sub>unit</sub>
            </em>
            ) à parcela fixa compartilhada (
            <em>
              I<sub>base</sub>/N
            </em>
            ), e o dimensionador monitora a demanda elétrica na janela diária (padrão 6 h)
            frente aos limites de média tensão (2,5–4,0 MW) e exigência de alta tensão
            (&gt;4,0 MW). Em <em>Garagem SC TG6</em>, o GNV adota tarifa frotista de R$
            3,12/m³ e CAPEX editável de R$ 1,2 mi diluído em 20 veículos.
          </p>
          <p>
            <strong>Payback, residual e exclusões:</strong> a curva de <em>payback</em>{' '}
            acompanha o desembolso descontado e aplica a revenda ao fim do horizonte,
            testada em ±15 p.p. Ficam de fora troca intermediária de baterias no elétrico,
            energia de compressão do GNV em garagem, reforço de rede, financiamento,
            seguros e IPVA.
          </p>
          <p>
            <strong>Custos indiretos e carga útil:</strong> paradas em rota ficam fora do
            TCO base, enquanto a penalidade de carga útil entra de forma opcional em{' '}
            <em>CAPEX, Infraestrutura &amp; Insumos</em> pelo método <em>Buy</em> do NREL,
            multiplicando o TCO pelo fator de frota equivalente em cargas limitadas por
            peso. Pela Res. CONTRAN 1.015/2024, caminhões a gás e elétricos ganharam eixo
            dianteiro de 7 t e +1 t no PBT/PBTC, levando os padrões líquidos para 0 kg no
            gás e -1.400 kg no elétrico.
          </p>
        </>
      )}
      <p>
        <strong>Sensibilidade:</strong> o gráfico tornado varia uma premissa por vez
        frente ao Diesel e calcula o ponto de empate de cada variável testada.
      </p>
      <div className="bg-base-200/40 border-base-300/60 rounded-lg border p-2.5">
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
