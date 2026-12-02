-- =====================================================================
-- Admin Master + "Solicitado por" protegido. Rodar UMA vez no SQL Editor.
-- =====================================================================

-- 1. Admin Master (só um)
alter table public.usuarios add column if not exists master boolean not null default false;
create unique index if not exists usuarios_um_master on public.usuarios (master) where master;

create or replace function private.is_master()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.usuarios u
    join public.usuario_papeis p on p.usuario_id = u.id and p.papel = 'admin'
    where u.id = (select auth.uid()) and u.ativo and u.master
  );
$$;
grant execute on function private.is_master() to authenticated;

-- 2. Ninguém vira (ou deixa de ser) master pelo app
create or replace function private.usuarios_protege_campos()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Admin Master só muda pelo SQL do painel, nunca pelo app
  if (select auth.uid()) is not null then
    new.master := old.master;
  end if;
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

-- 3. Regra do "Solicitado por" no trigger das cortesias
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
  -- do Lovable) ou restauração pela auditoria: mantém os valores enviados
  if v_uid is null or current_setting('app.restaurando', true) = '1' then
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

    -- "Solicitado por" já preenchido: só o Admin Master altera ou apaga
    if nullif(trim(coalesce(old.solicitado_por, '')), '') is not null
       and coalesce(new.solicitado_por, '') is distinct from coalesce(old.solicitado_por, '')
       and not private.is_master() then
      raise exception 'Só o Admin Master pode alterar ou apagar o "Solicitado por" já preenchido.'
        using errcode = '42501';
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

-- 3b. Corrige o registro da auditoria ao editar campos (evento, setor, autorizado/solicitado por)
create or replace function private.cortesias_auditoria()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_nome text;
  v_desc text;
  v_acao text := tg_op;
  v_campos text[] := '{}';
begin
  select p.nome into v_nome from public.pessoas p
  where p.id = coalesce(new.pessoa_id, old.pessoa_id);

  if tg_op = 'INSERT' then
    v_desc := case when current_setting('app.restaurando', true) = '1'
                   then 'Cortesia restaurada' else 'Cortesia cadastrada' end;
  elsif tg_op = 'DELETE' then
    v_desc := 'Cortesia apagada definitivamente';
  elsif new.ativa is distinct from old.ativa then
    v_acao := case when new.ativa then 'UPDATE' else 'DELETE' end;
    v_desc := case when new.ativa then 'Cortesia reativada' else 'Cortesia excluída' end;
  else
    if new.conferido is distinct from old.conferido then
      v_campos := v_campos || (case when new.conferido
        then 'Marcada como conferida' else 'Desmarcada como conferida' end)::text;
    end if;
    if new.evento_id      is distinct from old.evento_id      then v_campos := v_campos || 'evento'::text; end if;
    if new.setor_id       is distinct from old.setor_id       then v_campos := v_campos || 'setor'::text; end if;
    if new.pessoa_id      is distinct from old.pessoa_id      then v_campos := v_campos || 'pessoa'::text; end if;
    if new.autorizado_por is distinct from old.autorizado_por then v_campos := v_campos || 'autorizado por'::text; end if;
    if new.solicitado_por is distinct from old.solicitado_por then v_campos := v_campos || 'solicitado por'::text; end if;
    v_desc := case when cardinality(v_campos) = 0 then 'Edição sem alterações'
                   else array_to_string(v_campos, ', ') end;
  end if;

  insert into public.auditoria (acao, cortesia_id, pessoa_nome, alteracao, alterado_por, antes, depois)
  values (
    v_acao, coalesce(new.id, old.id), v_nome, v_desc, (select auth.uid()),
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end
  );
  return coalesce(new, old);
end;
$$;

-- 4. Outros admins não podem rebaixar, desativar ou excluir o master
create or replace function private.protege_master()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or private.is_master() then return coalesce(new, old); end if;
  if tg_table_name = 'usuarios' then
    if old.master and (tg_op = 'DELETE' or new.ativo is distinct from old.ativo) then
      raise exception 'Só o próprio Admin Master pode alterar o acesso dele.' using errcode = '42501';
    end if;
  elsif tg_table_name = 'usuario_papeis' then
    if exists (select 1 from public.usuarios u where u.id = (to_jsonb(old)->>'usuario_id')::uuid and u.master) then
      raise exception 'Só o próprio Admin Master pode alterar o papel dele.' using errcode = '42501';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;
drop trigger if exists usuarios_protege_master on public.usuarios;
create trigger usuarios_protege_master before update or delete on public.usuarios
  for each row execute function private.protege_master();
drop trigger if exists papeis_protege_master on public.usuario_papeis;
create trigger papeis_protege_master before update or delete on public.usuario_papeis
  for each row execute function private.protege_master();

-- 5. Define o Admin Master (Eric Filipe)
update public.usuarios set master = false where master and lower(email) <> 'eric.filipe@hotmail.com';
update public.usuarios set master = true  where lower(email) = 'eric.filipe@hotmail.com';
insert into public.usuario_papeis (usuario_id, papel)
select id, 'admin' from public.usuarios where lower(email) = 'eric.filipe@hotmail.com'
on conflict do nothing;

-- conferência: deve listar 1 linha com master = true
select nome, email, master from public.usuarios where master;

notify pgrst, 'reload schema';
