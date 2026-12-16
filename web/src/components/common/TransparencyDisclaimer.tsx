import React from 'react';

export const TCO_BOUNDARY_LIMITATION_ID = 5;

export const METHODOLOGY_LIMITATIONS = [
  {
    id: 1,
    title: '1. Finalidade Educacional',
    body: 'Estimativas comparativas para fins educacionais. Não constituem recomendação de investimento ou projeto de engenharia.',
  },
  {
    id: 2,
    title: '2. Preços Públicos e Tarifas Reguladas',
    body: 'Baseados em pesquisas de bomba (ANP) e tarifas reguladas na entrada da garagem (ANEEL A4 Verde; ARESC/SCGÁS TG6 no cenário de garagem); podem divergir de diesel a granel (TRR), mercado livre (eletricidade ACL ou biometano) e créditos tributários.',
  },
  {
    id: 3,
    title: '3. Premissas Editáveis',
    body: 'Valores com selo "Ilustrativa" representam hipóteses de trabalho abertas à calibração pelo usuário, não dados observados.',
  },
  {
    id: 4,
    title: '4. Não-Isolamento Tecnológico',
    body: 'Comparam-se veículos comerciais reais (Scania, Sany) que possuem massas, configurações de eixo e capacidades de carga distintas.',
  },
  {
    id: TCO_BOUNDARY_LIMITATION_ID,
    title: '5. Fronteira do TCO',
    body: 'No cenário padrão em bomba, exclui CAPEX de infraestrutura própria (disponível como parâmetro opcional diluído na frota N, pré-preenchido em Garagem SC TG6), energia elétrica de compressão no GNV, substituição intermediária de baterias (limitação de fronteira similar ao NREL V13; risco crescente em horizontes ≥ 7 anos ou ≥ 800 mil km acumulados, conforme química LFP/NMC e garantia), financiamento, seguros e impostos sobre propriedade.',
  },
  {
    id: 6,
    title: '6. Emissões Poço à Roda (WtW)',
    body: 'Dependem da fronteira metodológica e dos fatores regulatórios selecionados (CNPE, RenovaBio, MCTI/SIRENE e EPE).',
  },
  {
    id: 7,
    title: '7. Incerteza e Precisão Exibida',
    body: 'A incerteza real dos parâmetros e projeções operacionais pode ser maior do que a precisão numérica exibida nos resultados.',
  },
] as const;

/**
 * Full transparency & methodological limitations grid (Methodology §10), shown on `/fontes`.
 * The simulator surfaces the same list inside TcoMethodologyNotes.
 */
export const TransparencyDisclaimer: React.FC = () => (
  <div className="grid grid-cols-1 gap-3 pt-1 text-xs sm:grid-cols-2 lg:grid-cols-3">
    {METHODOLOGY_LIMITATIONS.map((item, idx) => (
      <div
        key={item.id}
        className={`bg-base-200/40 border-base-200 rounded-xl border p-3 ${
          idx === METHODOLOGY_LIMITATIONS.length - 1 ? 'sm:col-span-2 lg:col-span-3' : ''
        }`}
      >
        <span className="text-base-content mb-0.5 block font-bold">{item.title}</span>
        <p className="text-base-content/75 leading-relaxed">{item.body}</p>
      </div>
    ))}
  </div>
);
