# Pipeline de Dados — Rota Energética

Módulo Python para ingestão, validação, agregação estatística com Polars e exportação de schemas e datasets do simulador web.

## 1. Visão Geral da Arquitetura

Conecta os dados brutos aos JSONs versionados consumidos pelo site:

```mermaid
flowchart TD
    subgraph S1["1. Preços e Parâmetros"]
        direction TD
        ANP["data/raw/anp/<br/>ca-*.csv"] --> BUILD["pipeline build"]
        EIA["data/raw/eia/<br/>brent-weekly.csv"] --> BUILD
        ANEEL["data/raw/aneel/<br/>tarifas-*.csv"] --> BUILD

        BUILD --> HIST["data/processed/<br/>prices_history.json"]

        HIST --> DEFAULTS["pipeline defaults"]
        ANEEL --> DEFAULTS
        DEFAULTS --> DEF["data/processed/<br/>default_prices.json"]
        DEFAULTS -- "--apply" --> PARAMS["data/parameters.json"]
    end

    subgraph S2["2. Geografia e Estações"]
        direction TD
        IBGE["data/raw/ibge/<br/>brazil_uf.geo.json"] --> STATIONS["pipeline stations"]
        STATIONS --> GEO["data/processed/<br/>brazil_states.geo.json"]
        STATIONS -. "valida /<br/>--input-csv" .-> CORR["data/processed/<br/>corridor_fuel_stations.json"]
    end

    S1 ~~~ S2
```

- **Polars:** Agrega dados da ANP, EIA e ANEEL com baixo uso de memória.
- **Pydantic:** Fonte única de verdade com `extra="forbid"` para premissas, metadados e histórico.
- **Privacidade:** Nenhuma linha por posto ou CNPJ entra nos JSONs públicos (`LICENSE-DATA.md`, seção 4); apenas agregações por município e estado.

## 2. Estrutura de Arquivos

```text
pipeline/
├── pyproject.toml         # Deps (Polars, Pydantic), CLI `pipeline`, cobertura e lint
├── src/pipeline/
│   ├── cli.py             # CLI `argparse` com subcomandos
│   ├── config.py          # Parâmetros e portas da seção 8.2 (`PipelineConfig`)
│   ├── defaults.py        # Mediana de 12 semanas e update de `parameters.json`
│   ├── inspector.py       # SHA-256, contagem de linhas e intervalo de datas
│   ├── register.py        # Registro e verificação SHA-256 de brutos em `data/manifest.json`
│   ├── stations.py        # GeoJSON do IBGE e validação de postos em corredores
│   ├── aggregator/        # Ingestão ANP/EIA/ANEEL, encoding e gates (seção 8.2)
│   └── models/            # Schemas Pydantic e exportação dos 9 JSON Schemas
└── tests/                 # Suíte `pytest` (unitários, schemas, ANEEL e E2E)
```

## 3. Comandos CLI

Invocados via `uv run pipeline <comando>` (`--help` em qualquer nível lista comandos e opções):

### 3.1 `pipeline build`

Varre os dados brutos de `data/raw/` e gera a série histórica semanal agregada em `data/processed/prices_history.json`.

```bash
cd pipeline
uv run pipeline build

# Verifica sem gravar em disco se o payload mudou
uv run pipeline build --check

# Ignora portas da seção 8.2 (uso excepcional)
uv run pipeline build --skip-gates
```

- Decodifica `utf-8-sig`, `utf-8` e `cp1252` sem corrupção silenciosa.
- Calcula mediana por `(uf, municipio)` e mediana estadual em SC por semana ISO, com fallback nacional quando SC tem menos de 3 municípios.
- Converte para R$/MJ via poder calorífico de referência `(parameters.json)`.
- Agrega Brent semanal (US$/bbl) e eletricidade (`eletrico`, Grupo A4 Verde CELESC/ANEEL com ICMS pré/pós-LC 194/2022 e PIS/COFINS efetivo).
- Conta linhas descartadas, valida portas da seção 8.2 (avisa se a defasagem passa do limiar) e mantém `generated_at` sem mudança de payload.

### 3.2 `pipeline defaults`

Calcula a mediana móvel de 12 semanas na ANP e extrai a tarifa comercial de referência da ANEEL com tributos.

```bash
cd pipeline
# Grava data/processed/default_prices.json sem alterar data/parameters.json
uv run pipeline defaults

# Atualiza também data/parameters.json (sincroniza Biometano padrão P05 + "Adaptada"; preserva contratos customizados)
uv run pipeline defaults --apply

# Opcional: sobrescrever explicitamente o preço de referência do biometano (R$/m³)
uv run pipeline defaults --apply --biomethane-price 5.92
```

- Diesel B (S10): Mediana de 12 semanas da ANP em SC (`P01`, **Adaptada**).
- GNV: Mediana de 12 semanas da ANP em SC (`P01`, **Adaptada**).
- Biometano: Estimativa dinâmica adaptada para SC ancorada à mediana de 12 semanas do GNV ANP (`P01`) + prêmio da molécula Campos Novos-SC (`P05` / `P09`, **Adaptada**); preserva entradas customizadas com outro selo salvo `--biomethane-price`.
- Eletricidade: Grupo A4 Verde CELESC/ANEEL (fora de ponta + 400 kW / 40 MWh-mês) com 22,5% de tributos por dentro (`ICMS 17% + PIS/COFINS efetivo 5,5%`; `P06`, **Adaptada**).

### 3.3 `pipeline export-schemas`

Exporta os JSON Schemas dos modelos Pydantic para `schemas/`.

```bash
cd pipeline
uv run pipeline export-schemas
```

- Gera os schemas de `manifest`, `parameters`, `sources`, `prices_history`, `default_prices`, `corridors`, `corridor_fuel_stations`, `local_pollutants` e `global_benchmarks`.
- `test_no_schema_drift` na CI garante sincronia com os modelos.

### 3.4 `pipeline register`

Registra e audita arquivos brutos baixados manualmente em `data/manifest.json` (SHA-256, linhas e intervalo de datas).

```bash
cd pipeline
uv run pipeline register \
  --source P01 \
  --origin-url "https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/serie-historica-de-precos-de-combustiveis" \
  --file ../data/raw/anp/ca-2026-02.csv
```

#### Subconjuntos filtrados da ANP (`ca-2026-*-diesel-gnv.csv`)

Os arquivos mensais/semanais `data/raw/anp/ca-2026-m*-diesel-gnv.csv` foram gerados a partir dos CSVs oficiais do Levantamento de Preços de Combustíveis (LPC) da ANP antes do `pipeline register`, filtrando apenas as linhas cujo campo `Produto` pertence ao conjunto `{'DIESEL', 'DIESEL S10', 'GNV'}`. O filtro preserva integralmente o delimitador (`;`), o cabeçalho original de colunas e a codificação de caracteres do arquivo de origem, reduzindo cada arquivo mensal de ~70 MB para ~4 MB sem omitir nenhum registro de `DIESEL S10` ou `GNV`.

### 3.5 `pipeline verify`

Verifica a integridade dos arquivos brutos em `data/raw/` comparando a existência no disco e o hash SHA-256 de cada entrada registrada em `data/manifest.json`.

```bash
cd pipeline
uv run pipeline verify

# Opcional: apontar outro manifesto ou diretório raiz
uv run pipeline verify --manifest ../data/manifest.json --root ..
```

- Retorna código `0` e exibe o total de entradas verificadas quando todos os arquivos existem e os hashes conferem.
- Retorna código `1` com diagnóstico em `stderr` se o manifesto estiver ausente, inválido, vazio ou se algum arquivo estiver faltando ou com divergência de SHA-256.

### 3.6 `pipeline stations`

Gera o GeoJSON simplificado das UFs (IBGE) e valida/ingere o catálogo em `data/processed/corridor_fuel_stations.json`.

```bash
cd pipeline
uv run pipeline stations
# Opcional: ingerir CSV sanitizado sem refazer o GeoJSON
uv run pipeline stations --input-csv ../data/raw/postos_sanitizados.csv --skip-geojson
```

## 4. Estratégia de Testes e Qualidade de Código

Cobertura mínima de ramos de 80% na CI:

```bash
cd pipeline

# Testes e cobertura de ramos (exigida pela CI)
uv run pytest --cov=pipeline --cov-branch --cov-report=term-missing --cov-fail-under=80

# Verificação de lint e formatação (Ruff)
uv run ruff check .
uv run ruff format --check .

# Verificação estática de tipos (Pyrefly)
uv run pyrefly check
```

A suíte em `tests/` cobre:

- `test_aneel_validation.py`: A4 Verde vs. fallback B3, tributação pré/pós-LC 194/2022 e portas da seção 8.2.
- `test_cli.py`: Subcomandos, `--help`, entradas inválidas e códigos de saída.
- `test_parameters.py`: Limites de `parameters.json` e paridade entre `parameters.json`, `default_prices.json` e `prices_history.json`.
- `test_pipeline.py`: Agregação com CSVs sintéticos, encodings, fallback em SC, portas da seção 8.2 e `generated_at`.
- `test_pipeline_e2e.py`: Fluxo `export-schemas` → `build` → `defaults` → `--apply` e estabilidade de `generated_at`.
- `test_register.py`: Hash SHA-256, inspeção de CSVs e registro em `manifest.json`.
- `test_schemas.py`: Ausência de deriva entre modelos Pydantic e `schemas/*.schema.json`.
- `test_stations.py`: GeoJSON das UFs e validação referencial/privacidade das estações em corredores.
