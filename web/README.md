# Web — Rota Energética

Frontend estático do **Rota Energética** com [Astro](https://astro.build), [React](https://react.dev), [Tailwind CSS](https://tailwindcss.com), [DaisyUI](https://daisyui.com), [Apache ECharts](https://echarts.apache.org) e TypeScript.

## Estrutura

```text
web/
├── public/                 # Estáticos na raiz (favicon.*, og-image.png, apple-touch-icon.png, manifest.webmanifest, robots.txt)
├── src/
│   ├── components/         # Ilhas React e UI por domínio
│   │   ├── common/         # Primitivos compartilhados (gráficos, inputs, fontes, metodologia)
│   │   ├── corridors/      # Mapa, tabela e cobertura de corredores
│   │   ├── esg/            # Escopos 1/2/3, WtW e emissões PROCONVE P8
│   │   ├── global/         # Comparativo global, matriz regional e virabrequim
│   │   ├── history/        # Série histórica de preços e tabela acessível
│   │   └── simulator/      # Simulador TCO e hook `useSimulationState`
│   │       ├── charts/     # Gráficos de TCO e payback
│   │       ├── parameters/ # Parâmetros gerais, por veículo e avançados
│   │       └── tuner/      # Ajuste rápido, janela histórica e energia
│   ├── layouts/            # Layout base, navegação, SEO e tema
│   ├── lib/                # Domínio e utilitários fora da UI
│   │   ├── calc/           # Motor puro (TCO, payback, sensibilidade, emissões, ESG, virabrequim, global)
│   │   ├── data/           # Loaders e adaptadores de fontes e séries
│   │   ├── theme/          # Tokens ECharts, cores de combustíveis e `useDarkMode`
│   │   ├── types/          # Tipos de parâmetros, cenários, preços e catálogos
│   │   └── utils/          # Formatação pt-BR, geometria e debounce
│   ├── pages/              # Rotas estáticas (`index.astro`, `fontes.astro`, `404.astro`, `sitemap.xml.ts`)
│   └── styles/             # CSS global, Tailwind e DaisyUI
└── tests/
    └── e2e/                # Smoke tests Playwright (`smoke.spec.ts`)
```

## Comandos

Execute a partir de `web/` (requer Node.js `>=24.18.0` e `pnpm`):

```bash
pnpm install      # Instala dependências
pnpm dev          # Servidor local de desenvolvimento (http://localhost:4321/rota-energetica/)
pnpm build        # Compila o site estático de produção em dist/
pnpm preview      # Serve o build de dist/ localmente
```

## Testes e Qualidade

```bash
pnpm lint          # ESLint (TS, Astro, React Hooks)
pnpm format:check  # Checa formatação (Prettier)
pnpm check         # Checa tipos (`astro check`)
pnpm test          # Testes unitários e de dados (Vitest)
pnpm test:coverage # Cobertura mínima de 80% (Vitest)
pnpm test:e2e      # Smoke tests E2E (Playwright; requer `pnpm build`)
```

- **Unitários e cobertura:** `pnpm test:coverage` exige cobertura mínima de 80% em `src/lib/**/*.ts` (exceto `src/lib/types/**` e `index.ts`) e nos módulos de lógica pura de `corridors/`, `history/` e `simulator/` (`corridorSelection.ts`, `corridorMapOption.ts`, `priceHistoryData.ts`, `tcoComparisonModel.ts`, `tcoSensitivityModel.ts`, `paybackTimelineOption.ts`, `parameterValidation.ts`). Além do motor matemático, valida integridade de `source_id` e metadados dos catálogos.
- **E2E:** `tests/e2e/smoke.spec.ts` sobe `pnpm preview` em `http://127.0.0.1:4322/rota-energetica/` (requer `pnpm build` antes), checa ausência de erros de console/HTTP, acessibilidade WCAG 2.1 AA e interatividade das ilhas do simulador, histórico e corredores.
