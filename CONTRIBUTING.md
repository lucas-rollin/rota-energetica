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

3. Antes de abrir um Pull Request, execute a suíte completa de verificação local com [`scripts/ci.py`](scripts/ci.py):

   ```bash
   python3 scripts/ci.py        # Linux / macOS
   py scripts/ci.py             # Windows (PowerShell / CMD)
   ```

   Você também pode executar etapas isoladas durante o desenvolvimento:

   ```bash
   python3 scripts/ci.py --pipeline   # apenas pipeline Python
   python3 scripts/ci.py --web        # apenas lint, tipos, Vitest e build web
   python3 scripts/ci.py --skip-e2e   # pipeline + web sem Playwright
   python3 scripts/ci.py --e2e        # apenas Playwright E2E + Axe (após build)
   ```

## Alterando parâmetros, dados ou esquemas

- **Parâmetros e fontes:** Todas as premissas em [`data/parameters.json`](data/parameters.json) e catálogos em `data/processed/` devem referenciar um `source_id` válido em [`data/sources.json`](data/sources.json).
- **Esquemas Pydantic:** Se alterar modelos em `pipeline/src/pipeline/models/`, sincronize os JSON Schemas executando:

  ```bash
  cd pipeline && uv run pipeline export-schemas
  ```

- **Governança de dados e licenças:** Não submeta arquivos brutos de terceiros ao repositório (`data/raw/` é ignorado pelo Git) nem publique registros desagregados por estabelecimento. Respeite integralmente as regras de [`LICENSE-DATA.md`](LICENSE-DATA.md) (incluindo atribuição e *share-alike* ODbL quando aplicável).

## Padrões de qualidade

Todo PR precisa passar nos mesmos portões automatizados de [`.github/workflows/ci.yml`](.github/workflows/ci.yml) e [`scripts/ci.py`](scripts/ci.py):

- **Pipeline Python (`pipeline/`):**
  - Formatação e lint com Ruff (`uv run ruff check .` e `uv run ruff format --check .`).
  - Tipagem estática com Pyrefly (`uv run pyrefly check`, `0` erros).
  - Testes com `pytest` (`--cov-branch --cov-fail-under=80`), incluindo paridade de `schemas/*.json`, `data/golden_vectors.json` e `data/sources.json`.
- **Site estático (`web/`):**
  - Lint e formatação com ESLint e Prettier (`pnpm lint` e `pnpm format:check`).
  - Checagem de tipos Astro/TypeScript (`pnpm check`) e build limpo (`pnpm build`).
  - Testes unitários com Vitest (`pnpm test:coverage`), exigindo `≥80%` de cobertura em *lines*, *statements*, *functions* e *branches* nos módulos cobertos.
- **Documentação (`*.md`):**
  - Opcional na verificação local: se utilizar `markdownlint-cli2` globalmente ou no editor, siga as regras de [`.markdownlint-cli2.jsonc`](.markdownlint-cli2.jsonc) (não é executado automaticamente em `scripts/ci.py` nem no CI).
- **Acessibilidade e E2E (`web/tests/e2e/`):**
  - Suíte Playwright (`pnpm test:e2e`) com auditoria `@axe-core/playwright` (`0` violações `critical` ou `serious` WCAG 2.1 AA nas rotas `/` e `/fontes` em tema claro e escuro), ausência de overflow horizontal em `390px` e fonte mínima de `12px` (`text-xs`), além de tabelas acessíveis nos gráficos.
- **Idioma e commits:** Interface, documentação (`docs/`) e mensagens exibidas ao usuário são escritas em **Português do Brasil (pt-BR)**; identificadores de código e mensagens de commit seguem inglês no formato [Conventional Commits](https://www.conventionalcommits.org/).
