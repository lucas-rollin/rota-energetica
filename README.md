# Rota Energética

[![CI & Deploy](https://github.com/lucas-rollin/rota-energetica/actions/workflows/ci.yml/badge.svg)](https://github.com/lucas-rollin/rota-energetica/actions/workflows/ci.yml)
[![Licença: MIT](https://img.shields.io/badge/Licen%C3%A7a-MIT-green.svg)](LICENSE)

**Simulador educacional de alternativas energéticas para frotas pesadas.**

**Acesse online:** [https://lucas-rollin.github.io/rota-energetica/](https://lucas-rollin.github.io/rota-energetica/)

Compara Diesel B15, GNV/GNC, Biometano e Elétrico (BEV) em custo por km, Custo Total de Propriedade (TCO) e emissões estimadas conforme as premissas ajustadas.

> Projeto de extensão universitária. Os resultados são estimativas educacionais para comparar cenários e não substituem estudos técnicos, econômicos ou ambientais para decisões de investimento.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/preview-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/preview-light.png">
  <img alt="Prévia do simulador Rota Energética" src="docs/assets/preview-light.png">
</picture>

## Premissas-chave do cenário padrão

- **Operação:** `120.000 km/ano` (`10.000 km/mês`), horizonte de `5 anos`, taxa de desconto real de `10% a.a.` e mandato **Diesel B15** (`15%` biodiesel v/v, `E06`).
- **Energia e tarifas (SC):** Diesel B (`R$ 7,26/L`) e GNV em bomba (`R$ 4,93/m³`) pela mediana ANP das últimas 12 semanas (`P01`); Biometano (`R$ 5,92/m³`, referência adaptada em bomba SC `P05`); Eletricidade (`R$ 0,91/kWh`, tarifa regulada ANEEL A4 Verde CELESC em base própria multi-frota `~40 MWh/mês`, `P06`). O simulador inclui ainda o cenário rápido **Garagem SC (TG6)** com a tarifa regulada de gás canalizado para frotistas (`R$ 3,12/m³`, `P09`).
- **Veículos e eficiência:** Diesel `R$ 850 mil` (`2,5 km/L`, ARLA 32 `5%`, residual `50%`), GNV/Biometano `R$ 1,02 mi` (`2,3 km/m³` GNV e escalonamento energético no Biometano, residual `45%`) e BEV `R$ 1,80 mi` (`0,8 km/kWh` com `η = 90%`, residual `35%`, penalidade de carga útil `-2.400 kg`).
- **Intensidade de carbono (WtW):** Fatores regulatórios CNPE nº 4/2026 (`E01`) e Programa MOVER/EPE (`E09`): Diesel B15 `~78,3 gCO₂eq/MJ`, GNV `76,85 gCO₂eq/MJ`, Biometano `8,55 gCO₂eq/MJ` e SIN `20,85 gCO₂eq/MJ`.

## Por que existe

Para caminhões pesados de longa distância, a eletrificação envolve desafios de autonomia, potência de recarga e disponibilidade de infraestrutura ao longo das rotas. GNV e biometano oferecem outra rota tecnológica, especialmente em operações com acesso à infraestrutura de abastecimento e disponibilidade de combustível. O simulador permite explorar como essas condições alteram o resultado econômico e ambiental.

O simulador não parte da conclusão de que uma tecnologia é superior: ele mostra **como a atratividade de cada alternativa muda conforme o cenário**. Em rota fixa com base de recarga própria e energia barata, o elétrico pode ser a melhor opção; já em frotas com gás canalizado na garagem (tarifa frotista) ou biometano local, a competitividade do gás muda de patamar frente ao preço de bomba.

## O que faz

| Item | Escopo |
| --- | --- |
| Alternativas | Diesel B, GNV/GNC, Biometano, Elétrico |
| Veículo | Cavalo mecânico de longa distância (modelos nominais de referência) |
| Entradas | Km/ano, cenários rápidos (incluindo garagem TG6 em SC e biometano de usina), preço de cada energia (com seleção por janela histórica), consumo, eficiência de recarga, preço de aquisição, valor residual (cenários conservador/base/otimista), manutenção, horizonte, taxa de desconto, ARLA 32 e teor de biodiesel |
| Saídas | Custo operacional e nivelado por km, TCO (com valor residual), emissões estimadas (Poço à Roda e Escopos 1/2/3), impacto na carga útil e diferença relativa entre alternativas |
| Contexto | Série histórica semanal de diesel, GNV, eletricidade (ANEEL A4 Verde) e Brent, análise de corredores rodoviários e poluentes locais (PROCONVE P8) |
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
| Testes | Vitest (site), Playwright + Axe (E2E/A11y), pytest (pipeline) |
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

cd pipeline && uv sync --locked && uv run pytest   # pipeline e testes
cd ../web && pnpm install && pnpm dev              # site
```

## Contribuição e citação

Consulte [`CONTRIBUTING.md`](CONTRIBUTING.md) para diretrizes de desenvolvimento, verificação local (`python3 scripts/ci.py`) e atualização de dados/fontes. Para citar este software, utilize o arquivo [`CITATION.cff`](CITATION.cff).

## Limitações

Resultados dependem das premissas informadas; padrões ilustrativos não representam nenhuma empresa. Preços públicos de bomba (ANP) e tarifas reguladas na entrada da garagem (ANEEL A4 Verde e, no cenário dedicado, ARESC/SCGÁS TG6) podem diferir de compras negociadas — como diesel a granel (TRR), mercado livre (eletricidade ACL ou biometano direto) — e de créditos tributários de frotistas. O TCO não inclui infraestrutura própria de abastecimento/recarga (tanques, compressores e energia elétrica de compressão no GNV, carregadores), reforço de rede elétrica, financiamento, seguros ou impostos sobre propriedade.

## Licenças e atribuição

| Conteúdo | Licença |
| --- | --- |
| Código | [MIT](LICENSE) |
| Textos e documentação originais (`docs/`) | CC BY 4.0 |
| Dados de terceiros | **Não são relicenciados.** Mantêm as licenças e os termos de uso de cada fonte em [`data/sources.json`](data/sources.json) |
| Dados processados (`data/processed/`) e `data/parameters.json` | Mista/segregada: CC BY 4.0 para agregações compatíveis e **ODbL 1.0** *share-alike* nos dados/defaults derivados da ANEEL `P06`; ver [`LICENSE-DATA.md`](LICENSE-DATA.md) |

Regras completas de reuso e privacidade em [`LICENSE-DATA.md`](LICENSE-DATA.md). Os JSONs em `data/processed/` trazem `source_id` e `retrieved_at` (quando aplicável), para preservar a atribuição.
