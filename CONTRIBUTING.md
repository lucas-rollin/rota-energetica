# Contribuindo para o Rota Energética

Obrigado pelo interesse em contribuir com o **Rota Energética**! Este repositório reúne um site estático em Astro/React (`web/`) e um pipeline de ingestão, validação e agregação de dados em Python (`pipeline/`).

## Requisitos

- **Node.js** `>=24.18.0` e **pnpm** (`web/`)
- **Python** `>=3.13` e **uv** (`pipeline/`)

## Fluxo de desenvolvimento

1. Faça um fork e crie um branch descritivo a partir de `main` (ex.: `feat/nova-fonte` ou `fix/calculo-payback`).
2. Instale as dependências:
   ```bash
   cd pipeline && uv sync --locked
   cd ../web && pnpm install --frozen-lockfile
   ```
3. Antes de abrir um Pull Request, execute a suíte completa de verificação local:
   ```bash
   ./scripts/ci.sh
   ```
   Isso executa:
   - **Pipeline (`pipeline/`):** `ruff check`, `ruff format --check`, `pyrefly check` e `pytest` (cobertura mínima de `80%`, além de verificação de *schema drift* em `schemas/`).
   - **Site (`web/`):** `eslint`, `prettier --check`, `vitest` com cobertura, `astro check`, `astro build` e testes E2E/acessibilidade com Playwright (`pnpm test:e2e`).

## Alterando parâmetros, dados ou esquemas

- **Parâmetros e fontes:** Todas as premissas em [`data/parameters.json`](data/parameters.json) e catálogos em `data/processed/` devem referenciar um `source_id` válido em [`data/sources.json`](data/sources.json).
- **Esquemas Pydantic:** Se alterar modelos em `pipeline/src/pipeline/models/`, sincronize os JSON Schemas executando:
  ```bash
  cd pipeline && uv run pipeline export-schemas
  ```
- **Governança de dados e licenças:** Não submeta arquivos brutos de terceiros ao repositório (`data/raw/` é ignorado pelo Git) nem publique registros desagregados por estabelecimento. Respeite integralmente as regras de [`LICENSE-DATA.md`](LICENSE-DATA.md) (incluindo atribuição e *share-alike* ODbL quando aplicável).

## Padrões de qualidade

- **Acessibilidade:** Mantenha fonte mínima de `12px` (`text-xs`), contraste WCAG 2.1 AA nos temas claro e escuro, e tabelas acessíveis nos gráficos.
- **Idioma:** A interface, documentação (`docs/`) e mensagens exibidas ao usuário são escritas em **Português do Brasil (pt-BR)**; identificadores de código e mensagens de commit seguem inglês no formato [Conventional Commits](https://www.conventionalcommits.org/).
