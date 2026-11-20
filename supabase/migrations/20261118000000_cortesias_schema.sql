-- =====================================================================
-- Point do Ingresso · Cortesias — esquema inicial (Supabase)
-- Padrão EFCsys: RLS em todas as tabelas, autorização no banco,
-- sem service_role no cliente, sem dados fictícios, sem senhas no SQL.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0. Schema privado para helpers (não exposto pela API REST)
-- ---------------------------------------------------------------------
create schema if not exists private;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------
-- 1. Tipos
-- ---------------------------------------------------------------------
create type public.app_role as enum ('admin', 'usuario');

-- ---------------------------------------------------------------------
-- 2. Tabelas
-- ---------------------------------------------------------------------

-- 2.1 Eventos
create table public.eventos (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null check (length(trim(nome)) between 2 and 120),
  data_evento date not null,
  ativo       boolean not null default true,   -- desativação manual / automática
  created_at  timestamptz not null default now(),
  created_by  uuid references auth.users(id) on delete set null
);

-- 2.2 Setores (cada evento tem vários)
create table public.setores (
  id         uuid primary key default gen_random_uuid(),
  evento_id  uuid not null references public.eventos(id) on delete cascade,
  nome       text not null check (length(trim(nome)) between 1 and 80),
  created_at timestamptz not null default now(),
  unique (evento_id, nome)
);
create index setores_evento_id_idx on public.setores (evento_id);

-- 2.3 Usuários (perfil de negócio; autenticação fica em auth.users)
create table public.usuarios (
  id            uuid primary key references auth.users(id) on delete cascade,
  nome          text not null,
  email         text not null,
  foto_path     text,                       -- caminho no bucket "avatars"
  ativo         boolean not null default true,
  -- escopo: usuário comum fica preso a um evento (e opcionalmente a um setor)
  evento_id     uuid references public.eventos(id) on delete set null,
  setor_id      uuid references public.setores(id) on delete set null,
  -- permissões granulares (admin ignora: tem tudo)
  pode_cadastrar boolean not null default true,
  pode_editar    boolean not null default false,
  pode_excluir   boolean not null default false,
  created_at    timestamptz not null default now()
);
create index usuarios_evento_id_idx on public.usuarios (evento_id);
create index usuarios_setor_id_idx  on public.usuarios (setor_id);

-- 2.4 Papéis em tabela separada (o usuário nunca edita o próprio papel)
create table public.usuario_papeis (
  usuario_id uuid not null references auth.users(id) on delete cascade,
  papel      public.app_role not null,
  primary key (usuario_id, papel)
);

-- 2.5 Pessoas (beneficiários). CPF único no sistema inteiro.
create table public.pessoas (
  id         uuid primary key default gen_random_uuid(),
  nome       text not null check (length(trim(nome)) >= 3),
  cpf        char(11) not null unique,      -- só dígitos
  telefone   text,
  created_at timestamptz not null default now()
);

-- 2.6 Cortesias (pessoa + evento + setor)
create table public.cortesias (
  id             uuid primary key default gen_random_uuid(),
  pessoa_id      uuid not null references public.pessoas(id) on delete restrict,
  evento_id      uuid not null references public.eventos(id) on delete restrict,
  setor_id       uuid not null references public.setores(id) on delete restrict,
  autorizado_por text,
  solicitado_por text,
  conferido      boolean not null default false,
  conferido_em   timestamptz,
  conferido_por  uuid references auth.users(id) on delete set null,
  criado_por     uuid references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  -- uma cortesia por pessoa por evento
  constraint cortesias_pessoa_evento_key unique (pessoa_id, evento_id)
);
create index cortesias_evento_setor_idx on public.cortesias (evento_id, setor_id);
create index cortesias_setor_id_idx     on public.cortesias (setor_id);
create index cortesias_criado_por_idx   on public.cortesias (criado_por);

-- 2.7 Auditoria (somente leitura para admin; escrita só por trigger)
create table public.auditoria (
  id           bigint generated always as identity primary key,
  quando       timestamptz not null default now(),
  acao         text not null check (acao in ('INSERT','UPDATE','DELETE')),
  cortesia_id  uuid,
  pessoa_nome  text,
  alteracao    text not null,
  alterado_por uuid references auth.users(id) on delete set null,
  antes        jsonb,
  depois       jsonb
);
create index auditoria_quando_idx      on public.auditoria (quando desc);
create index auditoria_cortesia_id_idx on public.auditoria (cortesia_id);

-- ---------------------------------------------------------------------
-- 3. Helpers (schema private)
-- ---------------------------------------------------------------------

-- 3.1 Validação de CPF (dígitos verificadores)
create or replace function private.cpf_valido(p text)
returns boolean
language plpgsql immutable
set search_path = ''
as $$
declare
  d text := regexp_replace(coalesce(p, ''), '\D', '', 'g');
  s int; r int; i int;
begin
  if length(d) <> 11 or d ~ '^(\d)\1{10}$' then
    return false;
  end if;
  s := 0;
  for i in 1..9 loop s := s + substr(d, i, 1)::int * (11 - i); end loop;
  r := (s * 10) % 11; if r = 10 then r := 0; end if;
  if r <> substr(d, 10, 1)::int then return false; end if;
  s := 0;
  for i in 1..10 loop s := s + substr(d, i, 1)::int * (12 - i); end loop;
  r := (s * 10) % 11; if r = 10 then r := 0; end if;
  return r = substr(d, 11, 1)::int;
end;
$$;

alter table public.pessoas
  add constraint pessoas_cpf_valido check (private.cpf_valido(cpf));

-- 3.2 Papel do usuário logado (definer para evitar recursão de RLS)
create or replace function private.is_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.usuario_papeis pp
    join public.usuarios u on u.id = pp.usuario_id
    where pp.usuario_id = (select auth.uid()) and pp.papel = 'admin' and u.ativo
  );
$$;

-- 3.3 Perfil do usuário logado (ativo + escopo + permissões)
create or replace function private.meu_perfil()
returns public.usuarios
language sql stable security definer
set search_path = ''
as $$
  select u.* from public.usuarios u
  where u.id = (select auth.uid()) and u.ativo;
$$;

-- 3.4 O usuário logado enxerga este evento/setor?
create or replace function private.no_meu_escopo(p_evento uuid, p_setor uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select case
    when private.is_admin() then true
    else exists (
      select 1 from public.usuarios u
      where u.id = (select auth.uid())
        and u.ativo
        and u.evento_id = p_evento
        and (u.setor_id is null or u.setor_id = p_setor)
    )
  end;
$$;

-- 3.5 Evento aceita cadastros? (ativo e data não ultrapassada, horário de Brasília)
create or replace function private.evento_aberto(p_evento uuid)
returns boolean
language sql stable
set search_path = ''
as $$
  select exists (
    select 1 from public.eventos e
    where e.id = p_evento
      and e.ativo
      and e.data_evento >= (now() at time zone 'America/Sao_Paulo')::date
  );
$$;

-- 3.6 CPF mascarado para impressão: 123.456.789-00 -> *.456.789-
create or replace function public.cpf_impressao(p text)
returns text
language sql immutable
set search_path = ''
as $$
  select case
    when length(regexp_replace(coalesce(p,''), '\D', '', 'g')) = 11 then
      '*.' || substr(regexp_replace(p, '\D', '', 'g'), 4, 3)
      || '.' || substr(regexp_replace(p, '\D', '', 'g'), 7, 3) || '-'
    else null
  end;
$$;

-- 3.7 Nome de quem cadastrou/alterou (usuário comum não lê a tabela usuarios inteira)
create or replace function private.nome_usuario(p_id uuid)
returns text
language sql stable security definer
set search_path = ''
as $$
  select u.nome from public.usuarios u where u.id = p_id;
$$;

grant execute on all functions in schema private to authenticated;

-- ---------------------------------------------------------------------
-- 4. Triggers
-- ---------------------------------------------------------------------

-- 4.1 Cria perfil ao criar usuário no Auth (papel padrão: usuario)
create or replace function private.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.usuarios (id, nome, email)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data->>'nome', ''), split_part(new.email, '@', 1)),
    new.email
  );
  insert into public.usuario_papeis (usuario_id, papel) values (new.id, 'usuario');
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- 4.2 Regras da cortesia antes de gravar
create or replace function private.cortesias_antes()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_admin boolean := private.is_admin();
  v_perfil public.usuarios := private.meu_perfil();
begin
  -- sem auth.uid() = service_role/SQL do painel (ex.: importação dos dados
  -- do Lovable): mantém os valores enviados, valida só a integridade
  if v_uid is null then
    if not exists (select 1 from public.setores s
                   where s.id = new.setor_id and s.evento_id = new.evento_id) then
      raise exception 'O setor selecionado não pertence a este evento.';
    end if;
    return new;
  end if;

  -- setor precisa pertencer ao evento
  if not exists (select 1 from public.setores s
                 where s.id = new.setor_id and s.evento_id = new.evento_id) then
    raise exception 'O setor selecionado não pertence a este evento.'
      using errcode = 'P0001';
  end if;

  if tg_op = 'INSERT' then
    if not private.evento_aberto(new.evento_id) then
      raise exception 'Este evento está inativo e não aceita novos cadastros.'
        using errcode = 'P0001';
    end if;
    new.criado_por := (select auth.uid());
    new.conferido := false;
    new.conferido_em := null;
    new.conferido_por := null;
  end if;

  if tg_op = 'UPDATE' then
    -- campos que nunca mudam por update
    new.criado_por := old.criado_por;
    new.created_at := old.created_at;

    -- evento inativo: só consulta
    if not private.evento_aberto(old.evento_id) and not v_admin then
      raise exception 'Este evento está inativo e só pode ser consultado.'
        using errcode = 'P0001';
    end if;

    -- sem permissão de edição: só pode alternar a conferência
    if not v_admin and not coalesce(v_perfil.pode_editar, false) then
      if (new.pessoa_id, new.evento_id, new.setor_id, new.autorizado_por, new.solicitado_por)
         is distinct from
         (old.pessoa_id, old.evento_id, old.setor_id, old.autorizado_por, old.solicitado_por) then
        raise exception 'Você só tem permissão para conferir cortesias.'
          using errcode = '42501';
      end if;
    end if;

    -- carimbo da conferência
    if new.conferido and not old.conferido then
      new.conferido_em := now();
      new.conferido_por := (select auth.uid());
    elsif not new.conferido then
      new.conferido_em := null;
      new.conferido_por := null;
    else
      new.conferido_em := old.conferido_em;
      new.conferido_por := old.conferido_por;
    end if;

    new.updated_at := now();
  end if;

  return new;
end;
$$;

create trigger cortesias_antes
  before insert or update on public.cortesias
  for each row execute function private.cortesias_antes();

-- 4.3 Auditoria (definer: o usuário não tem INSERT na tabela auditoria)
create or replace function private.cortesias_auditoria()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_nome text;
  v_desc text;
  v_campos text[] := '{}';
begin
  select p.nome into v_nome from public.pessoas p
  where p.id = coalesce(new.pessoa_id, old.pessoa_id);

  if tg_op = 'INSERT' then
    v_desc := 'Cortesia cadastrada';
  elsif tg_op = 'DELETE' then
    v_desc := 'Cortesia excluída';
  else
    if new.conferido is distinct from old.conferido then
      v_campos := v_campos || case when new.conferido
        then 'Marcada como conferida' else 'Desmarcada como conferida' end;
    end if;
    if new.evento_id      is distinct from old.evento_id      then v_campos := v_campos || 'evento'; end if;
    if new.setor_id       is distinct from old.setor_id       then v_campos := v_campos || 'setor'; end if;
    if new.pessoa_id      is distinct from old.pessoa_id      then v_campos := v_campos || 'pessoa'; end if;
    if new.autorizado_por is distinct from old.autorizado_por then v_campos := v_campos || 'autorizado por'; end if;
    if new.solicitado_por is distinct from old.solicitado_por then v_campos := v_campos || 'solicitado por'; end if;
    v_desc := case when cardinality(v_campos) = 0 then 'Edição sem alterações'
                   else array_to_string(v_campos, ', ') end;
  end if;

  insert into public.auditoria (acao, cortesia_id, pessoa_nome, alteracao, alterado_por, antes, depois)
  values (
    tg_op,
    coalesce(new.id, old.id),
    v_nome,
    v_desc,
    (select auth.uid()),
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end
  );
  return coalesce(new, old);
end;
$$;

create trigger cortesias_auditoria
  after insert or update or delete on public.cortesias
  for each row execute function private.cortesias_auditoria();

-- 4.4 Pessoas: normaliza CPF e nome
create or replace function private.pessoas_normaliza()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.cpf  := regexp_replace(coalesce(new.cpf, ''), '\D', '', 'g');
  new.nome := regexp_replace(trim(new.nome), '\s+', ' ', 'g');
  new.telefone := nullif(regexp_replace(coalesce(new.telefone, ''), '\D', '', 'g'), '');
  return new;
end;
$$;

create trigger pessoas_normaliza
  before insert or update on public.pessoas
  for each row execute function private.pessoas_normaliza();

-- ---------------------------------------------------------------------
-- 5. RPC de cadastro (atômica: pessoa + cortesia, mensagens amigáveis)
--    Definer porque precisa checar CPF em todo o banco, inclusive em
--    cortesias fora do escopo do usuário. Autorização validada aqui dentro.
-- ---------------------------------------------------------------------
create or replace function public.cadastrar_cortesia(
  p_nome text,
  p_cpf text,
  p_telefone text,
  p_evento_id uuid,
  p_setor_id uuid,
  p_autorizado_por text default null,
  p_solicitado_por text default null
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_perfil public.usuarios;
  v_cpf text := regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g');
  v_pessoa public.pessoas;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'Sessão expirada. Faça login novamente.' using errcode = '42501';
  end if;

  select * into v_perfil from public.usuarios where id = v_uid and ativo;
  if not found then
    raise exception 'Usuário inativo ou sem perfil.' using errcode = '42501';
  end if;

  if not private.is_admin() then
    if not v_perfil.pode_cadastrar then
      raise exception 'Você não tem permissão para cadastrar cortesias.' using errcode = '42501';
    end if;
    if not private.no_meu_escopo(p_evento_id, p_setor_id) then
      raise exception 'Você só pode cadastrar no seu evento/setor.' using errcode = '42501';
    end if;
  end if;

  if length(trim(coalesce(p_nome, ''))) < 3 then
    raise exception 'Informe o nome completo.' using errcode = 'P0001';
  end if;
  if p_evento_id is null then
    raise exception 'Selecione o evento.' using errcode = 'P0001';
  end if;
  if p_setor_id is null then
    raise exception 'Selecione o setor.' using errcode = 'P0001';
  end if;
  if not private.cpf_valido(v_cpf) then
    raise exception 'CPF inválido. Confira os números digitados.' using errcode = 'P0001';
  end if;

  select * into v_pessoa from public.pessoas where cpf = v_cpf;

  if found then
    if exists (select 1 from public.cortesias
               where pessoa_id = v_pessoa.id and evento_id = p_evento_id) then
      raise exception 'Este CPF já possui uma cortesia cadastrada.' using errcode = 'P0001';
    end if;
    -- mesmo CPF não pode virar outra pessoa
    if lower(regexp_replace(trim(v_pessoa.nome), '\s+', ' ', 'g'))
       <> lower(regexp_replace(trim(p_nome), '\s+', ' ', 'g')) then
      raise exception 'Este CPF já está cadastrado para outra pessoa (%).', v_pessoa.nome
        using errcode = 'P0001';
    end if;
  else
    insert into public.pessoas (nome, cpf, telefone)
    values (p_nome, v_cpf, p_telefone)
    returning * into v_pessoa;
  end if;

  insert into public.cortesias (pessoa_id, evento_id, setor_id, autorizado_por, solicitado_por)
  values (v_pessoa.id, p_evento_id, p_setor_id,
          nullif(trim(p_autorizado_por), ''), nullif(trim(p_solicitado_por), ''))
  returning id into v_id;

  return v_id;
end;
$$;

revoke execute on function public.cadastrar_cortesia(text,text,text,uuid,uuid,text,text) from public, anon;
grant  execute on function public.cadastrar_cortesia(text,text,text,uuid,uuid,text,text) to authenticated;

-- ---------------------------------------------------------------------
-- 6. RLS
-- ---------------------------------------------------------------------
alter table public.eventos        enable row level security;
alter table public.setores        enable row level security;
alter table public.usuarios       enable row level security;
alter table public.usuario_papeis enable row level security;
alter table public.pessoas        enable row level security;
alter table public.cortesias      enable row level security;
alter table public.auditoria      enable row level security;

-- Eventos: admin tudo; usuário vê só o seu
create policy eventos_select on public.eventos for select to authenticated
  using ((select private.is_admin())
         or id = (select (private.meu_perfil()).evento_id));
create policy eventos_admin_insert on public.eventos for insert to authenticated
  with check ((select private.is_admin()));
create policy eventos_admin_update on public.eventos for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy eventos_admin_delete on public.eventos for delete to authenticated
  using ((select private.is_admin()));

-- Setores
create policy setores_select on public.setores for select to authenticated
  using (private.no_meu_escopo(evento_id, id));
create policy setores_admin_insert on public.setores for insert to authenticated
  with check ((select private.is_admin()));
create policy setores_admin_update on public.setores for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy setores_admin_delete on public.setores for delete to authenticated
  using ((select private.is_admin()));

-- Usuários: cada um vê/edita o próprio nome e foto; admin gerencia todos
create policy usuarios_select on public.usuarios for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));
create policy usuarios_admin_update on public.usuarios for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy usuarios_self_update on public.usuarios for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
-- insert/delete de usuários: só via Edge Function admin-usuarios (service_role)

-- Impede que o próprio usuário altere escopo/permissões/ativo
create or replace function private.usuarios_protege_campos()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- sem auth.uid() = service_role/SQL do painel (Edge Function admin): não restringe
  if (select auth.uid()) is not null and not private.is_admin() then
    new.email := old.email;
    new.ativo := old.ativo;
    new.evento_id := old.evento_id;
    new.setor_id := old.setor_id;
    new.pode_cadastrar := old.pode_cadastrar;
    new.pode_editar := old.pode_editar;
    new.pode_excluir := old.pode_excluir;
  end if;
  return new;
end;
$$;
create trigger usuarios_protege_campos
  before update on public.usuarios
  for each row execute function private.usuarios_protege_campos();

-- Papéis: usuário vê o próprio; só admin altera
create policy papeis_select on public.usuario_papeis for select to authenticated
  using (usuario_id = (select auth.uid()) or (select private.is_admin()));
create policy papeis_admin_all on public.usuario_papeis for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- Pessoas: visível se houver cortesia no escopo; insert só via RPC
create policy pessoas_select on public.pessoas for select to authenticated
  using ((select private.is_admin()) or exists (
    select 1 from public.cortesias c
    where c.pessoa_id = pessoas.id
      and private.no_meu_escopo(c.evento_id, c.setor_id)));
create policy pessoas_update on public.pessoas for update to authenticated
  using ((select private.is_admin())
         or ((select (private.meu_perfil()).pode_editar) and exists (
           select 1 from public.cortesias c
           where c.pessoa_id = pessoas.id
             and private.no_meu_escopo(c.evento_id, c.setor_id))))
  with check (true);
create policy pessoas_admin_delete on public.pessoas for delete to authenticated
  using ((select private.is_admin()));

-- Cortesias: insert só via RPC; update/delete no escopo
create policy cortesias_select on public.cortesias for select to authenticated
  using (private.no_meu_escopo(evento_id, setor_id));
create policy cortesias_update on public.cortesias for update to authenticated
  using (private.no_meu_escopo(evento_id, setor_id))
  with check (private.no_meu_escopo(evento_id, setor_id));
create policy cortesias_delete on public.cortesias for delete to authenticated
  using ((select private.is_admin())
         or ((select (private.meu_perfil()).pode_excluir)
             and private.no_meu_escopo(evento_id, setor_id)
             and private.evento_aberto(evento_id)));

-- Auditoria: só admin lê; ninguém escreve pela API
create policy auditoria_admin_select on public.auditoria for select to authenticated
  using ((select private.is_admin()));

-- Privilégios: anon não acessa nada
revoke all on all tables in schema public from anon;
revoke insert on public.cortesias, public.pessoas, public.auditoria from authenticated;
revoke update, delete on public.auditoria from authenticated;

-- ---------------------------------------------------------------------
-- 7. Views (security_invoker: respeitam a RLS de quem consulta)
-- ---------------------------------------------------------------------

-- Lista principal / Excel
create view public.cortesias_lista
with (security_invoker = true) as
select
  c.id,
  p.nome,
  p.cpf,
  public.cpf_impressao(p.cpf) as cpf_impressao,
  p.telefone,
  c.evento_id,
  e.nome       as evento,
  e.data_evento,
  c.setor_id,
  s.nome       as setor,
  c.autorizado_por,
  c.solicitado_por,
  c.conferido,
  case when c.conferido then 'Conferido' else 'Não conferido' end as status,
  c.conferido_em,
  c.created_at as data_cadastro,
  private.nome_usuario(c.criado_por) as usuario_responsavel
from public.cortesias c
join public.pessoas  p on p.id = c.pessoa_id
join public.eventos  e on e.id = c.evento_id
join public.setores  s on s.id = c.setor_id;

-- Relatório por evento/setor
create view public.relatorio_setores
with (security_invoker = true) as
select
  c.evento_id, e.nome as evento,
  c.setor_id,  s.nome as setor,
  count(*)                              as total,
  count(*) filter (where c.conferido)   as conferidos,
  count(*) filter (where not c.conferido) as faltam
from public.cortesias c
join public.eventos e on e.id = c.evento_id
join public.setores s on s.id = c.setor_id
group by c.evento_id, e.nome, c.setor_id, s.nome;

-- Auditoria com nome de quem alterou
create view public.auditoria_lista
with (security_invoker = true) as
select a.id, a.quando, a.acao, a.cortesia_id, a.pessoa_nome, a.alteracao,
       private.nome_usuario(a.alterado_por) as alterado_por_nome
from public.auditoria a;

-- Status do evento calculado (Ativo/Inativo) para a tela de Eventos
create view public.eventos_status
with (security_invoker = true) as
select e.*,
       private.evento_aberto(e.id) as aberto,
       case when private.evento_aberto(e.id) then 'Ativo' else 'Inativo' end as status
from public.eventos e;

grant select on public.cortesias_lista, public.relatorio_setores,
               public.auditoria_lista, public.eventos_status to authenticated;

-- ---------------------------------------------------------------------
-- 8. Inativação automática diária (pg_cron) — 00:05 de Brasília (03:05 UTC)
--    A regra já vale em tempo real via private.evento_aberto(); o job só
--    deixa a coluna "ativo" coerente para relatórios e filtros.
-- ---------------------------------------------------------------------
create extension if not exists pg_cron;
select cron.schedule(
  'inativar-eventos-passados',
  '5 3 * * *',
  $$update public.eventos set ativo = false
    where ativo and data_evento < (now() at time zone 'America/Sao_Paulo')::date$$
);

-- ---------------------------------------------------------------------
-- 9. Storage: fotos de perfil (bucket privado, pasta = id do usuário)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy avatars_select on storage.objects for select to authenticated
  using (bucket_id = 'avatars'
         and ((storage.foldername(name))[1] = (select auth.uid())::text
              or (select private.is_admin())));
create policy avatars_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars'
              and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy avatars_update on storage.objects for update to authenticated
  using (bucket_id = 'avatars'
         and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy avatars_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatars'
         and (storage.foldername(name))[1] = (select auth.uid())::text);
