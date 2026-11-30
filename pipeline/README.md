# Pipeline de Dados — Rota Energética

Módulo Python responsável pela ingestão, validação de integridade, agregação estatística com Polars e exportação de schemas e datasets processados para o simulador web.

## 1. Visão Geral da Arquitetura

O pipeline conecta os dados brutos aos artefatos versionados consumidos pelo site:

```mermaid
flowchart TD
    subgraph S1["1. Prices & Parameters"]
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

    subgraph S2["2. Geography & Stations"]
        direction TD
        IBGE["data/raw/ibge/<br/>brazil_uf.geo.json"] --> STATIONS["pipeline stations"]
        STATIONS --> GEO["data/processed/<br/>brazil_states.geo.json"]
        STATIONS -. "valida /<br/>--input-csv" .-> CORR["data/processed/<br/>corridor_fuel_stations.json"]
    end

    S1 ~~~ S2
```

- **Polars:** Processamento rápido e com baixo uso de memória dos arquivos da ANP, EIA e tarifas da ANEEL.
- **Pydantic (Single Source of Truth):** Modelos formais com `extra="forbid"`, validando premissas, metadados e histórico.
- **Governança e Privacidade:** Nenhuma linha de dado bruto por posto ou CNPJ é exportada para os JSONs públicos (`LICENSE-DATA.md` §5). Apenas agregações estatísticas por município e estado são publicadas.

## 2. Comandos CLI

A CLI unificada é invocada através de subcomandos via `uv run pipeline <comando>`:

### 2.1 `pipeline build`

Varre os dados brutos de `data/raw/` e gera a série histórica semanal agregada em `data/processed/prices_history.json`.

```bash
cd pipeline
uv run pipeline build

# Verifica sem gravar em disco se o payload mudou
uv run pipeline build --check

# Ignora portas de validação da Metodologia §8.2 (uso excepcional)
uv run pipeline build --skip-gates
```

- Detecta e decodifica encodings heterogêneos (`utf-8-sig`, `utf-8` e `cp1252`), transcodificando arquivos legados sem corrupção silenciosa.
- Calcula a mediana de preços por `(uf, municipio)` e a mediana estadual para Santa Catarina por semana ISO.
- Aplica fallback nacional automático quando a semana possuir menos de 3 municípios amostrados em SC.
- Converte preços nominais em R$/MJ utilizando o poder calorífico de referência (`parameters.json`).
- Agrega a série semanal de Brent em US$/bbl e a série histórica de eletricidade (`eletrico`, tarifa Grupo A4 Verde da CELESC/ANEEL com ICMS histórico pré e pós-LC 194/2022 e PIS/COFINS efetivo).
- Contabiliza linhas descartadas e valida portas de integridade da Metodologia §8.2 (emitindo aviso caso a última observação ultrapasse o limiar de defasagem temporal configurado) e preserva `generated_at` quando não há mudança de payload.

### 2.2 `pipeline defaults`

Calcula a mediana móvel das últimas 12 semanas (janela metodológica padrão) para combustíveis observados na ANP e extrai a tarifa comercial de referência da ANEEL com tributos.

```bash
cd pipeline
# Grava data/processed/default_prices.json sem alterar data/parameters.json
uv run pipeline defaults

# Atualiza também data/parameters.json com os novos preços padrão calculados
uv run pipeline defaults --apply
```

- **Diesel B (S10):** Mediana de 12 semanas da ANP em SC (`P01`, badge **Adaptada**).
- **GNV:** Mediana de 12 semanas da ANP em SC (`P01`, badge **Adaptada**).
- **Biometano:** Preço de referência ilustrativo fixado em R$ 4,60/m³ (`P05`, badge **Ilustrativa**).
- **Eletricidade:** Tarifa homologada ANEEL **Grupo A4 Verde** da CELESC (energia fora de ponta + demanda contratada de 400 kW / 40 MWh-mês) com incidência tributária por dentro de **22,5%** (`ICMS 17% + PIS/COFINS efetivo médio de 5,5%`; `P06`, badge **Adaptada**).

### 2.3 `pipeline export-schemas`

Exporta os 9 JSON Schemas atualizados a partir dos modelos Pydantic para a pasta `schemas/`.

```bash
cd pipeline
uv run pipeline export-schemas
```

- Gera `manifest.schema.json`, `parameters.schema.json`, `sources.schema.json`, `prices_history.schema.json`, `default_prices.schema.json`, `corridors.schema.json`, `corridor_fuel_stations.schema.json`, `local_pollutants.schema.json` e `global_benchmarks.schema.json`.
- A integridade contratual é verificada pelo teste unitário `test_no_schema_drift` na CI.

### 2.4 `pipeline register`

Registra e audita novos arquivos brutos baixados manualmente em `data/manifest.json`.

```bash
cd pipeline
uv run pipeline register \
  --source P01 \
  --origin-url "https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/serie-historica-de-precos-de-combustiveis" \
  --file ../data/raw/anp/ca-2026-02.csv
```

Calcula checksum SHA-256, contagem de linhas e intervalo de datas do arquivo.

### 2.5 `pipeline stations`

Gera o GeoJSON simplificado das UFs do Brasil a partir dos dados do IBGE e valida/ingere o catálogo de postos e eletropostos em corredores (`data/processed/corridor_fuel_stations.json`).

```bash
cd pipeline
uv run pipeline stations
# Opcional: ingerir CSV sanitizado e pular reconstrução do GeoJSON
uv run pipeline stations --input-csv ../data/raw/postos_sanitizados.csv --skip-geojson
```

## 3. Testes e Qualidade de Código

Para executar a suíte de testes e os linters do pipeline:

```bash
cd pipeline

# Executar testes unitários e de integração
uv run pytest

# Verificação de lint e formatação (Ruff)
uv run ruff check .
uv run ruff format --check .

# Verificação estática de tipos (Pyrefly)
uv run pyrefly check
```

A suíte de testes inclui:

1. `test_parameters.py`: Validação de consistência e limites de `data/parameters.json`, catálogos processados e paridade entre `parameters.json`, `default_prices.json` e `prices_history.json`.
2. `test_pipeline.py`: Agregação ANP/EIA/ANEEL com CSVs sintéticos, detecção de encoding (`utf-8` / `cp1252`), fallback municipal `(uf, municipio)`, portas §8.2 e estabilidade de `generated_at`.
3. `test_register.py`: Verificação de cálculo de hash e registros no manifest.
4. `test_schemas.py`: Prevenção contra deriva entre os modelos Python e os 9 JSON Schemas versionados.
5. `test_stations.py`: Geração de GeoJSON das UFs e validação referencial/privacidade do catálogo de estações em corredores.
