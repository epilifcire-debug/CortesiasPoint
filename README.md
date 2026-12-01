# Point do Ingresso · Cortesias

Gestão de cortesias por evento e setor: cadastro, conferência, impressão, exportação para Excel e auditoria. PWA instalável. Padrão EFCsys.

## Estrutura
- `src/` — app React + Vite (TypeScript)
- `public/` — logo e ícones do PWA
- `dist/` — build pronto (o que a Shard Cloud serve)
- `server.mjs` — servidor estático com fallback de SPA (sem dependências)
- `.shardcloud` — configuração da Shard Cloud (512 MB)
- `supabase/` — banco (tabelas, RLS, RPCs de usuários) e seed do admin (ver `supabase/README.md`)

## Rodar local
```bash
cp .env.example .env   # URL e chave publishable do Supabase
npm install
npm run dev
```

## Publicar
```bash
npm run build          # gera dist/ com as variáveis do .env
git add dist && git commit -m "build" && git push
```
Na Shard Cloud: subir o repositório (ou zip sem node_modules). Ela roda `server.mjs`, que entrega `dist/`. Health check em `/health`.

## Preview
`npm run build:demo` gera `dist-demo/` com dados fictícios em memória (nada vai ao Supabase).

Desenvolvido por EFCsys • Todos os direitos reservados.
