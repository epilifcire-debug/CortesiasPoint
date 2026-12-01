# Point do Ingresso · Cortesias — Supabase

Skills EFCsys aplicadas: `efcsys-standard` + `supabase` + `security`.

## Estrutura

| Tabela | Função |
|---|---|
| `eventos` | nome, data, ativo |
| `setores` | vários por evento (`unique(evento_id, nome)`) |
| `usuarios` | perfil ligado ao `auth.users`, escopo (evento/setor), permissões, foto |
| `usuario_papeis` | `admin` / `usuario` (tabela separada: ninguém se promove) |
| `pessoas` | nome, CPF (único e validado), telefone |
| `cortesias` | pessoa + evento + setor, autorizado/solicitado por, conferência, quem cadastrou |
| `auditoria` | gravada só por trigger; só admin lê |

Views (respeitam RLS): `cortesias_lista` (lista e Excel, com `cpf_impressao`), `relatorio_setores`, `auditoria_lista`, `eventos_status`.

## Regras garantidas no banco
- CPF validado (dígitos verificadores) e guardado só com números; máscara fica no frontend.
- Mesmo CPF nunca vira outra pessoa; uma cortesia por CPF por evento → "Este CPF já possui uma cortesia cadastrada."
- Setor precisa pertencer ao evento.
- Evento com data passada (horário de Brasília) ou desativado não aceita cadastro; usuário comum também não edita. Job `pg_cron` diário marca `ativo = false`.
- Usuário comum vê só o seu evento/setor. Sem `pode_editar`, só consegue marcar/desmarcar conferido.
- Quem cadastrou, quem conferiu e quando são carimbados pelo banco (não pelo cliente).
- Impressão: `cpf_impressao` → `*.456.789-`.

## Como o frontend usa
- **Login com usuário ou e-mail:** se não tiver `@`, completar com `@pointdoingresso.local` antes do `signInWithPassword`.
- **Cadastrar:** `supabase.rpc('cadastrar_cortesia', { p_nome, p_cpf, p_telefone, p_evento_id, p_setor_id, p_autorizado_por, p_solicitado_por })`. A mensagem de erro já vem pronta em `error.message`.
- **Conferir:** `update cortesias set conferido = true/false where id = ...`.
- **Listar/filtrar/Excel:** `from('cortesias_lista')` com `.eq/.ilike` e `.range()` para paginar.
- **Usuários (admin):** `supabase.functions.invoke('admin-usuarios', { body: { acao: 'criar' | 'editar' | 'senha' | 'excluir', ... } })`.
- **Trocar a própria senha:** `supabase.auth.updateUser({ password })`.
- **Foto:** bucket privado `avatars`, caminho `<user_id>/foto.jpg`, exibir com `createSignedUrl`.
- **Sessão em iframe:** usar o client padrão do supabase-js (token em localStorage, não cookie) para não esbarrar em bloqueio de cookie de terceiros.

## Implantação
1. Criar o projeto no Supabase e rodar `migrations/20261118000000_cortesias_schema.sql` (SQL Editor ou `supabase db push`). Se `pg_cron` reclamar, ativar em Database → Extensions e rodar de novo a seção 8.
2. Authentication → Providers → Email: **desativar "Allow new users to sign up"** (só admin cria usuário).
3. Criar o admin pelo painel e rodar `seed_admin.sql`.
4. Publicar a função `admin-usuarios` com **Verify JWT desligado** (a própria função valida o token). `ALLOWED_ORIGINS` é opcional: vazio aceita qualquer origem; se preencher, use a URL exata do app (ex.: `https://cortesiaspoint.shardweb.app`). Pela CLI: `supabase functions deploy admin-usuarios --no-verify-jwt`.
5. Importar os dados do Lovable (via SQL Editor, sem `auth.uid()`, os triggers preservam `criado_por`/conferência originais).
