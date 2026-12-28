# Metodologia

Documento metodológico do **Rota Energética**. Define o que o simulador calcula, suas fontes de dados, premissas e limitações.

Os identificadores (`P01`, `E01`, `V01`...) remetem a [`fontes.md`](fontes.md) e ao catálogo de fontes. A implementação em software e arquivos está em [`implementacao.md`](implementacao.md).

> Estimativas educacionais para comparação de cenários; não substituem estudos técnicos, econômicos ou ambientais para decisões de investimento.

## Dados e esquemas

Os insumos numéricos e os conjuntos de dados derivados seguem contratos formais em JSON:

- **Premissas e limites de entrada:** [`data/parameters.json`](../data/parameters.json) (validado por [`schemas/parameters.schema.json`](../schemas/parameters.schema.json), `schema_version: 1`) reúne na raiz `general.*` e `vehicles.{diesel,gnv,biometano,eletrico}.*` para o segmento **Caminhão Pesado** (`truck`) e, sob o bloco opcional `segments.bus`, o perfil completo do segmento **Ônibus Urbano** (`bus`). Campos derivados por equação (`vehicles.diesel.energy_density`, `vehicles.diesel.carbon_intensity` e `vehicles.biometano.consumption`) **não** entram como parâmetros de entrada em nenhum segmento.
- **Catálogo e auditoria:** [`data/sources.json`](../data/sources.json) (`sources.schema.json`) e [`data/manifest.json`](../data/manifest.json) (`manifest.schema.json`).
- **Dados derivados e contexto (`data/processed/`):** `prices_history.json`, `default_prices.json`, `corridors.json`, `corridor_fuel_stations.json` e `local_pollutants.json` (cada um com seu esquema em `schemas/`), além de `brazil_states.geo.json`.
- **Vetores de referência cruzada:** [`data/golden_vectors.json`](../data/golden_vectors.json) traz casos numéricos completos para validação independente em planilhas, R ou Python.
- **Fronteira de reprodutibilidade:** dados brutos em `data/raw/`, `data/parameters.json` e as regras da Seção 3 determinam integralmente os artefatos em `data/processed/`.

## 1. Escopo e premissas do modelo

Compara Diesel B, GNV (GNC), biometano e eletricidade a bateria para veículos pesados rodoviários (**Caminhão Pesado**) e transporte coletivo (**Ônibus Urbano**).

| Dimensão | Decisão no modelo | Justificativa e limitação |
| --- | --- | --- |
| Alternativas | Diesel B, GNV, biometano e elétrico a bateria | Tecnologias relevantes para descarbonização de frotas pesadas |
| Canal de abastecimento | Referências públicas e reguladas (bomba ANP no padrão para líquidos/gases; base própria via ANEEL A4 Verde no elétrico e cenário opcional SCGÁS TG6 no GNV) | O elétrico pesado depende estruturalmente de recarga em base própria; para GNV há ambos os canais (posto e garagem TG6). Exclui contratos privados; CAPEX de infraestrutura na base é opcional (`R$ 0` no padrão) |
| Veículos | Modelos nominais comercializados no Brasil (caminhões 6x2/6x4 e ônibus urbanos Scania K 4x2) | Ancoram o cálculo em referências concretas; no modo ônibus, os 3 chassis compartilham fabricante e configuração 4x2 |
| Geografia | Preços padrão em SC (com fallback nacional) e análise de corredores nacionais | Base regional rastreável com leitura espacial complementar |
| Preços | Valores nominais em reais na data de referência (com janela histórica) | Não projeta preços futuros |
| Evolução dos preços | Constantes em termos reais no horizonte | Isola o efeito das premissas sem projeções especulativas |
| Horizonte financeiro | 5 anos no caminhão (atalhos 5/7/10a, editável 1–10a) e 10 anos no ônibus por padrão (atalhos 5/10/15a, editável 1–15a) | Premissa de cenário / ciclo de concessão, não vida útil física absoluta |
| Financiamento | Compra à vista | Estrutura de capital e financiamento fora do modelo |
| Emissões | Poço à roda (WtW), Escopos 1/2/3 e poluentes locais | Respeita a fronteira metodológica de cada fonte |
| Incerteza | Parâmetros editáveis, cenários conservador/base/otimista para valor residual, gráfico tornado (um fator por vez) e pontos de empate frente ao Diesel | Explora cenários sem sugerir precisão inexistente; não é análise probabilística |
| Infraestrutura | CAPEX opcional em duas parcelas na base (`I_unit + I_base / N`, `R$ 0` no padrão; `R$ 1,2 mi / 20` em `TG6` e cenário `Garagem 120 un` no modo Ônibus), dimensionamento de potência elétrica na garagem (`MW`) com faixas de média/alta tensão (`I19` / `I20`) e cobertura em corredores | OPEX de infraestrutura, energia elétrica de compressão no GNV e engenharia local de rede ficam fora do TCO |

Classificação de confiabilidade dos dados e parâmetros (indica origem, não exatidão):

- **Primária:** Valor extraído diretamente de órgão oficial, regulador, norma vigente ou ficha técnica, sem transformação substantiva além de conversão de unidade.
- **Adaptada:** Valor derivado de fontes oficiais ou setoriais consolidadas por meio de filtros, agregações estatísticas (como mediana móvel temporal), cálculos documentados ou ajustes de escopo.
- **Ilustrativa:** Premissa plausível ou estimativa de trabalho na ausência de série pública consolidada. Identificada na interface e editável pelo usuário para análise de sensibilidade.

## 2. Veículos de referência

Cada alternativa usa um modelo nominal como referência para comparar cenários representativos, não marcas ou equivalentes em todos os aspectos.

### 2.1 Caminhão Pesado (rodoviário de longa distância)

| Alternativa | Modelo | Configuração | Fonte |
| --- | --- | --- | --- |
| Diesel B | [Scania R 460 A6x2NA (Super)](https://www.solucoesscania.com.br/wp-content/uploads/2026/10/super-r460-6x2-1.pdf) | 6x2 | V02, V06, V11 |
| GNV (GNC) | [Scania G 460 A6x2NA](https://www.solucoesscania.com.br/wp-content/uploads/2026/04/especificacoes-tecnicas-g460-6x2-gas-cng.pdf) | 6x2 | V04, V06, V07, V11, V13 |
| Biometano | Mesmo veículo de referência do GNV | 6x2 | V04, V06, V07, V11, V13 |
| Elétrico | [Sany SE 588 Standard](https://mail.sanydobrasil.com/wp-content/uploads/2026/04/7-SE588-Standard.pdf) | 6x4 | V08, V12, V13 |

O valor de aquisição padrão de diesel (`R$ 850 mil`, `V02`) e a fração residual (`V06` FIPE) servem de referência ao cenário base; para gás/biometano, o modelo adota o ponto intermediário de `+20%` (`R$ 1.020 mil`, dentro da faixa reportada de `+5%–10%` em `V07` até `+30%` em `V04`). GNV e biometano utilizam o **mesmo cavalo mecânico a gás**, compartilhando preço, manutenção, residual e impacto líquido na carga útil (`0 kg` no padrão sob a Res. CONTRAN nº 1.015/2024 `V10`, cujo acréscimo de +1 t no PBT/PBTC e 7 t no eixo dianteiro absorve integralmente a sobrecarga bruta ilustrativa de ~350 kg dos cilindros frente ao diesel `V13`; editável até `-1.200 kg`, pois a ficha Scania G 460 `V07` não informa peso em ordem de marcha). Diesel, gás e elétrico diferem em cabine, trem de força e configuração de eixos (6x2 vs. 6x4), não sendo equivalentes em todos os parâmetros.

### 2.2 Ônibus Urbano (família Scania K 4x2 encarroçado)

Para tornar a comparação entre tecnologias de propulsão mais homogênea, o modo **Ônibus Urbano** utiliza três chassis da mesma família **Scania K 4x2** ofertados no Brasil (`V14`–`V16`), padronizados em todas as alternativas como **veículo completo encarroçado (Padron 12–13 m pronto para operar)**:

| Alternativa | Modelo | Configuração | Fonte |
| --- | --- | --- | --- |
| Diesel B | [Scania K 280 B4x2 (Euro 6 / PROCONVE P8)](https://www.solucoesscania.com.br/especificacoes-tecnicas-onibus-urbanos-scania/) | 4x2 | V14, V17 |
| GNV (GNC) | [Scania K 280 B4x2 Gás (9L Ciclo Otto)](https://www.solucoesscania.com.br/especificacoes-tecnicas-onibus-urbanos-scania/) | 4x2 | V15, V17 |
| Biometano | Mesmo chassi de referência do GNV | 4x2 | V15, V17 |
| Elétrico (BEV) | [Scania K 230E B4x2 LB (416 / 520 kWh NMC)](https://www.solucoesscania.com.br/especificacoes-tecnicas-onibus-urbanos-scania/) | 4x2 | V16, V12, V17 |

- **Convenção de aquisição (`V₀`):** inclui chassi + carroceria urbana Padron (`R$ 750 mil` Diesel, `R$ 1.050 mil` Gás/Biometano e `R$ 2.500 mil` Elétrico BEV, todos com selo `Ilustrativa` e editáveis), alinhada a referências brasileiras de concessão (`V17`).
- **Operação urbana padrão:** `78.000 km/ano` (`~6.500 km/mês`), horizonte de `10 anos` (atalhos rápidos de 5/10/15a, editável de 1 a 15 anos), consumo Diesel `2,2 km/L` (ARLA `5%`), GNV `2,0 km/m³` (Biometano derivado via razão de PCI `~1,76 km/m³`), Elétrico `0,80 km/kWh` na bateria (`1,25 kWh/km`, equivalente a `~266 km` úteis em 416 kWh a 80% DoD com `η = 90%` em recarga CCS2 130 kW na garagem), manutenção urbana de `R$ 1,10/km` (Diesel), `R$ 1,15/km` (Gás) e `R$ 0,75/km` (BEV) e residuais de fim de ciclo de `25%` / `20%` / `15%`.
- **Carga útil e corredores:** a penalidade de carga útil em tonelagem de frete (`payload_penalty_kg`) não se aplica ao transporte coletivo de passageiros e fica omitida no perfil `bus` (o peso adicional dos packs NMC — `~2,4–3,0 t` no K 230E — é acomodado pelo PBT técnico de chassi de `21,2 t` em concessões urbanas municipais, distinto dos tetos rodoviários federais da Lei da Balança `V10`, podendo influenciar o layout ou lotação máxima conforme a carroceria). Da mesma forma, a seção de **Corredores** permanece focada em rotas rodoviárias de carga, enquanto ônibus urbanos operam com retorno diário e abastecimento/recarga em garagem própria.

### Limitações apresentadas junto dos resultados

- Diferenças de resultado não podem ser atribuídas isoladamente à tecnologia de propulsão.
- Preços de tabela ou FIPE e dados de consumo/autonomia de imprensa não equivalem a contratos de frota nem a ensaios padronizados.
- O veículo elétrico tem disponibilidade comercial e histórico de revenda limitados no Brasil.
- O TCO não avalia viabilidade operacional em rotas específicas; a cobertura espacial em corredores é tratada na Seção 6.2.

## 3. Dados de entrada e preços de energia

### 3.1 Fontes e tratamento

| Energia | Fonte principal | Indicador de referência | Tratamento |
| --- | --- | --- | --- |
| Diesel S10 | ANP — Série Histórica de Preços de Combustíveis (P01) | Preço de revenda em R$/L | Série semanal por estado e referência nacional |
| GNV (bomba) | ANP — Série Histórica de Preços de Combustíveis (P01) | Preço de revenda em R$/m³ | Série semanal por estado e referência nacional |
| GNV (garagem SC — cenário TG6) | ARESC / SCGÁS — Resoluções tarifárias (P09) | Tarifa final com tributos TG6 Frotista em R$/m³ | Tarifa regulada na entrada da garagem (exclui energia de compressão interna; CAPEX de compressor opcional via `I_base / N`, `I18`) |
| Biometano | Referência adaptada SC (H2A/Campos Novos + ARESC/SCGÁS + ANP, P05) | Preço de referência em R$/m³ (20 °C / 1 atm) | Estimativa dinâmica adaptada somando o prêmio tributado da molécula em SC ao GNV ANP (sem série oficial em bomba) |
| Eletricidade | ANEEL — tarifas homologadas das distribuidoras (P06) | Referência em R$/kWh | Tarifa regulada A4 Verde em base própria e tributos aplicáveis conforme as hipóteses documentadas |

Preços de revenda em bomba (`P01`, `P05`) e tarifas reguladas na entrada da garagem (`P06` A4 Verde e `P09` TG6 Frotista) cobrem elos distintos da cadeia energética. Nos preços de bomba, margem de posto e compressão já estão embutidas; nas tarifas reguladas de garagem, a soma de parcela energética, demanda/margem e tributos representa o custo regulado até o ponto de entrega da concessionária, excluindo OPEX de manutenção de carregadores ou compressores próprios (o CAPEX de infraestrutura na base pode ser incluído opcionalmente via `I_base / N`, pré-preenchido em `TG6`, mas o valor não equivale ao preço de recarga pública rodoviária). Há ainda uma diferença importante entre as duas tarifas de garagem: no elétrico, as perdas elétricas do carregador já entram no custo/km via eficiência de recarga (`η = 90%`), enquanto no cenário `Garagem SC (TG6)` a energia elétrica consumida para comprimir o gás até 200–250 bar não está incluída na tarifa (e apenas o GNV muda para tarifa de garagem — Diesel e Biometano permanecem nas suas referências padrão, salvo edição manual).

Além disso, essas referências públicas e reguladas podem divergir de condições comerciais negociadas quando aplicáveis, como compras a granel de diesel (TRR), energia elétrica no mercado livre (ACL), contratos diretos de biometano e créditos tributários de frotistas; já no gás natural canalizado em SC, frotas típicas permanecem em regra no segmento cativo regulado (`TG6`). No biometano, referências de produtor ou fornecimento não equivalem ao preço médio de revenda em bomba.

### 3.2 Regras de arredondamento e preço padrão

#### Regra canônica de arredondamento

Todos os arredondamentos monetários e de séries derivadas usam **arredondamento decimal exato para o mais próximo com empates para cima (*half-up*)** sobre a representação decimal exata (para positivos, `x,xx5` arredonda para cima, ex.: `4,925 -> 4,93` e `7,255 -> 7,26`):

- **Série semanal ANP (preço nominal na série semanal):** 3 casas decimais (`R$ 0,001`).
- **Série semanal ANEEL (preço nominal na série semanal) e Brent (`US$/bbl`):** 2 casas decimais (`0,01`).
- **Séries normalizadas por energia (em `R$/MJ`):** 4 casas decimais (preço nominal dividido pelo `PCI`).
- **Preços padrão e medianas por janela histórica (`R$/L`, `R$/m³`, `R$/kWh`):** 2 casas decimais (`R$ 0,01`).

#### Preço padrão de referência

1. **Diesel S10 e GNV em bomba (`P01`):** mediana exata das **últimas 12 semanas válidas** da série semanal (Seção 3.3), arredondada a 2 casas decimais pela regra *half-up*.
2. **Biometano (`P05`):** estimativa dinâmica adaptada em `R$/m³` (20 °C / 1 atm), sem série semanal, obtida somando à mediana ANP de 12 semanas do GNV em SC (`P01`) o prêmio da molécula local em Campos Novos-SC (`R$ 3,00/m³`, H2A/Copercampos contratada pela SCGÁS) frente à parcela `PV+PR` de gás natural da SCGÁS (`R$ 2,2084/m³`, Res. ARESC nº 410/2026, `P09`), com tributação por dentro em SC (`ICMS 12% + PIS/COFINS 9,25%` sobre base sem ICMS; fator `0,7986`). É sincronizada automaticamente por `pipeline defaults --apply` quando `source_id == "P05"` e `badge == "Adaptada"` (ou sobrescrita por `--biomethane-price`), preservando contratos customizados com outro selo.
3. **Eletricidade (`P06`):** usa o **período tarifário homologado mais recente da CELESC em ordem cronológica de início de vigência** e a regra tarifária/tributária da Seção 3.3, não uma mediana de 12 semanas.
4. **GNV na garagem (`P09`, cenário opcional *Garagem SC (TG6)*):** não integra os valores padrão gerados em `data/parameters.json` (que mantêm a série semanal `P01` de bomba); trata-se de uma referência curada na interface que aplica a tarifa final com tributos do segmento TG6 Frotista da SCGÁS vigente na Resolução ARESC nº 410/2026 (`R$ 3,1165/m³`, arredondada para `R$ 3,12/m³` pela regra *half-up*, sem energia elétrica de compressão interna) acompanhada do CAPEX ilustrativo de estação de compressão (`I18`, `R$ 1.200.000` diluído em `N = 20` veículos, editável via `infrastructure_capex_base`).

Cada preço padrão deve registrar unidade, data ou janela de referência, origem, transformação e classificação de confiabilidade.

### 3.3 Histórico de preços e derivação semanal

1. **Diesel S10 e GNV em bomba (`P01`):**
   - Filtrar registros com data válida e preço de venda positivo.
   - Atribuir a semana ISO (`AAAA-Wss`) pela data da coleta; a data âncora da semana (`d_semana`) é a menor data de coleta na semana.
   - Calcular a mediana por par `(UF, município)` para não fundir municípios homônimos.
   - Se `SC` tiver ao menos 3 municípios únicos na semana, usar a mediana das medianas municipais de `SC`; caso contrário (menos de 3 municípios), ativar a contingência nacional sobre **todas as medianas municipais `(UF, município)` do Brasil** na semana (não sobre medianas estaduais). Arredondar a 3 casas decimais pela regra *half-up*.
2. **Petróleo Brent (`P02`):** série semanal em `US$/bbl`, arredondada a 2 casas decimais.
3. **Eletricidade (`P06`):**
   - Selecionar na ANEEL os registros da `CELESC` correspondentes à tarifa de aplicação sem detalhamento específico (classes e subclasses não aplicáveis).
   - Priorizar **Grupo A4 Verde** (média tensão, parcela de energia fora ponta em `MWh` + demanda contratada em `kW` amortizada em carregador de `400 kW` com referência de `40.000 kWh/mês`):
     `base_kWh = (TUSD_energia + TE_energia) / 1000 + (TUSD_demanda × 400) / 40.000`.
   - Sem A4 completo, usar **Grupo B3 Convencional** (`MWh`) como contingência:
     `base_kWh = (TUSD_energia + TE_energia) / 1000`.
   - Para cada data de referência `d` da semana na série ANP, escolher o período tarifário mais recente cuja vigência abrange `d` (`início ≤ d ≤ fim`, ou, na ausência de data final compatível, a vigência mais recente com `início ≤ d`).
   - Aplicar tributação *por dentro* vigente na data de referência `d` (excluindo ICMS da base do PIS/COFINS, conforme Tema 69 STF): fator `f(d) = (1 − ICMS(d)) × (1 − 0,055)`, sendo `ICMS(d) = 0,25` para `d < 2022-07-01` (pré-LC nº 194/2022; `f = 0,70875`, incidência efetiva `29,1%`) e `ICMS(d) = 0,17` para `d >= 2022-07-01` (Lei Estadual SC nº 18.521/2022; `f = 0,78435`, incidência efetiva `21,6%`), com `preço_final = arred_half_up(base_kWh / f(d), 2)`.
4. **Seleção por janela de datas histórica:**
   - Cada ponto semanal cobre `[d_semana, min(d_semana + 6 dias, d_próxima_semana − 1 dia)]`.
   - Uma janela `[data_início, data_fim]` seleciona todas as semanas que intersectam o intervalo.
   - Sem interseção, escolhe-se a semana cujo ponto médio fica mais próximo do ponto médio da janela solicitada.
   - O preço da janela é a mediana exata das observações selecionadas, arredondada a 2 casas decimais pela regra *half-up*, mantida constante em termos reais no horizonte. Como a série semanal de GNV cobre apenas preços de revenda em bomba (`P01`), aplicar uma janela histórica substitui eventual tarifa de garagem `TG6` ativa no simulador.

## 4. Modelo econômico

### 4.1 Parâmetros

| Símbolo | Significado | Unidade | Campo em `data/parameters.json` |
| --- | --- | --- | --- |
| D | Quilometragem anual | km/ano | `general.annual_distance_km` |
| V₀ | Preço de aquisição do veículo | R$ | `vehicles.<alt>.vehicle_purchase_price` |
| fr | Fração do valor residual ao fim do horizonte | fração de V₀ | `vehicles.<alt>.residual_value_ratio` |
| C | Eficiência de consumo na unidade de origem | km/L, km/m³ ou km/kWh | `vehicles.<alt>.consumption` *(derivado para `biometano`)* |
| P | Preço da energia | R$/L, R$/m³ ou R$/kWh | `vehicles.<alt>.energy_price` |
| Pₐᵣₗₐ | Preço do ARLA 32 | R$/L | `general.arla_price` |
| a | Consumo de ARLA por litro de diesel | L/L | `vehicles.diesel.arla_consumption_ratio` |
| M | Manutenção e pneus | R$/km | `vehicles.<alt>.maintenance_cost_per_km` |
| h | Horizonte financeiro (inteiro positivo) | anos | `general.horizon_years` |
| r | Taxa de desconto real anual | fração | `general.discount_rate` |
| η | Eficiência de recarga da bateria (rede para bateria) | fração | `vehicles.eletrico.charging_efficiency` |
| PCI | Poder calorífico inferior | MJ/L, MJ/m³ ou MJ/kWh | `vehicles.<alt>.energy_density` *(derivado para `diesel`)* |
| b | Teor volumétrico obrigatório de biodiesel no Diesel B | fração v/v | `general.biodiesel_blend` |
| e_biodiesel | Fração energética de biodiesel no Diesel B | fração | *derivado (Seção 5.2)* |
| I | Intensidade de carbono poço à roda | gCO₂eq/MJ | `vehicles.<alt>.carbon_intensity` *(derivado para `diesel`)* |
| I_fóssil | Intensidade WtW do diesel fóssil (Diesel A) | gCO₂eq/MJ | `general.diesel_fossil_carbon_intensity` |
| I_biodiesel | Intensidade WtW do biodiesel (B100) | gCO₂eq/MJ | `general.biodiesel_carbon_intensity` |
| P_cbio | Preço de referência do CBIO (leitura educativa no painel ESG) | R$/CBIO | `general.cbio_price` |
| Δm | Impacto na carga útil frente ao Diesel B | kg | `vehicles.<alt>.payload_penalty_kg` |
| `I_base` | CAPEX fixo compartilhado opcional de infraestrutura na base/garagem (diluído por `N`) | R$ | `vehicles.<alt>.infrastructure_capex_base` *(padrão 0)* |
| `I_unit` | CAPEX opcional de infraestrutura proporcional por veículo na base/garagem (carregador/baia) | R$/veículo | `vehicles.<alt>.infrastructure_capex_per_vehicle` *(padrão 0)* |
| `T_janela` | Janela diária concentrada de recarga fora de ponta na garagem | h/dia | `general.depot_charging_window_hours` *(padrão 6)* |
| N | Tamanho da frota (número de veículos) | veículos | *parâmetro de cenário (padrão 1)* |

Os parâmetros editáveis devem ter valores padrão válidos, unidades explícitas e limites de entrada definidos. No segmento **Ônibus Urbano**, os mesmos caminhos residem sob `segments.bus.general.*` e `segments.bus.vehicles.<alt>.*`, omitindo `payload_penalty_kg`. Quando um valor for ilustrativo, essa condição será apresentada ao usuário.

### 4.2 Custo energético e operacional por quilômetro

Para combustíveis líquidos e gasosos:

```text
custo energético/km = P / C
```

Para gases na mesma plataforma motriz em 20 °C / 1 atm (BEN/EPE, `E08`), o consumo do biometano é derivado pela razão dos PCI (`C_biometano = C_gnv * PCI_biometano / PCI_gnv`) a partir do consumo a GNV (`C_gnv`), preservando `MJ/km` entre os dois gases e mantendo a diferença térmica do ciclo Otto frente ao ciclo Diesel (`C_diesel`).

Para eletricidade, com `C_bateria` em km por kWh armazenado e `η` como fração da energia retirada da rede que chega à bateria:

```text
C_rede = C_bateria × η

custo energético/km = P / C_rede
```

No simulador, o consumo elétrico de entrada (`C_bateria`) representa sempre a energia na bateria e é convertido para a tomada por `η`.

Para Diesel:

```text
custo de ARLA/km = a × P_arla / C_diesel

custo operacional/km =
    custo energético/km
    + custo de ARLA/km
    + manutenção e pneus/km
```

Sem consumo de ARLA, o custo do reagente é zero. Se ARLA ou manutenção não tiverem fonte defensável, devem ser marcados como ilustrativos.

### 4.3 Custo total de propriedade (TCO)

Com aquisição à vista no ano 0, fluxos ao fim de cada ano, desconto real anual `r` e horizonte inteiro `h`:

```text
custo anual_t = D × custo operacional/km

VP operacional =
    Σ(t=1..h) custo anual_t / (1+r)^t

VP residual = fr × V₀ / (1+r)^h

CAPEX_infra/un = I_unit + (I_base / N)

TCO = V₀ + CAPEX_infra/un + VP operacional − VP residual

km nivelados =
    Σ(t=1..h) D / (1+r)^t

custo nivelado/km = TCO / km nivelados
```

Os fluxos de caixa ocorrem ao fim de cada ano, e o investimento inicial (`V₀` mais eventual `I_unit + I_base / N`, sem valor residual sobre a infraestrutura) ocorre no ano zero. A separação entre `I_unit` (carregadores, cabeamento e baias que escalam linearmente com `N`) e `I_base` (estações de compressão, transformadores ou subestações compartilhadas diluídas por `N`) permite representar garagens realistas de 1 a 300 veículos sem compressão artificial pelo porte da frota.

**Dimensionamento de potência elétrica na garagem (`MW`) e teto de média tensão (`I19` e `I20`):** na ausência de rede pública rodoviária ou urbana de alta potência (`MCS ≥ 400 kW`) no Brasil, frotas elétricas pesadas (caminhões e ônibus) concentram sua recarga na garagem em janela fora de ponta (`T_janela`, padrão `6 h/dia`, editável de `3` a `12 h`):

```text
km_diário = D / 365
E_diária_frota (MWh) = (N × km_diário) / (1000 × C_bateria × η)
P_garagem (MW) = E_diária_frota / T_janela
```

`P_garagem` representa um **piso inferior de potência média contínua** sob recarga gerenciada uniforme e rodagem média anual (`D / 365`); frotas que operam 260–300 dias úteis/ano ou recarregam sem gestão de demanda podem registrar picos 15%–25%+ superiores. A demanda resultante é enquadrada em três faixas de referência: **Média Tensão — A4 (`≤ 2,5 MW`)**, patamar regulatório de conexão em tensão primária da REN ANEEL nº 1.000/2021 (`I19`); **Limite de Média Tensão (`2,5–4,0 MW`)**, próximo ao teto operacional observado em garagens com gestão inteligente de recarga (`I20`); e **Alta Tensão / Subestação Dedicada (`> 4,0 MW`)**, em que a tarifa padrão `A4 Verde` não cobre ramais subterrâneos e subestações dedicadas (exigindo CAPEX adicional e prazos plurianuais). Como referência ilustrativa editável de CAPEX (`I20`, acionável em 1 clique): no modo **Ônibus**, `I_unit = R$ 615 mil/ônibus` (MT) e `I_base = R$ 300 mil × N` acima de `4 MW` (`R$ 36 mi` em 120 ônibus); no modo **Caminhão**, ancorado à maior demanda específica em kW/veículo (~54% acima do ônibus padrão) e carregadores DC de alta potência (`V13`/`V12`), `I_unit = R$ 750 mil/caminhão` (MT) e `I_base = R$ 450 mil × N` acima de `4 MW` (`R$ 27 mi` em 60 caminhões). Como referência comparativa, o simulador também exibe a potência elétrica aproximada para comprimir o volume diário equivalente de biometano/gás na mesma janela (`0,15 kWh/m³`), evidenciando ordem de grandeza ~15×–19× menor em `MW`.

O custo nivelado divide o valor presente do TCO pelos quilômetros descontados no mesmo horizonte. O simulador também apresenta o custo operacional por quilômetro sem desconto, para facilitar a interpretação.

No cenário padrão em bomba (`I_unit = 0`, `I_base = 0`), o TCO isola o ativo veicular; no cenário opcional *Garagem SC (TG6)*, pré-preenche-se um CAPEX ilustrativo de estação de compressão de `R$ 1.200.000` (`I18`) diluído em `N = 20` veículos (`R$ 60.000/veículo`, editável), e no cenário *Garagem 120 un* (Ônibus) comparam-se as parcelas `I_unit + I_base / N` de uma garagem elétrica AT contra estação de compressão de gás (`R$ 6 mi / 120`). O modelo de TCO não inclui energia elétrica de compressão do GNV em garagem, substituição intermediária de baterias no elétrico (limitação de fronteira similar ao estudo NREL `V13`, §2.3.2 e §6; em horizontes longos ou alta rodagem acumulada, o desgaste pode superar garantias de fábrica conforme química da célula e regime de recarga rápida, podendo ser sensibilizado via valor residual ou manutenção), financiamento, seguros, impostos sobre propriedade, paradas operacionais monetizadas ou perda de receita por carga útil. Essas exclusões permanecem visíveis junto aos resultados.

**Cenários operacionais 2×2 e penalidade opcional de carga útil (`V13` e `V10`):** na literatura técnica de TCO pesado (NREL `V13`, §2.3.3–§2.4.2 e Fig. 11), a competitividade entre tecnologias varia conforme o **regime de carga** (volumétrica / *cube-out*, sem perda de carga útil, vs. densa limitada por peso / *weigh-out*) e o **regime de turnos** (pernoite na garagem vs. paradas em rota). Para manter o cenário padrão limpo sem arbitrar tarifas horárias de parada, o tempo improdutivo em rota permanece fora do modelo, enquanto a perda líquida de carga útil pode ser habilitada opcionalmente no painel lateral (*CAPEX, Infraestrutura & Insumos*, desligada por padrão) pelo **método "Buy" de capacidade (`V13`, §2.3.3)**:

```text
M = P_diesel / (P_diesel + Δm)          (para Δm < 0; M = 1 caso contrário)
Custo de carga útil = TCO_direto × (M − 1)
TCO_equivalente = TCO_direto × M
```

onde `P_diesel` é a carga útil nominal de referência do cavalo mecânico diesel (padrão `30.000 kg` para carreta 3 eixos sob a Lei da Balança `V10`, editável de `5.000` a `60.000 kg`). Quanto à legislação brasileira (`V10`), a **Resolução CONTRAN nº 1.015/2024** alterou a Resolução CONTRAN nº 882/2021 (art. 6º, §§ 3º e 4º) para autorizar eixo isolado dianteiro de `7 t` e acréscimo de `+1 t` no PBT/PBTC para veículos a GNV/GNL/biometano, elétricos, híbridos e a hidrogênio (respeitados os limites técnicos do fabricante, art. 8º) — compensação comparável à isenção americana de `2.000 lb` (`~907 kg`, FAST Act / CA AB 2061) citada em `V13`. Em combinações enquadradas, esse acréscimo absorve integralmente a sobrecarga bruta ilustrativa do gás (`~350 kg`) e reduz a perda líquida do elétrico de referência (`~2,4 t` brutas em `V08`) para `~1,4 t`; os padrões editáveis em `payload_penalty_kg` refletem diretamente esse impacto líquido (`0 kg` no gás → `M = 1,000×`; `-1.400 kg` no elétrico → `M = 1,049×`, `+4,9%` no TCO quando ativado).

Créditos de Descarbonização (**CBIOs** / RenovaBio) não são descontados do TCO do transportador, pois na regulamentação brasileira são emitidos aos produtores de biocombustíveis certificados (e aposentados por distribuidoras), não ao frotista; na leitura ambiental, a equivalência em CBIOs do biometano aparece apenas como indicador educativo de abatimento de emissões.

### 4.4 Valor residual

- Diesel: baseado em referências de mercado disponíveis.
- GNV, biometano e elétrico: parametrizados, sem assumir revenda igual à do Diesel nem curva consolidada para o elétrico.

A sensibilidade aplica três deslocamentos determinísticos sobre `fr`, respeitando os limites `[fr_mín, fr_máx]` definidos nos parâmetros de entrada:

```text
fr' = min(fr_máx, max(fr_mín, fr + δ)),    com δ ∈ {−0,15; 0; +0,15}
```

Corresponde aos cenários Conservador (`-15 p.p.`), Base (`0 p.p.`) e Otimista (`+15 p.p.`).

### 4.5 Parâmetros financeiros

O cenário-base utiliza os valores padrão registrados em `data/parameters.json` por segmento:

- Quilometragem anual: `120.000 km/ano` (**Caminhão Pesado**) ou `78.000 km/ano` (**Ônibus Urbano**).
- Horizonte financeiro: `5` anos (**Caminhão Pesado**) ou `10` anos (**Ônibus Urbano**), obrigatoriamente inteiro positivo `h ∈ ℤ₊`.
- Taxa de desconto real: `10%` ao ano (`0,10`), editável dentro dos limites mínimo e máximo configurados nos parâmetros de entrada.
- Preços de energia constantes em termos reais.
- Compra à vista, sem financiamento.

Esses valores são premissas ilustrativas de cenário, não médias representativas de todas as transportadoras.

### 4.6 Curva acumulada de desembolso, *payback* operacional e equilíbrio em TCO

A análise temporal distingue o retorno obtido apenas pela economia operacional (*payback* operacional) do equilíbrio econômico total após a revenda do veículo ao fim do horizonte (*payback* em TCO).

**1. Trajetória operacional e *payback* operacional (`t = 0, 1, ..., h`):**

Para `N` veículos e horizonte inteiro positivo `h`:

```text
PVIFA(r, t) =
    t,                       se |r| < 10⁻¹²
    (1 − (1 + r)^(−t)) / r,  caso contrário

Fluxo_acum(0) = N × (V₀ + I_unit) + I_base

Fluxo_acum(t) = N × (V₀ + I_unit) + I_base + N × custo anual × PVIFA(r, t),    para t = 1, ..., h
```

`Fluxo_acum(t)` mede o desembolso descontado acumulado antes da liquidação do ativo, valendo `Fluxo_acum(h) = N × (TCO + VP residual)`.

Seja `Δ(t) = Fluxo_acum,alt(t) − Fluxo_acum,diesel(t)`, para `t = 0, ..., h`; `Δ(t) ≤ 0` indica que a alternativa não acumula desembolso maior que o Diesel B. O *payback* operacional é definido por:

- se `Δ(h) > 0`: não há *payback* operacional no horizonte (vale a etapa de revenda abaixo);
- se `Δ(h) ≤ 0` e `Δ(0) ≤ 0`: o *payback* operacional é `0`, pois não há sobrepreço a recuperar;
- se `Δ(h) ≤ 0` e `Δ(0) > 0`: seja `t*` o primeiro ano inteiro em `1..h` com `Δ(t*) ≤ 0`; então

    ```text
    payback operacional (anos) = (t* − 1) + Δ(t* − 1) / (Δ(t* − 1) − Δ(t*))
    ```

**2. Etapa terminal de revenda e *payback* em TCO:**

Ao término do horizonte `h`, a dedução do valor residual define o custo líquido acumulado:

```text
Fluxo_líq(h) = Fluxo_acum(h) − N × VP residual = N × TCO
```

Como a revenda ocorre somente ao fim de `h`, a parcela `−N × VP residual` não é amortizada nem interpolada nos anos `1..h`. Quando uma alternativa não atinge *payback* operacional em `1..h`, mas satisfaz `TCO_alt < TCO_diesel`, considera-se que o equilíbrio frente ao Diesel ocorre no ano `h` mediante a revenda (*payback* em TCO).

### 4.7 Análise de sensibilidade (tornado) e pontos de empate

Não há norma que prescreva o método de sensibilidade para TCO veicular; adota-se a análise determinística **um fator por vez** (OAT, *one-at-a-time*), prática usual em estudos de TCO de frotas, apresentada como gráfico tornado. A grandeza analisada é a **diferença de TCO frente ao Diesel** de uma alternativa escolhida, pois a pergunta de decisão é se a vantagem se mantém, não o TCO isolado de cada tecnologia:

```text
G(x) = N × (TCO_alt(x) − TCO_diesel(x)),    G < 0 ⇒ alternativa mais barata
```

Cada premissa `x` é levada aos limites da faixa abaixo, com todas as demais fixas no cenário ativo (incluindo o cenário de residual selecionado em §4.4). Toda avaliação reexecuta o mesmo motor de cálculo de §4.2–§4.3.

| Premissa | Faixa | Justificativa |
| --- | --- | --- |
| Preço do diesel | `±20%` | Referencial de comparação; afeta todas as alternativas |
| Preço da energia da alternativa | `±20%` | Ordem de grandeza das variações históricas e entre canais de abastecimento |
| Preço de aquisição da alternativa | `±20%` | Sobrepreço de tecnologias novas com poucas referências de mercado |
| Distância anual | `±20%` | Define quanto da economia operacional compensa o sobrepreço inicial |
| Valor residual da alternativa | `±15 p.p.`, limitado a `[0, 1]` | Mesma amplitude de §4.4; aplicado apenas à alternativa, pois o residual do Diesel tem referência de mercado |
| Manutenção da alternativa | `±20%` | Histórico curto de manutenção para GNV, biometano e elétrico |
| Taxa de desconto | `±3 p.p.`, mínimo `0` | Pondera investimento inicial contra fluxos futuros |

O consumo não é variado separadamente: como custo energético/km `= P / C` (§4.2), uma variação no consumo equivale a uma variação no preço da energia e duplicaria a mesma barra. O horizonte `h` é escolha de cenário discreta e permanece editável na interface.

As barras são ordenadas por amplitude `|G(x_alto) − G(x_baixo)|`; uma premissa **inverte a vantagem** quando algum extremo muda o sinal de `G` em relação ao cenário ativo.

**Pontos de empate.** Para as 6 premissas lineares em `G` (preço do diesel, preço da energia da alternativa, preço de aquisição, distância anual, valor residual e manutenção da alternativa), o valor de empate `x*` com `G(x*) = 0` é obtido exatamente a partir dos mesmos extremos do tornado:

```text
x* = x₀ − G(x₀) / s,    s = (G(x_alto) − G(x_baixo)) / (x_alto − x_baixo)
```

Para a **taxa de desconto** (`r`), onde `G(r)` é não linear, o empate é buscado numericamente por bisseção no domínio `[0%, 50% a.a.]`. A alternativa é mais barata acima de `x*` quando `s < 0` e abaixo quando `s > 0`. Se `s = 0` ou `x*` cair fora do domínio físico válido (ex.: `≤ 0` para preços/distância ou fora de `[0, 1]` para residual), o resultado é omitido. Cada `x*` mantém as demais premissas fixas.

**Limitações:** a análise não atribui probabilidades, não combina variações simultâneas (não é pior caso conjunto) e ignora correlações entre premissas (por exemplo, preços de diesel e de gás). Faixas relativas iguais facilitam a comparação, mas não significam incertezas igualmente prováveis.

## 5. Emissões e energia

### 5.1 Fronteira metodológica

Priorizam-se emissões **poço à roda (`WtW`, *Well-to-Wheel*)** quando houver fatores documentados, somando a etapa *upstream* de produção, refino/geração e distribuição da energia (**`WtT`**, *Well-to-Tank* / poço ao tanque) à etapa de uso/combustão no veículo (**`TtW`**, *Tank-to-Wheel* / tanque à roda). Essa fronteira evita comparações distorcidas apenas pelo escapamento (`TtW`), explicita diferenças entre fontes e mantém fora do escopo a fabricação/descarte de veículos e baterias (ACV completa). Fatores regulatórios para gás natural e biometano não equivalem a medições de uma instalação específica.

### 5.2 Cálculos

```text
energia por km (MJ/km) = PCI / C                        (combustíveis)
energia por km (MJ/km) = 3,6 / C_rede                   (eletricidade)

emissões por km (gCO₂eq/km) = energia por km * intensidade de carbono
emissões anuais (gCO₂eq/ano) = D * emissões por km
```

No Diesel B, a ponderação entre Diesel A (`PCI_DieselA = 35,5 MJ/L, E08`) e biodiesel B100 (`PCI_B100 = 33,14 MJ/L`, `E08`) ocorre em base energética a partir da fração volumétrica `b` (`E06`):

```text
PCI_dieselB = (1 − b) × PCI_DieselA + b × PCI_B100

e_biodiesel = (b × PCI_B100) / PCI_dieselB

I_dieselB =
    (1 − e_biodiesel) × I_fóssil
    + e_biodiesel × I_biodiesel
```

Os fatores padrão seguem a matriz WtW do Programa MOVER / EPE / RenovaCalc / Resolução CNPE nº 4/2026 (`E01`, `E04`, `E09`), distinta do fator anual de geração direta do MCTI/SIRENE (`E02`). O indicador `Por km (veículo)` (`gCO₂eq/km`) é a métrica principal; `Por MJ (energético)` (`gCO₂eq/MJ`) compara intensidades do combustível, podendo inverter o ranking por conta da eficiência do trem de força.

### 5.3 Escopos GEE (GHG Protocol), poluentes locais e limitações ambientais

Para `N` veículos e `D = 12 × km_mensal` (com emissões anuais em `tCO₂eq/ano` dividindo `gCO₂eq/ano` por `10⁶` e abatimento `max(0, E_diesel − E_alt)`):

- **Elétrico (BEV):** Escopo 1 = 0; eletricidade WtW do SIN (`E09`, incluindo perdas de T&D) no Escopo 2, com referência cruzada ao MCTI/SIRENE (`E02`).
- **Biometano:** Escopo 1 = 0 para CO₂ fóssil direto; fator WtW agregado (`8,55 gCO₂eq/MJ`, `E01`) reportado no Escopo 3, com escorregamento ilustrativo de `CH₄` em `g/km` listado nos poluentes locais (sem soma ao WtW).
- **Diesel B e GNV:** com intensidades WtW agregadas sem separação WtT/TtW, o total WtW aparece no Escopo 1 para comparação percentual frente ao Diesel B.

Poluentes locais por propulsão (`NOx`, `MP` e escorregamento de `CH₄`) são referências ilustrativas comparadas aos tetos legais WHTC do PROCONVE P8 (`E07`: `NOx ≤ 0,46 g/kWh`, `MP ≤ 10 mg/kWh`, `CO ≤ 4,0 g/kWh` e `CH₄ ≤ 0,50 g/kWh`); ruído (`dB`) é referência ilustrativa regulada fora da CONAMA 490/2018 (CONAMA 272/2000 e 418/2009).

Limitações ambientais: sem simulação dinâmica por topografia/velocidade, sem sensibilidade com GWP20 para metano e sem Avaliação de Ciclo de Vida (ACV) completa de veículos e baterias.

## 6. Autonomia e corredores rodoviários

### 6.1 Autonomia de referência, abastecimento e carga útil

Autonomias nominais de referência (`350 km` no elétrico em `V08`; `650 km` no gás/biometano em `V07`) não são reestimadas por capacidade de tanque/bateria e não entram no TCO. No mapa de corredores, as predefinições aplicam reserva operacional de ~7–8% abaixo do catálogo: `600 km` úteis no GNV / Biometano (GNC, abaixo dos `650 km` nominais `V07`) e `325 km` úteis no elétrico BEV (abaixo dos `350 km` nominais `V08`), editáveis via controle deslizante em passos de `25 km`. Volume geométrico de cilindros de GNC não equivale a `m³` nas condições de referência. O impacto na carga útil (`Δm`, em `kg` frente ao Diesel B) é informativo e editável, adotando como padrão a perda líquida sob a Res. CONTRAN nº 1.015/2024 (`V10`, `+1 t` no PBT/PBTC: `0 kg` no gás e `-1.400 kg` no elétrico), sem monetizar perda de frete no TCO.

### 6.2 Cobertura em corredores rodoviários

Sobre uma polilinha de vértices `(lon, lat)`:

1. **Elegibilidade:** por padrão, apenas estações compatíveis com alta vazão para veículos pesados (com opção exploratória de incluir demais pontos).
2. **Distância geodésica:** fórmula de Haversine com raio `R = 6.371 km`.
3. **Buffer de 15 km:** projeta-se a estação em cada segmento `AB` em coordenadas equiretangulares locais centradas na latitude média (`cos(φ_média)`), com parâmetro restrito a `[0, 1]`, e mede-se a distância geodésica de Haversine ao ponto projetado. Consideram-se apenas estações a distância menor ou igual a `15 km`.
4. **Amostragem (~10 km):** cada segmento de comprimento `L_seg` divide-se em `max(1, ⌈L_seg / 10⌉)` partes iguais, gerando `N_pontos` pontos amostrais ao longo da rota e extensão total `L_total = Σ L_seg`.
5. **Cobertura e vãos:** como dois anéis contíguos se tocam a uma distância geodésica de `2 × R_op`, o raio operacional `R_op` é limitado a `autonomia / 4` (modo padrão *Margem segura*, espaçamento máximo `autonomia / 2` em linha reta para acomodar reserva e sinuosidade rodoviária) ou `autonomia / 2` (modo *Salto limite*, espaçamento máximo `1× autonomia` sem folga ou ida e volta de um único ponto). Um ponto é coberto se há estação elegível no buffer a distância menor ou igual a `R_op`:
   - `cobertura (%) = (N_cobertos / N_pontos) × 100`
   - `Δs_médio = L_total / (N_pontos − 1)`
   - `maior_vão (km) = arred_half_up(k_máx × Δs_médio, 0)`, onde `k_máx` é o maior número consecutivo de pontos não cobertos (indicador informativo do maior trecho descoberto; `arred_half_up(L_total, 0)` na ausência de estações elegíveis no buffer).
   - Há **deserto operacional** quando `cobertura < 60 %` (sem limiar absoluto em `km`).
   - Classificação da cobertura: **contínua** quando `100 %` dos pontos amostrados estão cobertos (`N_cobertos = N_pontos`); **deserto** se `cobertura < 60 %`; **descontinuidade no traçado** se `60 % ≤ cobertura < 100 %` e houver ao menos um intervalo descoberto intermediário (entre trechos cobertos); **lacuna nas extremidades** se `60 % ≤ cobertura < 100 %` e os pontos descobertos ocorrerem apenas no início e/ou no fim do traçado.

Como as rotas usam polilinhas esquemáticas, coberturas e vãos são aproximações comparativas, não medições rodoviárias oficiais.

## 7. Apresentação dos resultados e comparação de cenários

Toda exibição de resultados deve incluir:

- Preços de referência, fontes, datas e classificação de confiabilidade (destacando premissas ilustrativas).
- Consumo energético, custo energético/km e custo operacional/km (quando as parcelas estiverem definidas).
- TCO, valor residual separado e custo nivelado/km.
- Curva acumulada de desembolso e *payback* frente ao Diesel B.
- Sensibilidade um fator por vez da diferença de TCO frente ao Diesel B e pontos de empate (§4.7).
- Emissões por km e por ano, além de diferenças absolutas e relativas ao Diesel.
- Resumo textual ou tabela acessível acompanhando os gráficos.

Simulações refletem os valores escolhidos, não previsões. Sensibilidade multivariável ou probabilística, pontos de equilíbrio par a par entre alternativas não-Diesel, projeções futuras e otimização de rotas ficam para versões futuras.

## 8. Validação e qualidade dos dados

### 8.1 Validação dos cálculos e vetores de referência

O motor deve ser testado contra cálculos manuais, [`data/golden_vectors.json`](../data/golden_vectors.json) e invariantes matemáticos cobrindo custo energético/operacional por km, TCO, valor presente, custo nivelado, curva acumulada, *payback* e emissões (incluindo mistura do Diesel B).

A tolerância padrão é `10^-4` relativo (`R$ 0,01` nos valores monetários finais arredondados), cobrindo casos de borda (`r = 0`, `h = 1`, `η < 1`, ARLA exclusivo no diesel), identidade `Fluxo_acum(h) = N * (TCO + VP residual)`, monotonicidade não decrescente em relação aos preços de energia e rejeição de entradas inválidas ou horizonte não inteiro.

**Exemplos de referência ([`data/golden_vectors.json`](../data/golden_vectors.json)):**

- **Caso `baseline_5y` (Caminhão Pesado — `D = 120.000 km/ano`, `h = 5`, `r = 0,10`):**
  - **Diesel B15:** `TCO = R$ 2.325.624,67` (`R$ 5,1124/km`), `1.100,53 gCO₂eq/km` (`132,06 tCO₂eq/ano`), `Fluxo_acum(5) = R$ 2.589.516,23`.
  - **Elétrico BEV:** `TCO = R$ 2.204.884,79` (`R$ 4,8470/km`), `104,25 gCO₂eq/km` (`12,51 tCO₂eq/ano`), `Fluxo_acum(5) = R$ 2.596.065,22` (sem *payback* operacional em 5 anos; no caso `horizon_6y_payback_crossover`, cruza em `5,05` anos).
- **Caso `bus_baseline_10y` (Ônibus Urbano — `D = 78.000 km/ano`, `h = 10`, `r = 0,10`):**
  - **Diesel B15:** `TCO = R$ 2.824.650,31` (`R$ 5,8936/km`), `1.250,60 gCO₂eq/km` (`97,55 tCO₂eq/ano`).
  - **GNV (bomba):** `TCO = R$ 2.701.619,50` (`R$ 5,6369/km`), `1.414,81 gCO₂eq/km` (`110,36 tCO₂eq/ano`), *payback* operacional de `6,18` anos frente ao Diesel.
  - **Biometano:** consumo derivado `1,76 km/m³`, `TCO = R$ 3.132.394,16` (`R$ 6,5357/km`), `157,41 gCO₂eq/km` (`12,28 tCO₂eq/ano`).
  - **Elétrico BEV:** `TCO = R$ 3.313.973,73` (`R$ 6,9145/km`), `104,25 gCO₂eq/km` (`8,13 tCO₂eq/ano`, sem *payback* operacional em 10 anos).
- **Caso `bus_depot_120_10y` (Garagem Urbana de 120 Ônibus — `N = 120`, `T_janela = 6 h`, CAPEX em duas parcelas):**
  - **GNV (TG6 `R$ 3,12/m³` + `I_base = R$ 6 mi`):** `CAPEX_infra/un = R$ 50.000`, `TCO = R$ 2.317.874,50` (`R$ 4,8362/km`), *payback* operacional de `3,07` anos frente ao Diesel.
  - **Biometano (`R$ 3,50/m³` + `I_base = R$ 6 mi`):** `CAPEX_infra/un = R$ 50.000`, `TCO = R$ 2.523.356,79` (`R$ 5,2649/km`), *payback* operacional de `4,28` anos frente ao Diesel.
  - **Elétrico BEV (`I_unit = R$ 615 mil` + `I_base = R$ 36 mi`):** `CAPEX_infra/un = R$ 915.000`, `TCO = R$ 4.228.973,73` (`R$ 8,8237/km`), `Fluxo_acum(0) = R$ 409.800.000`, `P_garagem = 5,94 MW` (`Alta tensão`, vs. `0,36 MW` de compressão de gás).

### 8.2 Validação dos dados de entrada e agregação

- **Erros bloqueantes:** violação de esquema nos conjuntos de dados; ausência de linhas válidas ou mais de `5%` de linhas descartadas; preços `≤ 0` ou tamanho amostral inferior a `1`; menos de `12` semanas na série ANP ou contingência nacional acima de `25%` em 12 semanas ou `40%` na série completa; identificador de fonte inexistente ou data final inválida.
- **Aviso não bloqueante:** defasagem da última observação maior que `45` dias frente à data de execução (não bloqueia reconstruções históricas).
- **Reprodutibilidade:** saídas determinísticas para as mesmas entradas, preservando a marca temporal de geração quando o conteúdo não se altera e sem modificar premissas silenciosamente.

## 9. Fronteira do modelo e evolução futura

| Tema | Modelo atual | Versões futuras |
| --- | --- | --- |
| Preço de energia | Referências públicas de bomba (`ANP`) e tarifas reguladas de garagem (`ANEEL A4 Verde`, cenários `SCGÁS TG6` e `Garagem 120 un` com CAPEX opcional `I_unit + I_base / N`) | Compras a granel de diesel (TRR), ACL elétrico e contratos diretos de biometano |
| Eletricidade | Tarifa homologada média tensão em base própria (`A4 Verde` + demanda amortizada + tributos efetivos), CAPEX em duas parcelas (`I_unit + I_base / N`) e dimensionador de potência (`MW` / faixas MT–AT, `I19` / `I20`) | Tarifa contratada em alta tensão (`A2`/`A3`), mercado livre (ACL), recarga pública em rodovia e OPEX de subestação |
| GNV e biometano | Bomba `ANP` (`P01`) e referência adaptada de biometano em bomba (`P05`) no padrão, ou tarifa regulada de garagem `TG6` (`P09`) + CAPEX editável de compressor (`I18`) no cenário dedicado (sem energia de compressão) | Contratos negociados/garagem de biometano, energia elétrica de compressão interna e série histórica `TG6` |
| Diesel | Mediana semanal de revenda em bomba (`ANP`) | Compras a granel (TRR/garagem) e contratos corporativos |
| Finanças | Compra à vista, TCO descontado, *payback* operacional com etapa final de revenda (`TCO`) e cenários de residual | Financiamento, seguros, impostos veiculares e incentivos |
| Valor residual | Cenários Conservador / Base / Otimista (`±15 p.p.`) | Curvas próprias de revenda por tecnologia |
| Sensibilidade | Edição de parâmetros, janelas históricas, tornado OAT da diferença de TCO vs. Diesel e pontos de empate univariados | Sensibilidade global/probabilística (Monte Carlo) e equilíbrios multivariáveis |
| Infraestrutura | Cobertura em corredores (`15 km`, alta vazão para pesados e vãos), CAPEX opcional em duas parcelas na base (`I_unit + I_base / N`) e dimensionador de potência (`MW`) no TCO | OPEX de estações, engenharia local de reforço de rede e monetização de paradas |
| Operação | Custos/km, km/ano e impacto informativo de carga útil líquida (`kg`) | Monetização de paradas, jornada e perda de frete |
| Emissões | CO₂e WtW, Escopos 1/2/3 e referências ilustrativas frente ao PROCONVE P8 (`NOx`/`MP`/`CH₄` e ruído `dB`) | Poluentes dinâmicos por rota, GWP20 e ACV completa |
| Geografia | Preços padrão em SC (fallback BR) e corredores | Preços padrão por UF/corredor |

Preços públicos de bomba e tarifas reguladas na entrada da garagem (`A4 Verde` e `TG6`) não refletem compras a granel de diesel (TRR), contratos no mercado livre (eletricidade ACL ou biometano direto) nem créditos tributários de frotistas. O TCO padrão isola o ativo veicular (`I_unit = 0`, `I_base = 0`), permite incluir CAPEX opcional de infraestrutura na base (`I_unit + I_base / N`, pré-preenchido em `TG6` e `Garagem 120 un`) e exclui OPEX de estação, energia elétrica de compressão no GNV e reforço de rede quando não precificado em `I_base`.

## 10. Transparência dos resultados

Toda apresentação de resultados deve deixar explícito que:

1. Os resultados são estimativas educacionais, não previsões nem recomendações de investimento.
2. Os preços representam referências públicas de bomba ou tarifas reguladas na entrada da garagem, podendo divergir de compras a granel (diesel TRR), mercado livre (eletricidade ACL ou biometano), créditos tributários e condições específicas de uma transportadora.
3. Os valores ilustrativos são hipóteses editáveis, não dados observados.
4. Veículos diferentes não constituem um experimento que isola o efeito da tecnologia.
5. O TCO exclui custos não modelados, especialmente infraestrutura própria quando `I_unit = 0` e `I_base = 0`, OPEX/energia de compressão, reforço de rede não precificado em `I_base`, financiamento, seguros e IPVA.
6. As emissões dependem da fronteira metodológica e dos fatores selecionados.
7. A incerteza dos dados pode ser maior do que a precisão exibida nos resultados.

Cada valor relevante deve expor unidade, fonte, data de referência e classificação, distinguindo dados observados de premissas ilustrativas.
