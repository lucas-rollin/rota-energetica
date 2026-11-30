# Web — Rota Energética

Frontend estático do **Rota Energética**, desenvolvido com [Astro](https://astro.build), [React](https://react.dev), [Tailwind CSS](https://tailwindcss.com) e TypeScript.

## Estrutura

```text
web/
├── public/        # Recursos estáticos servidos diretamente na raiz (favicon, etc.)
└── src/
    ├── components/# Componentes React da interface, simulador e dashboards
    ├── layouts/   # Layouts estruturais (HTML base, metatags, tema)
    ├── lib/       # Motor de cálculo (calc/), loaders de dados (data/), tipos e utilitários
    ├── pages/     # Rotas estáticas (index.astro e fontes.astro)
    └── styles/    # Estilos globais e configuração do Tailwind CSS / DaisyUI
```

## Comandos

Execute a partir deste diretório (`web/`):

```bash
pnpm install      # Instala as dependências
pnpm dev          # Inicia servidor local de desenvolvimento (http://localhost:4321)
pnpm build        # Compila o site estático para produção em dist/
pnpm preview      # Visualiza localmente a versão gerada em dist/
pnpm test         # Executa os testes unitários com Vitest
pnpm check        # Verifica tipos Astro e TypeScript
pnpm lint         # Executa ESLint
pnpm format:check # Verifica formatação com Prettier
```
