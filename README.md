# Rota Energética

**Simulador educacional de alternativas energéticas para frotas pesadas.**

Compara Diesel B, GNV/GNC, Biometano e Elétrico em custo por km, Custo Total de Propriedade (TCO) e emissões estimadas conforme as premissas ajustadas.

> Projeto de extensão universitária. Os resultados são estimativas educacionais para comparar cenários e não substituem estudos técnicos, econômicos ou ambientais para decisões de investimento.

## Por que existe

Para caminhões pesados de longa distância, a eletrificação envolve desafios de autonomia, potência de recarga e disponibilidade de infraestrutura ao longo das rotas. GNV e biometano oferecem outra rota tecnológica, especialmente em operações com acesso à infraestrutura de abastecimento e disponibilidade de combustível. O simulador permite explorar como essas condições alteram o resultado econômico e ambiental.

O simulador não parte da conclusão de que uma tecnologia é superior: ele mostra **como a atratividade de cada alternativa muda conforme o cenário**. Em rota fixa, com base de recarga própria e energia barata, o elétrico pode ser a melhor opção.

## O que faz

| Item | Escopo |
| --- | --- |
| Alternativas | Diesel B, GNV/GNC, Biometano, Elétrico |
| Veículo | Cavalo mecânico de longa distância (modelos nominais de referência) |
| Entradas | Km/ano, preço de cada energia (com seleção por janela histórica), consumo, eficiência de recarga, preço de aquisição, valor residual (cenários conservador/base/otimista), manutenção, horizonte, taxa de desconto, ARLA 32 e teor de biodiesel |
| Saídas | Custo operacional e nivelado por km, TCO (com valor residual), emissões estimadas (Poço à Roda e Escopos 1/2/3), impacto na carga útil e diferença relativa entre alternativas |
| Contexto | Série histórica semanal de diesel, GNV, eletricidade (ANEEL A4 Verde) e Brent, análise de corredores rodoviários, poluentes locais (PROCONVE P8) e comparativo internacional |
| Acessibilidade | Gráficos do simulador com visualização em tabela acessível e resumo textual |

O teor de biodiesel é tratado como parâmetro da mistura do diesel. Para a especificação normativa completa (entradas, equações e premissas), consulte [`docs/metodologia.md`](docs/metodologia.md); para o mapeamento dessa especificação na arquitetura de software, consulte [`docs/implementacao.md`](docs/implementacao.md).

## Dados e Rastreabilidade

Todo número adotado no simulador vem de uma fonte pública ou oficial catalogada em [`data/sources.json`](data/sources.json). Cada parâmetro exibe um selo de confiabilidade metodológica (**Primária**, **Adaptada** ou **Ilustrativa**) e um identificador rastreável (`P01`, `E01`, etc.).

Para a chave completa de identificadores, critérios dos selos e categorias jurídicas, consulte [`docs/fontes.md`](docs/fontes.md).

## Como o cálculo funciona

- **Custo energético por km** = preço da energia ÷ consumo (considerando eficiência de recarga `η` no elétrico)
- **Custo operacional por km** = custo energético por km + custo de ARLA 32 por km (no diesel) + manutenção e pneus por km
- **TCO** = investimento inicial + valor presente dos custos operacionais − valor presente do valor residual no horizonte escolhido
- **Emissões (Poço à Roda)** = energia consumida (MJ/km) × intensidade de carbono (gCO₂eq/MJ), ponderada pelo teor de biodiesel no Diesel B e pelo fator médio do SIN na eletricidade.

## Tecnologias

| Camada | Tecnologia |
| --- | --- |
| Site | Astro (estático), React, TypeScript |
| Interface e gráficos | Tailwind CSS, DaisyUI, Apache ECharts |
| Pipeline de dados | Python, Polars (`uv`) |
| Testes | Vitest (site), pytest (pipeline) |
| CI/CD e deploy | GitHub Actions, GitHub Pages |

## Estrutura

```text
rota-energetica/
├── schemas/       # JSON Schemas gerados do Pydantic
├── docs/          # Fontes, metodologia e arquitetura
├── pipeline/      # Ingestão, validação e schemas (ver pipeline/README.md)
├── data/          # raw/, processed/ e parameters.json
├── web/           # Frontend estático (ver web/README.md)
└── .github/workflows/
```

## Executando localmente

Requisitos: Node.js `>=24.18.0`, [pnpm](https://pnpm.io) e [uv](https://docs.astral.sh/uv/).

```bash
git clone https://github.com/lucas-rollin/rota-energetica.git
cd rota-energetica

cd pipeline && uv sync && uv run pytest   # pipeline e testes
cd ../web && pnpm install && pnpm dev     # site
```

## Limitações

Resultados dependem das premissas informadas; padrões ilustrativos não representam nenhuma empresa. Preços de bomba (ANP) e tarifas homologadas (ANEEL) não refletem contratos de grandes frotas, e o TCO não inclui infraestrutura própria de abastecimento/recarga, reforço de rede elétrica, financiamento, seguros ou impostos sobre propriedade.

## Licenças e atribuição

| Conteúdo | Licença |
| --- | --- |
| Código | [MIT](LICENSE) |
| Textos e documentação originais (`docs/`) | CC BY 4.0 |
| Dados de terceiros | **Não são relicenciados.** Mantêm as licenças e os termos de uso de cada fonte em [`data/sources.json`](data/sources.json) |
| Dados processados (`data/processed/`) e `data/parameters.json` | Mista/segregada: CC BY 4.0 para agregações compatíveis e **ODbL 1.0** *share-alike* nos dados/defaults derivados da ANEEL `P06`; ver [`LICENSE-DATA.md`](LICENSE-DATA.md) |

Regras completas de reuso e privacidade em [`LICENSE-DATA.md`](LICENSE-DATA.md). Os JSONs em `data/processed/` trazem `source_id` e `retrieved_at` (quando aplicável), para preservar a atribuição.
