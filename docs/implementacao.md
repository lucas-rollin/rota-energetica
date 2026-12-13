# Arquitetura de Implementação

> **Autoridade documental:** [`metodologia.md`](metodologia.md) define as regras normativas. Este documento apenas mapeia essa especificação na arquitetura atual do repositório. Detalhes de comandos, diretórios e testes estão em [`pipeline/README.md`](../pipeline/README.md) e [`web/README.md`](../web/README.md).

## 1. Fluxo de Dados e Contratos

```text
data/raw/ (ANP, EIA, ANEEL, IBGE)
   │
   ▼  pipeline Python (Pydantic + Polars)
data/processed/*.json  +  data/parameters.json  +  data/sources.json  +  data/manifest.json
   │                         (modelos Pydantic exportam 9 schemas em schemas/*.schema.json)
   ▼  importação estática em tempo de build / fetch (Astro + React + TypeScript)
Motor web/src/lib/calc/  ──▶  Ilhas interativas (index.astro, fontes.astro e 404.astro)
```

- **Schemas e validação Python:** Modelos em `pipeline/src/pipeline/models/` geram os 9 JSON Schemas em `schemas/` (checados por `test_schemas.py`, incluindo `$schema`).
- **Exceção GeoJSON:** `data/processed/brazil_states.geo.json` (`pipeline/src/pipeline/stations.py`) não tem schema próprio em `schemas/` e é validado estruturalmente por `test_stations.py` (27 UFs).
- **Tipos e paridade Python/TypeScript:** a paridade das fórmulas de cálculo entre o motor TypeScript (`web/src/lib/calc/calculator.test.ts`) e a referência Python (`pipeline/tests/test_parameters.py`) é testada automaticamente contra [`data/golden_vectors.json`](../data/golden_vectors.json). Já a paridade estrutural entre os JSON Schemas (`schemas/*.schema.json`) e os tipos TypeScript (`web/src/lib/types/*.ts`) é mantida manualmente (sem geração automática nem validação com Ajv).
- **Entradas vs. derivados:** `data/parameters.json` guarda `general.*` e `vehicles.{diesel,gnv,biometano,eletrico}.*`. O validador de `SimulationParameters` bloqueia persistir os derivados `vehicles.diesel.energy_density`, `vehicles.diesel.carbon_intensity` e `vehicles.biometano.consumption` no JSON de entrada.

## 2. Mapeamento Metodologia para Código

| Seção Normativa | Responsabilidade | Implementação |
| --- | --- | --- |
| **Seção 2** Veículos | Modelos de referência e comparabilidade | `data/sources.json` (`V06`–`V08`), `TcoMethodologyNotes.tsx`, `web/src/pages/fontes.astro` |
| **Seção 3.1** Fontes | Catálogo (`P01`–`P11`) e premissas de preço | `data/sources.json`, `data/parameters.json`, `web/src/pages/fontes.astro` |
| **Seção 3.2** Arredondamento e padrões | `ROUND_HALF_UP`, janela de 12 semanas (ANP) e período recente (ANEEL) | `round_half_up` (`models/common.py`), `compute_default_prices` (`defaults.py`), `parse_aneel_csv` (`aggregator/aneel.py`), `roundHalfUp` (`web/src/lib/data/pricesHistory.ts`) |
| **Seção 3.3** Histórico e janelas | Séries semanais, `price_mj` e seleção/snap de janela | `pipeline/src/pipeline/aggregator/` → `prices_history.json`; `computeRoundedMedian` e `resolveHistoricalFuelPrices` (`pricesHistory.ts`) em `HistoricalPricePicker.tsx` e `PriceHistoryChart.tsx` |
| **Seção 4.1** Parâmetros | Limites, `step`, `source_id` e `badge` | `models/parameters.py`, `data/parameters.json`, `web/src/lib/types/parameters.ts` |
| **Seção 4.2** Custos/km | `C_rede`, consumo derivado do biometano e ARLA 32 | `web/src/lib/calc/cost.ts`, `simulator.ts`, `VehicleParametersPanel.tsx`, `VehicleQuickEditor.tsx` |
| **Seção 4.3** TCO e nivelado | `PVIFA`, VP operacional, VP residual e custo nivelado/km | `calculateAnnuityDiscountFactor` e `calculateTco` (`web/src/lib/calc/tco.ts`) |
| **Seção 4.4** Valor residual | Cenários `-15 p.p.`, `0 p.p.` e `+15 p.p.` com `clamp` | `applyResidualScenario` e `simulateResidualSensitivity` (`web/src/lib/calc/simulator.ts`) |
| **Seção 4.5** Financeiro base | Padrões de `D`, `h` inteiro positivo e `r` | `data/parameters.json`, `validateSimulationParameters` (`simulator.ts`) |
| **Seção 4.6** *Payback* | `Fluxo_acum(t)` (`0..h`), cruzamento operacional vs. Diesel e etapa final de revenda (`TCO`) | `calculateYearlyCumulativeCosts`, `calculateDieselPaybackCrossovers` e `getDieselPaybackOutcomes` (`web/src/lib/calc/payback.ts`), `PaybackTimelineChart.tsx` (`#simulador`) |
| **Seção 4.7** Sensibilidade (Tornado) | Análise OAT (`oat` na diferença de TCO vs. Diesel) e pontos de empate (*break-even*) | `calculateTcoSensitivity`, `calculateDieselBreakEvens` (`web/src/lib/calc/sensitivity.ts`), `tcoSensitivityModel.ts`, `TcoComparisonChart.tsx` (`#simulador`) |
| **Seção 5.1** Fronteira WtW | Alinhamento de fronteiras regulatórias | `data/sources.json` (`E01`, `E02`, `E04`, `E09`), `web/src/components/esg/MethodologyNotes.tsx` |
| **Seção 5.2** Emissões e Diesel B | Ponderação energética (`35.5` e `33.14` MJ/L) | `web/src/lib/calc/emissions.ts`, `compute_diesel_blended_lhv` (`models/parameters.py`) |
| **Seção 5.3** Escopos e poluentes | Escopos 1/2/3 e limites WHTC / PROCONVE P8 | `calculateFleetEsg` (`web/src/lib/calc/esg.ts`), `EsgDashboard.tsx` (`#emissoes`), `local_pollutants.json` |
| **Seção 6.1** Autonomia e carga | Autonomias (`350` / `650 km`) e penalidade `Δm` | `MapControlsBar.tsx`, `payloadPenaltyKg` (`simulator.ts`, `FleetImpactBanner.tsx`) |
| **Seção 6.2** Corredores | Buffer `15 km`, passo `10 km`, contínua `100 %`, extremidades/descontinuidade `60 %–<100 %`, deserto `< 60 %` e `high_flow_truck_ready` | `computeCorridorCoverageStats` (`web/src/lib/utils/geo.ts`), `CorridorInfrastructureMap.tsx`, `CoverageDiagnosticsStrip.tsx`, `MapControlsBar.tsx` (`#corredores`) |
| **Seção 6.3** Benchmark global | `gCO₂eq/t·km` e custo no eixo (`0.42` e `0.9`) | `calculateCrankshaftMetrics` (`web/src/lib/calc/crankshaft.ts`), `GlobalBenchmarkDashboard.tsx` (`#benchmark-global`), `global_benchmarks.json` |
| **Seção 7** Exibição | Tabela acessível, resumos e escopo visível | `ChartContainer.tsx`, `ResultCards.tsx`, `TcoMethodologyNotes.tsx` |
| **Seção 8.1** Vetores e invariantes | Bordas (`r = 0`, `h = 1`, `η < 1`) e `golden_vectors.json` | `web/src/lib/calc/*.test.ts`, `pipeline/tests/test_parameters.py` |
| **Seção 8.2** Portas e reprodutibilidade | Erros vs. aviso (`45` dias) e `generated_at` | `validate_prices_history_gates` (`aggregator/validation.py`), `save_if_payload_changed` (`models/common.py`) |
| **Seção 9** Fronteira do modelo | Exclusões do escopo atual | `TransparencyDisclaimer.tsx`, `TcoMethodologyNotes.tsx`, `web/src/pages/fontes.astro` |
| **Seção 10** Transparência | 7 avisos obrigatórios e selos de confiabilidade | `TransparencyDisclaimer.tsx`, `SourceCard.tsx`, `SourceModal.tsx`, `web/src/pages/fontes.astro` |

## 3. Desvios Conhecidos e Limitações de Implementação

1. **Crédito de metano evitado em `global_benchmarks.json`:** A Seção 6.3 não admite crédito negativo não padronizado de metano evitado na fronteira WtW, mas `global_benchmarks.json` mantém `biomethane_vinasse = -18.4` (`GlobalKpiStrip.tsx`, `GlobalWtwBars.tsx`), com ressalva em `GlobalMethodologyNotes.tsx` frente ao fator CNPE (`8,55 gCO₂eq/MJ`).
2. **Paridade manual entre JSON Schemas e tipos TypeScript:** enquanto a paridade matemática das fórmulas é verificada automaticamente via [`data/golden_vectors.json`](../data/golden_vectors.json) (em `web/src/lib/calc/calculator.test.ts` e `pipeline/tests/test_parameters.py`), a correspondência entre `schemas/*.schema.json` e `web/src/lib/types/*.ts` é mantida manualmente (sem geração automática de tipos); os dados em `data/` são validados via Pydantic e `sources.test.ts` confere referências.
3. **Arredondamento no `VehicleQuickEditor.tsx`:** Exibe e edita consumo com `2` casas decimais para `eletrico` (step `0,05`) e `1` casa decimal para combustíveis líquidos/gasosos, enquanto `VehicleParametersPanel.tsx` mantém precisão integral; para `biometano`, ambos mostram apenas o valor derivado em leitura.

## 4. Verificação Integrada

A execução contínua completa (lint, tipos, testes com cobertura mínima de 80%, build e E2E) roda via [`scripts/ci.py`](../scripts/ci.py) e [`.github/workflows/ci.yml`](../.github/workflows/ci.yml).
