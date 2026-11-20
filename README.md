# Point do Ingresso · Cortesias

Sistema de gestão de cortesias por evento e setor: cadastro, conferência, impressão, exportação para Excel e auditoria. Migrado do Lovable para GitHub + Supabase + Shard Cloud. Padrão EFCsys.

## Estrutura
- `supabase/migrations/` — esquema do banco (tabelas, RLS, triggers, views, pg_cron, storage)
- `supabase/functions/admin-usuarios/` — Edge Function de gestão de usuários (só admin)
- `supabase/seed_admin.sql` — promove o usuário administrador inicial
- `supabase/README.md` — regras, uso pelo frontend e passos de implantação

Frontend (React + Vite, PWA) — em breve.
