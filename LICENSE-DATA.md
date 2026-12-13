# Licenças e termos dos dados

Este arquivo define as **regras de licenciamento, redistribuição e governança** dos dados do **Rota Energética**, complementando o [`README`](README.md). A taxonomia de domínios, os selos metodológicos (*Primária*, *Adaptada*, *Ilustrativa*) e a definição das categorias jurídicas (**A–D**) estão em [`docs/fontes.md`](docs/fontes.md); os metadados, termos e atribuições de cada fonte constam em [`data/sources.json`](data/sources.json).

> **Aviso:** este documento descreve a política do projeto e não constitui aconselhamento jurídico. Verifique os termos vigentes nas páginas oficiais das fontes antes de publicar alterações.

## 1. Regra geral

| Conteúdo | Licença |
| --- | --- |
| Código | MIT (arquivo [`LICENSE`](LICENSE)) |
| Textos e documentação originais (`docs/`, exceto excertos de terceiros) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Dados de terceiros (`data/sources.json`) | **Não são relicenciados.** Mantêm os termos da fonte original (ex.: [ODbL 1.0](https://opendefinition.org/licenses/odc-odbl/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), termos restritos). |
| Parâmetros escalares (`data/parameters.json`) e processados (`data/processed/`) | Licença mista / segregada por série (ver seção 2). **Não** se aplica licença CC BY 4.0 irrestrita ao conjunto completo. |

## 2. Dados processados e parâmetros (`data/processed/` e `data/parameters.json`)

Os JSONs em `data/processed/` e os escalares em `data/parameters.json` combinam fontes públicas, atos oficiais e parâmetros setoriais sob regimes jurídicos distintos. Regras:

1. **Regra geral de ingestão e curadoria:**
   - **Séries e malhas ingeridas automaticamente em `data/processed/`:** provêm exclusivamente de fontes **categoria A** (ato oficial, sem direito autoral nos termos da Lei nº 9.610/1998, art. 8º, IV) ou **categoria B** com termos de dados abertos compatíveis com redistribuição de agregados/derivados (ANP `P01`, EIA `P02`, ANEEL `P06`, IBGE `I14`).
   - **Catálogos analíticos e benchmarks curados em `data/processed/`:** estruturados manualmente com base exclusivamente em fontes **categoria A** (`E01`, `E06`, `E07`, `E09`, `E10`) e **categoria B** (`E02`, `E04`, `E05`, `E08`, `I07`, `I12` Infra S.A. / Ministério dos Transportes, `I13`/`I17` IEA/Ember, `P11`, `V01`, `V10`).
   - **Premissas ilustrativas e sínteses editoriais curadas em `data/processed/`:** podem referenciar fatos, faixas ou proxies de fontes **categoria D** (`P05` em `default_prices.json`; `I01`, `I02`, `I05`, `I09`, `I15`, `I16`, `V07`, `V08` em `corridors.json` e `corridor_fuel_stations.json`) quando explicitamente marcadas com selo `"Ilustrativa"` ou `"Adaptada"` e atribuição à fonte original — nunca redistribuindo artigos, textos integrais ou planilhas originais.
   - **Restrição estrita para Categoria C:** fontes **categoria C** (`V05`, `V06`) permanecem vetadas em `data/processed/`.
2. **Escopo da CC BY 4.0 vs. Share-Alike (ODbL 1.0):** A camada de transformação original do projeto (código MIT, estrutura editorial e agregações derivadas de fontes compatíveis como `P01` CC BY, `P02` domínio público/ODC-PDDL e atos oficiais categoria A) pode ser reutilizada sob [**CC BY 4.0**](https://creativecommons.org/licenses/by/4.0/), sempre com atribuição aos campos `source_id` e `retrieved_at`. **Exceção [ODbL 1.0](https://opendefinition.org/licenses/odc-odbl/) (ANEEL `P06`):** as séries e registros derivados de tarifas homologadas da ANEEL — especificamente `fuels.eletrico` em `data/processed/prices_history.json`, `defaults.eletrico` em `data/processed/default_prices.json` e o valor correspondente em `data/parameters.json` — estão sujeitos à **Open Data Commons Open Database License (ODbL 1.0)** (`share-alike`), prevalecendo a ODbL sobre a CC BY 4.0 para qualquer redistribuição dessas bases ou derivadas.
3. **Fontes restritas / Categoria C (`V05`, `V06`):**
   - **`V05` (NTC/CNT) e `V06` (FIPE):** fontes privadas/setoriais de termos restritos usadas exclusivamente como **premissas escalares pontuais editáveis** em `data/parameters.json` (nunca como séries ou tabelas redistribuídas em `data/processed/`); tais valores não são relicenciados sob CC BY 4.0.
   - **Parâmetros ambientais e fatores de emissão (`E01`, `E02`, `E04`–`E10`):** provêm exclusivamente de atos oficiais e bases governamentais/regulatórias abertas (`CNPE`, `MCTI/SIRENE`, `ANP RenovaBio/RenovaCalc`, `Lei nº 14.993/2024`, `CONAMA`, `EPE/BEN`, `MDIC/MOVER`).
4. **Agregar, não republicar linhas brutas:** Os arquivos de `data/raw/` são ignorados pelo git. Os arquivos processados trazem apenas séries agregadas ou catálogos de referência pública, nunca registros individuais de postos (CNPJ/revenda).

## 3. Atribuição no site

O site mantém uma página dedicada **Fontes e licenças** (`web/src/pages/fontes.astro`) e proveniência integrada por capítulo com:

- tabela de parâmetros padrão contendo identificador (`source_id`), selo de qualidade, unidade e notas metodológicas;
- catálogo completo das fontes com termos de licença, links oficiais e texto de atribuição (`attribution` de `data/sources.json`), além de link direto para este `LICENSE-DATA.md`;
- bloco expansível de fontes e metodologia (`ChapterMethodology`) em cada seção temática do site (mantendo badges pontuais no texto apenas onde necessário para não poluir a leitura);
- Indicação de data de atualização/acesso (`retrieved_at`) na série histórica de preços.

## 4. Privacidade

A série da ANP é por estabelecimento revendedor e traz razão social, CNPJ e endereço. O projeto **não publica registros por posto**, só agregados por estado ou por semana, o que também limita a exposição de dados de pessoas que operam como empresa individual.

## 5. Como adicionar uma fonte

1. Ler a licença ou os termos de uso na **página oficial** da fonte.
2. Registrar a fonte em [`data/sources.json`](data/sources.json) (metadados, categoria, termos, atribuição e `terms_url`).
3. Registrar cada download de arquivo bruto em `data/manifest.json`.

## 6. Remoção

Quem detiver direitos sobre algum dado aqui usado e quiser sua remoção pode abrir uma issue no repositório. O dado será retirado de `data/processed/` e do site na próxima publicação.
