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

  const gnvUsesTg6 = vehicles.gnv.energy_price.source_id === 'P09';

  const sources: ChapterMethodologySource[] = [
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
      context:
        'Perfis operacionais 2×2, penalidade de tara, O&M relativo e fronteira de baterias (NREL)',
    },
    {
      id: 'V10',
      context:
        'Lei da Balança e acréscimo de +1 t no PBT/PBTC para gás e elétricos (CONTRAN 882/2021 e 1.015/2024)',
    },
    {
      id: 'I18',
      context:
        'CAPEX ilustrativo de estação de compressão GNV em garagem (NREL VICE / BR)',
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
        <strong>Parcelas operacionais e premissas:</strong> inclui energia (com eficiência
        de recarga na tomada para elétricos), manutenção/pneus e ARLA 32 (apenas no
        Diesel). O consumo padrão elétrico de 0,80 km/kWh equivale a ~376 km em 80% de SoC
        útil de um pack de 588 kWh (V08; autonomia declarada de ~350 km carregado ≈ 0,74
        km/kWh com margem). Resultado ilustrativo sensível à tarifa energética, eficiência
        e valor residual; assume compra à vista e preços constantes em termos reais
        durante o horizonte.
      </p>
      <p>
        <strong>Tarifas de garagem (A4 Verde e TG6) e infraestrutura na base:</strong> o
        elétrico usa tarifa ANEEL A4 Verde em base própria (demanda de 400 kW amortizada
        em 40 MWh-mês / ~3 caminhões; para 1 caminhão dedicado ~13,9 MWh-mês, sobe para
        ~R$ 1,40/kWh), já incluindo perdas de recarga via η. Em <em>Garagem SC (TG6)</em>,
        o GNV adota a tarifa frotista com tributos (P09, Res. ARESC nº 410/2026: R$
        3,12/m³) e pré-preenche CAPEX ilustrativo de compressor de R$ 1,2 mi (I18) diluído
        em 20 veículos (R$ 60 mil/un, sem residual). O campo de infraestrutura na base é
        editável para qualquer alternativa (padrão R$ 0 em bomba ANP).
      </p>
      <p>
        <strong>Valor residual, baterias, payback e exclusões:</strong> o TCO deduz o
        valor residual do veículo em três cenários (−15 p.p., Base, +15 p.p.). A curva de{' '}
        <em>payback</em> acompanha o desembolso descontado acumulado (aquisição + eventual
        infraestrutura + operação) e aplica a revenda ao final do horizonte. Exclui
        substituição intermediária de baterias no BEV (limitação de fronteira similar ao
        NREL V13 §2.3.2/§6; atenção especial em horizontes ≥ 7 anos ou ≥ 800 mil km
        acumulados, conforme química LFP/NMC, garantia e recarga rápida), energia elétrica
        de compressão do GNV em garagem, reforço de rede, financiamento, seguros, IPVA,
        paradas operacionais em rota e perda de capacidade por carga útil.
      </p>
      <p>
        <strong>
          Perfis operacionais 2×2 e custos indiretos (NREL V13 e CONTRAN V10):
        </strong>{' '}
        conforme a matriz 2×2 do estudo NREL <code>V13</code> (§2.3.3–§2.4.2), a
        competitividade real varia entre carga volumétrica vs. limitada por peso e entre
        turno único (pernoite na garagem) vs. operação contínua com recarga/abastecimento
        em rota, fator que pode inverter o ranking, sobretudo no elétrico. O simulador
        mantém ambos fora do TCO base de forma deliberada para isolar o custo veicular
        direto sem arbitrar taxas horárias de parada ou fator de ocupação de frete. Quanto
        à carga útil, a Res. CONTRAN nº 1.015/2024 (alterando a Res. 882/2021,{' '}
        <code>V10</code>, art. 6º §§ 3º–4º) autorizou eixo dianteiro de 7 t e acréscimo de
        +1 t no PBT/PBTC para veículos a gás e elétricos (respeitados limites técnicos do
        fabricante), compensação análoga à isenção de 2.000 lb (~907 kg) nos EUA (
        <code>V13</code>), podendo absorver a sobrecarga bruta do gás (~350 kg) e
        reduzir a perda líquida do elétrico (~2,4 t brutas em <code>V08</code>) para ~1,4
        t em combinações enquadradas.
      </p>
      <p>
        <strong>Análise de sensibilidade:</strong> o gráfico tornado varia uma premissa
        por vez mantendo as demais fixas no cenário ativo, medindo o impacto sobre a
        diferença de TCO frente ao Diesel, e informa os pontos de empate para as premissas
        lineares.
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
