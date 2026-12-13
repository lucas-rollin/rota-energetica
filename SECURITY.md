# Política de Segurança

## Versões Suportadas

O projeto **Rota Energética** recebe atualizações e correções continuamente na branch `main` e na versão publicada mais recente.

| Versão | Suporte |
| --- | --- |
| `main` / `1.x` | Ativo |
| `< 1.0` | Encerrado |

## Reportando Vulnerabilidades

O site (`web/`) é uma aplicação puramente estática sem backend, autenticação ou banco de dados de usuários, e o pipeline (`pipeline/`) executa localmente apenas sobre fontes públicas documentadas em [`data/sources.json`](data/sources.json).

Ainda assim, caso identifique alguma vulnerabilidade de segurança (como XSS em formatação dinâmica, dependência vulnerável no build ou problema de validação no pipeline):

1. **Não publique** detalhes exploráveis em uma *issue* pública antes de avaliarmos o impacto.
2. Envie o relato de forma privada via [**GitHub Security Advisories**](https://github.com/lucas-rollin/rota-energetica/security/advisories/new), incluindo:
   - Descrição do componente afetado (`web/` ou `pipeline/`);
   - Passos mínimos para reprodução;
   - Impacto observado e sugestão de mitigação, se houver.
3. Para solicitações de remoção de dados ou dúvidas de licenciamento, consulte [`LICENSE-DATA.md`](LICENSE-DATA.md) ou utilize o formulário de issue dedicado.
