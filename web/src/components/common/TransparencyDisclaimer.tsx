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
    body: 'Baseados em medianas de bomba ANP e tarifas reguladas de garagem. Podem divergir de diesel a granel TRR, mercado livre, contratos diretos e créditos tributários.',
  },
  {
    id: 3,
    title: '3. Premissas Editáveis',
    body: 'Valores com selo "Ilustrativa" são hipóteses abertas à calibração, não dados observados.',
  },
  {
    id: 4,
    title: '4. Não-Isolamento Tecnológico',
    body: 'Comparam-se veículos comerciais reais de marcas, massas e configurações de eixo distintas.',
  },
  {
    id: TCO_BOUNDARY_LIMITATION_ID,
    title: '5. Fronteira do TCO',
    body: 'O TCO base exclui infraestrutura própria opcional, energia de compressão no GNV, troca intermediária de baterias em horizontes longos, financiamento, seguros, IPVA e tributos sobre a renda.',
  },
  {
    id: 6,
    title: '6. Emissões Poço à Roda',
    body: 'Dependem da fronteira metodológica e dos fatores regulatórios adotados por CNPE, RenovaBio, MCTI e EPE.',
  },
  {
    id: 7,
    title: '7. Incerteza e Precisão Exibida',
    body: 'A incerteza real das premissas pode superar a precisão numérica exibida.',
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
