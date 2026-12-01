# Metodologia

Documento metodológico do **Rota Energética**. Define o que o simulador calcula, suas fontes de dados, premissas e limitações.

Os IDs (P01, E01, V01...) remetem ao catálogo de [`data/sources.json`](../data/sources.json) e ao guia de [`fontes.md`](fontes.md). Os parâmetros numéricos ficam em `parameters.json`, e os dados derivados são gerados pelo pipeline Python.

> Os resultados são estimativas educacionais para comparação de cenários. Não substituem estudo técnico, econômico ou ambiental para decisões de investimento.

## 1. Escopo e premissas do modelo

O simulador compara quatro alternativas energéticas para veículos pesados rodoviários: Diesel B, GNV (GNC), biometano e eletricidade por bateria.

| Dimensão | Decisão no modelo | Justificativa e limitação |
| --- | --- | --- |
| Alternativas | Diesel B, GNV, biometano e elétrico a bateria | Tecnologias de interesse para descarbonização do transporte pesado |
| Canal de abastecimento | Preços públicos de referência | Evita modelar contratos e infraestrutura próprios de cada frota |
| Veículos | Modelos nominais comercializados no Brasil | Ancoram os cálculos em referências concretas, sem isolar perfeitamente o efeito da tecnologia |
| Geografia | Santa Catarina como referência para preços padrão (com fallback nacional quando necessário); análise complementar de corredores rodoviários nacionais e comparativo internacional | Mantém uma base regional rastreável para preços e amplia a leitura espacial para rotas e contexto global |
| Preços | Valores nominais em reais na data de referência dos dados (com seleção de janela histórica) | O simulador não prevê preços futuros |
| Evolução dos preços | Preços constantes em termos reais durante o horizonte financeiro | Permite comparar alternativas sem introduzir projeções especulativas |
| Horizonte financeiro | Cinco anos por padrão, editável | Premissa de cenário, não previsão da vida útil dos veículos |
| Financiamento | Compra à vista | Financiamento e estrutura de capital ficam fora do modelo |
| Emissões | Poço à roda (WtW), Escopos 1/2/3 e fatores de referência para poluentes locais | Considera emissões a montante e durante o uso conforme a fronteira de cada fonte |
| Incerteza | Parâmetros editáveis e cenários conservador/base/otimista para valor residual | Permite explorar cenários sem sugerir precisão inexistente |
| Infraestrutura | Custos de implantação excluídos do TCO; cobertura espacial analisada em módulo complementar de corredores | Custos de postos próprios, carregadores e reforço de rede ficam fora do TCO econômico |

Os dados e resultados são classificados conforme sua natureza:

- **Primária:** Valor extraído diretamente de órgão oficial, regulador, norma vigente ou ficha técnica, sem transformação substantiva além de conversão de unidade.
- **Adaptada:** Valor derivado de fontes oficiais ou setoriais consolidadas por meio de filtros, agregações estatísticas (como mediana móvel temporal), cálculos documentados ou ajustes de escopo.
- **Ilustrativa:** Premissa plausível ou estimativa de trabalho na ausência de série pública consolidada. Identificada na interface e editável pelo usuário para análise de sensibilidade.

A classificação descreve a origem do valor, não garante sua precisão.

## 2. Veículos de referência

Cada alternativa utiliza um modelo nominal como referência. O simulador compara cenários representativos, não marcas ou veículos equivalentes em todos os aspectos.

| Alternativa | Modelo | Configuração | Fonte |
| --- | --- | --- | --- |
| Diesel B | [Scania R 460 A6x2NA (Super)](https://www.solucoesscania.com.br/wp-content/uploads/2026/10/super-r460-6x2-1.pdf) | 6x2 | V06, V07 |
| GNV (GNC) | [Scania G 460 A6x2NA](https://www.solucoesscania.com.br/wp-content/uploads/2026/04/especificacoes-tecnicas-g460-6x2-gas-cng.pdf) | 6x2 | V06, V07 |
| Biometano | Mesmo veículo de referência do GNV | 6x2 | V06, V07 |
| Elétrico | [Sany SE 588 Standard](https://mail.sanydobrasil.com/wp-content/uploads/2026/04/7-SE588-Standard.pdf) | 6x4 | V08 |

O veículo a gás também serve como referência técnica para o cenário a biometano. Diesel e gás utilizam linhas de cabine diferentes. O elétrico possui configuração de eixos diferente, e suas características de preço, peso, consumo e autonomia não são diretamente equivalentes às dos modelos a combustão.

### Limitações apresentadas junto dos resultados

- As diferenças observadas não podem ser atribuídas exclusivamente à tecnologia de propulsão.
- Preços de tabela ou FIPE não representam necessariamente os valores negociados por grandes frotas.
- Valores de consumo e autonomia derivados de imprensa são estimativas, não ensaios padronizados.
- O veículo elétrico possui disponibilidade comercial e histórico de revenda limitados no mercado brasileiro.
- O cenário a biometano utiliza o veículo a GNV como referência técnica.
- O simulador não estima a viabilidade operacional de cada tecnologia em corredores rodoviários.

## 3. Dados de entrada e preços de energia

### 3.1 Fontes e tratamento

| Energia | Fonte principal | Indicador de referência | Tratamento |
| --- | --- | --- | --- |
| Diesel S10 | ANP — Série Histórica de Preços de Combustíveis (P01) | Preço de revenda em R$/L | Série semanal por estado e referência nacional |
| GNV | ANP — Série Histórica de Preços de Combustíveis (P01) | Preço de revenda em R$/m³ | Série semanal por estado e referência nacional |
| Biometano | Fonte pública documentada, quando disponível (P05) | Preço de referência em R$/Nm³ | Valor ilustrativo editável quando não houver série representativa |
| Eletricidade | ANEEL — tarifas homologadas das distribuidoras (P06) | Referência em R$/kWh | Tarifa e tributos aplicáveis conforme as hipóteses documentadas |

A comparação utiliza preços públicos de referência, não preços efetivamente negociados por transportadoras. O preço de revenda de combustíveis e a tarifa de fornecimento de eletricidade representam etapas distintas da cadeia de aquisição. Portanto, seus valores não são perfeitamente equivalentes.

Para a eletricidade, a soma de TE, TUSD e tributos só será apresentada como preço final estimado quando a incidência tributária e os demais componentes relevantes tiverem sido calculados de forma consistente. A tarifa homologada, isoladamente, não representa necessariamente o valor final da conta.

Se não houver informação suficiente para calcular uma tarifa final comparável, o parâmetro será identificado como estimativa tarifária, com suas hipóteses e limitações explícitas. Não será apresentado como preço médio observado de recarga pública.

Para o biometano, o preço de produtor, o preço de fornecimento e o preço de abastecimento veicular são indicadores distintos. Uma referência de fornecimento não será apresentada como média de revenda.

### 3.2 Preço padrão

Para Diesel e GNV, o preço padrão é a mediana das últimas 12 semanas disponíveis da série do estado de referência.

1. Filtrar os registros válidos para Santa Catarina.
2. Agregar as observações por semana e localidade, conforme o esquema publicado pela ANP.
3. Calcular a mediana das localidades por semana.
4. Calcular a mediana das últimas 12 semanas válidas.
5. Se a cobertura estadual for insuficiente, utilizar a série nacional e registrar o fallback nos dados processados.

O número mínimo de localidades e a regra de cobertura devem ser definidos em `parameters.json` ou na configuração do pipeline antes da publicação.

Para biometano e eletricidade, o valor padrão é derivado da fonte ou hipótese documentada. Não se calcula uma mediana histórica quando não existe uma série adequada.

Todo preço padrão deve registrar, no mínimo, a unidade, a data de referência, a origem, a transformação aplicada e a classificação de confiabilidade.

### 3.3 Histórico de preços

O histórico semanal consolidado em `data/processed/prices_history.json` reúne séries nominais e normalizadas por energia (`R$/MJ`, quando aplicável):

- **Diesel S10 e GNV (`P01`):** mediana semanal por município `(uf, municipio)` e mediana estadual para Santa Catarina, com fallback automático para a série nacional (`BR`) quando há menos de 3 municípios amostrados na semana.
- **Petróleo Brent (`P02`):** série semanal de referência internacional em `US$/bbl`.
- **Eletricidade (`eletrico`, `P06`):** série semanal alinhada às semanas ISO da ANP a partir das resoluções tarifárias homologadas da CELESC (Grupo A4 Verde: energia fora de ponta + demanda contratada amortizada em 400 kW / 40 MWh-mês), aplicando por dentro a incidência tributária histórica vigente em cada data (`ICMS 25%` antes de `2022-07-01` / LC nº 194/2022 e `17%` a partir dessa data, somados a `5,5%` de PIS/COFINS efetivo).

Na interface (`PriceHistoryChart`), o usuário pode selecionar uma janela de datas histórica e aplicá-la diretamente aos preços de energia do simulador; o recálculo usa a mediana estatística exata arredondada a duas casas decimais, idêntica à regra de `pipeline/defaults.py`. Os preços são referências históricas, não previsões, e permanecem constantes em termos reais no horizonte da simulação.

## 4. Modelo econômico

### 4.1 Parâmetros

| Símbolo | Significado | Unidade |
| --- | --- | --- |
| D | Quilometragem anual | km/ano |
| V₀ | Preço de aquisição do veículo | R$ |
| fr | Fração do valor residual ao fim do horizonte | fração de V₀ |
| C | Eficiência de consumo na unidade de origem | km/L, km/m³ ou km/kWh |
| P | Preço da energia | R$/L, R$/m³ ou R$/kWh |
| Pₐᵣₗₐ | Preço do ARLA 32 | R$/L |
| a | Consumo de ARLA por litro de diesel | L/L |
| M | Manutenção e pneus | R$/km |
| h | Horizonte financeiro | anos |
| r | Taxa de desconto real anual | fração |
| η | Eficiência de recarga da bateria | fração |
| PCI | Poder calorífico inferior | MJ/L ou MJ/m³ |
| I | Intensidade de carbono poço à roda | gCO₂eq/MJ |
| P_cbio | Preço de referência do CBIO (leitura educativa no painel ESG) | R$/CBIO |
| Δm | Impacto na carga útil frente ao Diesel B | kg |

Os parâmetros editáveis devem ter valores padrão válidos, unidades explícitas e limites de entrada definidos. Quando um valor for ilustrativo, essa condição será apresentada ao usuário.

### 4.2 Custo energético e operacional por quilômetro

Para combustíveis líquidos e gasosos:

```text
custo energético/km = P / C
```

Para eletricidade, o consumo utilizado deve ser expresso em kWh retirados da rede:

```text
C_rede = C_bateria × η
```

Para combustíveis gasosos na mesma plataforma motriz nas condições de referência de 20 °C / 1 atm (BEN/EPE, `E08`), o consumo volumétrico do biometano (`vehicles.biometano.consumption`) é escalonado pela razão dos poderes caloríficos inferiores (`PCI_biometano / PCI_gnv`) a partir do consumo do motor ciclo Otto a GNV (`vehicles.gnv.consumption`), preservando a mesma demanda energética por quilômetro (`MJ/km`) entre os dois combustíveis gasosos e mantendo a diferença de eficiência térmica do ciclo Otto em relação ao motor ciclo Diesel (`vehicles.diesel.consumption`). Os valores numéricos padrão ficam registrados em [`data/parameters.json`](../data/parameters.json).

Para depósitos de frotas pesadas com carregadores rápidos (~400 kW), o preço padrão de eletricidade adota a tarifa homologada ANEEL **Grupo A4 Verde** (média tensão, energia fora de ponta + demanda contratada amortizada em uma referência de 40 MWh/mês para 400 kW), com incidência tributária estatutária por dentro de **22,5%** (`ICMS 17,0%` pela Lei Estadual SC nº 10.297/1996 + `PIS/COFINS efetivo médio de 5,5%` após créditos no regime não cumulativo, em vez do teto nominal de 9,25%). A tarifa B3 comercial permanece apenas como fallback monômio quando não há registros A4.

```text
C_rede = C_bateria × η

custo energético/km = P / C_rede
```

Essa convenção pressupõe que `C_bateria` seja a distância percorrida por kWh armazenado na bateria e que `η` represente a razão entre a energia armazenada e a energia retirada da rede.

Se a fonte do consumo elétrico já informar o consumo medido na tomada, a eficiência de recarga não será aplicada novamente.

Para Diesel:

```text
custo de ARLA/km = a × P_arla / C_diesel

custo operacional/km =
    custo energético/km
    + custo de ARLA/km
    + manutenção e pneus/km
```

Para as demais alternativas, o custo de ARLA é zero no modelo quando não houver consumo desse reagente. Outros custos não modelados não devem ser implicitamente tratados como inexistentes na operação real.

Se não houver fonte defensável para o consumo de ARLA ou para a manutenção, os valores devem ser identificados como ilustrativos. Não se deve apresentar um custo operacional completo como se todas as parcelas fossem observadas.

### 4.3 Custo total de propriedade (TCO)

O modelo considera aquisição à vista, custos operacionais anuais, desconto real e valor residual ao fim do horizonte.

```text
custo anual_t = D × custo operacional/km

VP operacional =
    Σ(t=1..h) custo anual_t / (1+r)^t

VP residual = fr × V₀ / (1+r)^h

TCO = V₀ + VP operacional − VP residual

km nivelados =
    Σ(t=1..h) D / (1+r)^t

custo nivelado/km = TCO / km nivelados
```

Os fluxos de caixa ocorrem ao fim de cada ano, e o investimento inicial ocorre no ano zero.

O custo nivelado divide o valor presente do TCO pelos quilômetros descontados no mesmo horizonte. O simulador também apresenta o custo operacional por quilômetro sem desconto, para facilitar a interpretação.

O modelo de TCO não inclui financiamento, seguros, impostos sobre propriedade, custos de infraestrutura energética, paradas operacionais monetizadas ou perda de receita por carga útil. Essas exclusões permanecem visíveis junto aos resultados.

Créditos de Descarbonização (**CBIOs** / RenovaBio) não são descontados do TCO do transportador, pois na regulamentação brasileira são emitidos aos produtores de biocombustíveis certificados (e aposentados por distribuidoras), não ao frotista; no painel ESG (`#esg`), a equivalência em CBIOs do biometano aparece apenas como indicador educativo de abatimento ambiental.

### 4.4 Valor residual

O valor residual é um parâmetro necessário para evitar que a comparação financeira dependa apenas dos custos iniciais e operacionais.

- Diesel: estimativa baseada em referências de mercado disponíveis.
- GNV e biometano: estimativa parametrizada, sem presumir que a revenda tenha o mesmo comportamento do Diesel.
- Elétrico: estimativa parametrizada, reconhecendo a ausência de histórico suficiente para uma curva robusta de revenda.

Por padrão, o simulador disponibiliza o seletor de cenários **Conservador (-15 p.p.)**, **Base (0 p.p.)** e **Otimista (+15 p.p.)** sobre a fração residual `fr` de cada veículo (limitada aos bounds `[min, max]` de cada parâmetro), além de faixas de sensibilidade nos cartões de resultado, evitando sugerir uma curva determinística de depreciação.

### 4.5 Parâmetros financeiros

O cenário-base utiliza:

- Quilometragem anual: 120.000 km.
- Horizonte: cinco anos.
- Taxa de desconto real: 10% ao ano, com faixa editável de 6% a 14%.
- Preços de energia constantes em termos reais.
- Compra à vista, sem financiamento.

Esses valores são premissas ilustrativas de cenário, não médias representativas de todas as transportadoras.

## 5. Emissões e energia

### 5.1 Fronteira metodológica

O simulador utiliza emissões poço à roda sempre que houver fatores de emissão adequados e documentados para a alternativa. As fontes podem empregar metodologias e fronteiras diferentes; essas diferenças devem ser explicitadas.

Os valores regulatórios de intensidade de carbono para gás natural e biometano não serão descritos como medições de uma instalação específica. Sua aplicação deve respeitar a finalidade e a metodologia da fonte original.

### 5.2 Cálculos

Para combustíveis:

```text
energia por km (MJ/km) = PCI / C
```

Para eletricidade:

```text
energia por km (MJ/km) = 3,6 / C_rede
```

Para todas as alternativas:

```text
emissões por km (gCO₂eq/km) =
    energia por km × intensidade de carbono

emissões anuais (gCO₂eq/ano) =
    D × emissões por km
```

A intensidade do Diesel B pondera diesel fóssil (Diesel A) e biodiesel (B100) em **base energética**, convertendo a fração volumétrica obrigatória `b` (`v/v`, `general.biodiesel_blend`, `E06`) por meio dos poderes caloríficos inferiores de referência do BEN/EPE (`PCI_DieselA` e `PCI_B100`, `E08`, definidos em `web/src/lib/calc/emissions.ts`):

```text
PCI_dieselB = (1 − b) × PCI_DieselA + b × PCI_B100

e_biodiesel = (b × PCI_B100) / PCI_dieselB

I_dieselB =
    (1 − e_biodiesel) × I_fóssil
    + e_biodiesel × I_biodiesel
```

O teor de biodiesel e os fatores de emissão precisam corresponder à mesma base temporal e metodológica. Para harmonizar todas as alternativas na mesma fronteira poço à roda (WtW, `gCO₂eq/MJ`), os valores padrão em [`data/parameters.json`](../data/parameters.json) adotam a matriz oficial do Programa MOVER / EPE / RenovaCalc / Resolução CNPE nº 4/2026 (`E01`, `E04`, `E09`): Diesel A (`general.diesel_fossil_carbon_intensity`), Biodiesel B100 (`general.biodiesel_carbon_intensity`), GNV (`vehicles.gnv.carbon_intensity`), Biometano (`vehicles.biometano.carbon_intensity`) e Eletricidade do SIN (`vehicles.eletrico.carbon_intensity`, incluindo geração, perdas de transmissão/distribuição e efeito corona; distinto do fator anual de geração direta do MCTI/SIRENE em `E02`, usado como referência para inventários corporativos de Escopo 2).

No painel ESG (`#esg`), o usuário pode alternar a visualização entre **`Por km (veículo)` (`gCO₂eq/km`, padrão)** — que multiplica demanda energética (`MJ/km`) pela intensidade de carbono (`gCO₂eq/MJ`), podendo fazer o GNV fóssil superar o Diesel B por quilômetro quando a diferença de intensidade do combustível após o mandato de biodiesel não compensa a menor eficiência térmica do motor ciclo Otto frente ao ciclo Diesel — e **`Por MJ (energético)` (`gCO₂eq/MJ`)**, comparando diretamente os fatores regulatórios dos combustíveis com aviso explícito sobre a diferença de eficiência dos trens de força (especialmente o menor consumo energético por quilômetro do trem de força elétrico).

As emissões são estimativas dependentes dos fatores selecionados. Não se deve inferir que um resultado numérico preciso representa a incerteza real da cadeia de energia.

### 5.3 Escopos GEE (GHG Protocol), poluentes locais e limitações ambientais

No módulo ESG (`#esg`, implementado em `web/src/lib/calc/esg.ts`), as emissões anuais da frota (`emissões_por_km × D × número_de_veículos`) reutilizam o motor principal (`simulate()`) com o volume evitado dado por `max(0, emissões_diesel − emissões_alternativa)` e são atribuídas aos escopos do GHG Protocol segundo os dados disponíveis em `parameters.json`:

- **Elétrico (BEV):** emissão direta nula no escapamento (**Escopo 1 = 0**); emissões WtW da eletricidade da rede no SIN (`E09`, incluindo perdas de T&D) atribuídas ao **Escopo 2**, com referência cruzada na interface ao fator anual de geração direta do MCTI/SIRENE (`E02`).
- **Biometano:** emissões biogênicas de combustão excluídas do Escopo 1 fóssil (**Escopo 1 = 0**); a pegada líquida WtW (processamento, compressão e transporte) é atribuída ao **Escopo 3**.
- **Diesel B e GNV:** como `parameters.json` adota intensidades consolidadas WtW sem separação entre WtT e TtW para os combustíveis fósseis, o total WtW é reportado sob **Escopo 1** para comparação direta de variação percentual frente ao Diesel B.

Adicionalmente, o painel `#esg` apresenta valores indicativos de **poluentes locais e ruído** (`NOx`, `MP2,5`, escorregamento de `CH₄` e nível de ruído em dB) catalogados em `data/processed/local_pollutants.json` em comparação com os limites legais do ciclo **WHTC / PROCONVE P8** (`E07`, constantes em `legal_limits_whtc`).

Limitações ambientais:

- O simulador não calcula emissões de poluentes locais em tempo real por perfil topográfico ou velocidade de rota; os valores de NOx e MP2,5 são referências catalogadas de homologação/literatura em ciclo WHTC.
- Não há análise de sensibilidade com GWP20 para o metano.
- As emissões de fabricação dos veículos e baterias ficam fora do cálculo do simulador (e não substituem uma Análise de Ciclo de Vida específica de veículo, combustível ou instalação).

## 6. Consumo, autonomia e abastecimento

O consumo energético por quilômetro é utilizado nos cálculos econômicos e ambientais. A autonomia é apresentada como informação auxiliar, não como prova de viabilidade em uma rota.

Quando a ficha técnica não informar consumo ou autonomia, os valores derivados de imprensa serão identificados como ilustrativos e acompanhados de suas fontes.

```text
autonomia estimada (km) =
    capacidade útil × eficiência de consumo × fator de redução
```

O fator de redução pode representar uma margem conservadora de operação, desde que sua definição e seu valor sejam documentados.

O tempo de abastecimento ou recarga pode ser apresentado como informação contextual se houver dados suficientes. Não entra no cálculo de TCO.

A capacidade dos tanques de GNC expressa em volume geométrico dos cilindros não deve ser confundida com o volume de gás comercializado em m³ nas condições de referência.

Na análise complementar de corredores rodoviários (`#corredores`), a cobertura geográfica considera exclusivamente pontos de abastecimento ou recarga dentro de um **buffer lateral máximo de 15 km** perpendicular ao traçado do corredor (`DEFAULT_CORRIDOR_DETOUR_KM = 15`), evitando que estações fora da rota inflem a cobertura. Os vãos descobertos são medidos ao longo do polígono da rota para o raio operacional selecionado (`autonomia` ou `autonomia / 2`), classificando como **deserto operacional** trechos contínuos descobertos iguais ou superiores a **20 km** (`OPERATIONAL_DESERT_MIN_GAP_KM = 20`). As autonomias padrão adotam as referências documentadas dos veículos (`350 km` BEV em V08; `650 km` Bio-GNC em V07), sem notas subjetivas de viabilidade.

No comparativo internacional (`#global`, `data/processed/global_benchmarks.json`), as emissões específicas por tonelada-quilômetro (`gCO₂eq/t·km`) mantêm a mesma fronteira WtW de `parameters.json` (sem crédito negativo não padronizado de metano evitado), e o custo equivalente de energia mecânica no virabrequim/eixo (`R$/MWh-eq`) é derivado dinamicamente das razões de consumo energético (`MJ/km`) de `parameters.json`: eficiência térmica de referência de `42%` para o Diesel, eficiência implícita do motor a gás escalonada por `0,42 × (MJ_diesel/km ÷ MJ_gás/km)` e eficiência rede-eixo de `η_recarga × 90%` para o veículo elétrico.

## 7. Interface e comparação de cenários

A interface apresenta:

- Preços de referência, fontes e datas.
- Consumo energético e custo energético por quilômetro.
- Custo operacional por quilômetro, quando as parcelas estiverem suficientemente definidas.
- TCO e custo nivelado por quilômetro.
- Emissões por quilômetro e por ano.
- Diferenças absolutas e relativas em relação ao Diesel.
- Parâmetros editáveis e premissas ilustrativas claramente identificadas.

O usuário pode modificar os principais parâmetros para explorar cenários. As alterações são simulações condicionais aos valores escolhidos, não previsões.

O simulador atual não inclui gráfico tornado, ponto de equilíbrio entre todas as alternativas, projeções futuras de preços ou otimização de rotas. Essas funcionalidades ficam para versões posteriores.

Os resultados devem ser acompanhados de resumo textual ou tabela, para que a interpretação não dependa exclusivamente dos gráficos.

## 8. Validação e qualidade dos dados

### 8.1 Validação dos cálculos

O motor de cálculo em TypeScript é validado diretamente por testes automatizados contra cenários calculados manualmente e invariantes matemáticos formais, cobrindo:

1. Custo energético e operacional por quilômetro.
2. TCO, decomposição de valor presente e custo nivelado por quilômetro.
3. Consumo energético e emissões por quilômetro (incluindo a mistura do Diesel B).

A tolerância numérica segue a precisão contábil e científica adequada para cada grandeza. A suíte de testes unitários cobre casos de borda (taxa de desconto nula $r = 0$, horizonte unitário $h = 1$, eficiência $\eta < 1$, ARLA exclusivo no diesel), invariantes econômicos (não-monotonicidade negativa de preços, identidade da decomposição do TCO) e rejeição estrita de entradas fora dos limites estipulados.

### 8.2 Validação do pipeline

O pipeline deve verificar:

- Esquema e tipos dos dados de entrada e saída.
- Unidades, datas e valores ausentes.
- Ausência de preços negativos ou valores fisicamente impossíveis.
- Cobertura mínima da série utilizada para produzir o preço padrão.
- Fallback nacional, quando aplicado, devidamente registrado.
- Correspondência entre os `source_id` dos dados processados e o catálogo de fontes.
- Reprodutibilidade dos arquivos gerados a partir das mesmas entradas.

A atualização dos dados não deve alterar silenciosamente as premissas de cálculo.

## 9. Fronteira do modelo e evolução futura

| Tema | Escopo implementado | Versões futuras |
| --- | --- | --- |
| Preço de energia | Referências públicas (ANP, ANEEL A4 Verde) com janela histórica e premissas ilustrativas editáveis | Custos efetivos de contratos e abastecimento próprio |
| Eletricidade | Tarifa homologada média tensão (A4 Verde + demanda contratada amortizada + tributos efetivos) | Tarifas de alta tensão dedicadas, mercado livre e recarga pública observada em rodovia |
| GNV e biometano | Preço de referência, sem infraestrutura própria | Tarifas específicas para frotistas, contratos e custos de compressão e transporte |
| Diesel | Preço médio de revenda (ANP) | Compras a granel e contratos empresariais |
| Finanças | Compra à vista, TCO com valor presente e cenários de valor residual | Financiamento, seguros, tributação veicular e incentivos fiscais |
| Valor residual | Cenários Conservador / Base / Otimista (`±15 p.p.`), com incerteza documentada | Curvas próprias de revenda por tecnologia |
| Sensibilidade | Edição de todos os parâmetros, janelas históricas e comparação de cenários | Gráfico tornado e pontos de equilíbrio multi-variável |
| Infraestrutura | Cobertura espacial ao longo de corredores (`buffer 15 km` e vãos sem custo no TCO) | Modelagem econômica de eletropostos, compressores, reforço de rede e otimização de paradas |
| Operação | Custos por km, quilometragem anual e impacto informativo de carga útil (`kg`) | Monetização de paradas, jornada, perda de frete por carga útil e produtividade |
| Emissões | CO₂e WtW, Escopos 1/2/3 e referências estáticas PROCONVE P8 (NOx/MP2,5) | Poluentes dinâmicos por rota, GWP20 e ACV completa de veículos e baterias |
| Geografia | Preços padrão em SC (fallback BR), corredores rodoviários nacionais e benchmark global | Preços padrão regionalizados por UF/corredor |

A comparação a preços públicos de referência não representa o custo efetivo de aquisição de energia por uma frota com infraestrutura própria. O modelo não captura eventuais economias de escala em contratos ou abastecimento, nem os investimentos necessários para implantar essa infraestrutura.

## 10. Transparência dos resultados

O site deve deixar claro que:

1. Os resultados são estimativas educacionais, não previsões nem recomendações de investimento.
2. Os preços representam referências públicas, não necessariamente o custo efetivo de uma transportadora.
3. Os valores ilustrativos são hipóteses editáveis, não dados observados.
4. Veículos diferentes não constituem um experimento que isola o efeito da tecnologia.
5. O TCO exclui custos não modelados, especialmente infraestrutura e financiamento.
6. As emissões dependem da fronteira metodológica e dos fatores selecionados.
7. A incerteza dos dados pode ser maior do que a precisão exibida nos resultados.

Cada valor relevante deve permitir identificar sua unidade, fonte, data de referência e classificação. A interface deve distinguir resultados calculados a partir de dados observados daqueles que dependem significativamente de premissas ilustrativas.
