# Dados Processados (`data/processed/`)

Este diretório contém os catálogos e séries agregadas publicados pelo pipeline do **Rota Energética** e consumidos diretamente pelo site estático em Astro. As regras gerais de governança jurídica estão em [`LICENSE-DATA.md`](../../LICENSE-DATA.md).

## Matriz de licenciamento por arquivo

| Arquivo | Escopo | Fontes principais (`source_id`) | Regime / Licença aplicável |
| --- | --- | --- | --- |
| `prices_history.json` | Séries semanais agregadas de diesel, GNV, Brent e tarifa elétrica A4 | `P01` (ANP), `P02` (EIA), `P06` (ANEEL) | **Misto / segregado:** agregados de código/estrutura sob **CC BY 4.0** com atribuição; **exceção ODbL 1.0** (`share-alike`) para `fuels.eletrico` (ANEEL `P06`) e domínio público / ODC-PDDL 1.0 para `fuels.brent` (`P02`). |
| `default_prices.json` | Valores padrão de energia derivados das últimas 12 semanas / tarifas vigentes | `P01` (ANP), `P05` (H2A Campos Novos + ARESC/SCGÁS + ANP), `P06` (ANEEL) | `diesel`/`gnv` derivam de `P01` (**CC BY 4.0**); `eletrico` deriva de `P06` (**ODbL 1.0**); `biometano` (`P05`, Categoria D) é referência **Adaptada** dinâmica ancorada ao GNV ANP (`P01`) + prêmio da molécula em SC. |
| `local_pollutants.json` | Fatores regulatórios de emissões locais (MP, NOx) e comparação Proconve | `E07` | Atos oficiais **Categoria A** (`E07`, CONAMA nº 490/2018 PROCONVE P8). |
| `brazil_states.geo.json` | Malha cartográfica simplificada das 27 UFs do Brasil | `I14` (IBGE) | **CC BY 4.0** / uso livre com atribuição ao IBGE (`Categoria B`). |
| `corridors.json` | Perfil físico, traçado de 10 eixos logísticos e avaliações comparativas | `I12`, `E05`, `P09`, `V01`, `V10`, `I01`, `I05`, `I07`, `I09` | Síntese editorial original (**CC BY 4.0**) combinando bases públicas **Categoria A/B** (`I12`, `E05`, `P09`, `V01`, `V10`, `I07`) e proxies **Ilustrativos** **Categoria D** (`I01`, `I05`, `I09`). |
| `corridor_fuel_stations.json` | Hubs rodoviários agregados (sem CNPJ/endereço privado) e proxies HPC | `I07`, `I09`, `I15`, `I16`, `I01` | Hubs GNV/Biometano combinam cadastros/concessionárias **Categoria B/D** sem PII (`I09`, `I15`, `I16` Adaptada; `I07` Ilustrativa para alta vazão pesada); hubs HPC (`I01`) são proxies **Ilustrativos** **Categoria D**. |
| `global_benchmarks.json` | Matriz elétrica internacional (BR, EU-27, US, CN), renováveis e benchmarks | `E01`, `E02`, `E05`, `E08`, `E09`, `E10`, `I13`, `I17`, `P06`, `P11`, `V10` | **Categoria A/B** com atribuição aos titulares (`EPE`, `MCTI`, `CNPE`, `Ember/EIA`, `IEA`, `ANEEL` ODbL para custos locais). |

## Política de regeneração

- Os arquivos gerados por séries oficiais (`prices_history.json`, `default_prices.json`, `brazil_states.geo.json`) podem ser reconstruídos via `uv run --project pipeline pipeline ...` a partir dos arquivos em `data/raw/`.
- Os catálogos curados (`corridors.json`, `corridor_fuel_stations.json`, `global_benchmarks.json`, `local_pollutants.json`) passam pelos validadores Pydantic e testes espaciais/referenciais em `pipeline/tests/`.
