-- =====================================================================
-- Excluir vira desativar (soft delete) + reativar + restaurar excluídas
-- antigas a partir da auditoria. Rodar UMA vez no SQL Editor.
-- =====================================================================

-- 1. Colunas
alter table public.cortesias
  add column if not exists ativa boolean not null default true,
  add column if not exists excluida_em timestamptz,
  add column if not exists excluida_por uuid references auth.users(id) on delete set null;
create index if not exists cortesias_ativa_idx on public.cortesias (evento_id, setor_id) where ativa;

-- 2. Trigger de regras: permite restauração com os dados originais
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

-- 3. Cadastro: avisa quando o CPF tem cortesia excluída no evento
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
               where pessoa_id = v_pessoa.id and evento_id = p_evento_id and not ativa) then
      raise exception 'Este CPF tem uma cortesia excluída neste evento. Reative-a em Situação → Excluídas.' using errcode = 'P0001';
    end if;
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

-- 4. Auditoria: registra exclusão e reativação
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
    v_acao, coalesce(new.id, old.id), v_nome, v_desc, (select auth.uid()),
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end
  );
  return coalesce(new, old);
end;
$$;

-- 5. Permissão comum para excluir/reativar
create or replace function private.pode_excluir_cortesia(p_id uuid)
returns public.cortesias
language plpgsql stable security definer set search_path = '' as $$
declare
  c public.cortesias;
  v_perfil public.usuarios := private.meu_perfil();
begin
  if (select auth.uid()) is null or v_perfil.id is null then
    raise exception 'Sessão expirada. Entre novamente.' using errcode = '42501';
  end if;
  select * into c from public.cortesias where id = p_id;
  if not found then raise exception 'Cortesia não encontrada.' using errcode = 'P0001'; end if;
  if not private.is_admin() then
    if not v_perfil.pode_excluir then
      raise exception 'Você não tem permissão para excluir ou reativar cortesias.' using errcode = '42501';
    end if;
    if not private.no_meu_escopo(c.evento_id, c.setor_id) then
      raise exception 'Esta cortesia é de outro evento/setor.' using errcode = '42501';
    end if;
    if not private.evento_aberto(c.evento_id) then
      raise exception 'Este evento está inativo e só pode ser consultado.' using errcode = 'P0001';
    end if;
  end if;
  return c;
end;
$$;

create or replace function public.excluir_cortesia(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.cortesias := private.pode_excluir_cortesia(p_id);
begin
  if not c.ativa then return; end if;
  update public.cortesias set ativa = false, excluida_em = now(), excluida_por = (select auth.uid())
  where id = p_id;
end;
$$;

create or replace function public.reativar_cortesia(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.cortesias := private.pode_excluir_cortesia(p_id);
begin
  if c.ativa then return; end if;
  update public.cortesias set ativa = true, excluida_em = null, excluida_por = null
  where id = p_id;
end;
$$;

-- 6. Restaurar cortesia apagada antes desta mudança (cópia guardada na auditoria)
create or replace function public.restaurar_cortesia(p_auditoria_id bigint)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  a public.auditoria;
  v public.cortesias;
begin
  if (select auth.uid()) is null or not private.is_admin() then
    raise exception 'Só administradores podem restaurar cortesias apagadas.' using errcode = '42501';
  end if;
  select * into a from public.auditoria where id = p_auditoria_id;
  if not found or a.antes is null or a.depois is not null then
    raise exception 'Este registro não tem uma cortesia apagada para restaurar.' using errcode = 'P0001';
  end if;
  v := jsonb_populate_record(null::public.cortesias, a.antes);
  if exists (select 1 from public.cortesias where id = v.id) then
    raise exception 'Esta cortesia já foi restaurada.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.pessoas where id = v.pessoa_id) then
    raise exception 'A pessoa desta cortesia não existe mais; cadastre de novo.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.setores where id = v.setor_id and evento_id = v.evento_id) then
    raise exception 'O evento ou o setor desta cortesia foi removido; cadastre de novo.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.cortesias where pessoa_id = v.pessoa_id and evento_id = v.evento_id) then
    raise exception 'Este CPF já tem outra cortesia neste evento.' using errcode = 'P0001';
  end if;

  perform set_config('app.restaurando', '1', true);
  insert into public.cortesias (id, pessoa_id, evento_id, setor_id, autorizado_por, solicitado_por,
    conferido, conferido_em, conferido_por, criado_por, created_at, updated_at, ativa)
  values (v.id, v.pessoa_id, v.evento_id, v.setor_id, v.autorizado_por, v.solicitado_por,
    coalesce(v.conferido, false), v.conferido_em, v.conferido_por, v.criado_por,
    coalesce(v.created_at, now()), now(), true);
  perform set_config('app.restaurando', '', true);
  return v.id;
end;
$$;

revoke execute on function public.excluir_cortesia(uuid), public.reativar_cortesia(uuid), public.restaurar_cortesia(bigint) from public, anon;
grant execute on function public.excluir_cortesia(uuid), public.reativar_cortesia(uuid), public.restaurar_cortesia(bigint) to authenticated;
grant execute on function private.pode_excluir_cortesia(uuid) to authenticated;

-- 7. Apagar de vez pela API: só admin (o app não usa mais)
drop policy if exists cortesias_delete on public.cortesias;
create policy cortesias_delete on public.cortesias for delete to authenticated
  using ((select private.is_admin()));

-- 8. Views
create or replace view public.cortesias_lista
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
  private.nome_usuario(c.criado_por) as usuario_responsavel,
  c.ativa,
  c.excluida_em,
  private.nome_usuario(c.excluida_por) as excluida_por_nome
from public.cortesias c
join public.pessoas  p on p.id = c.pessoa_id
join public.eventos  e on e.id = c.evento_id
join public.setores  s on s.id = c.setor_id;

create or replace view public.relatorio_setores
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
where c.ativa
group by c.evento_id, e.nome, c.setor_id, s.nome;

create or replace view public.auditoria_lista
with (security_invoker = true) as
select a.id, a.quando, a.acao, a.cortesia_id, a.pessoa_nome, a.alteracao,
       private.nome_usuario(a.alterado_por) as alterado_por_nome,
       (a.antes is not null and a.depois is null
        and not exists (select 1 from public.cortesias c where c.id = a.cortesia_id)) as restauravel
from public.auditoria a;

grant select on public.cortesias_lista, public.relatorio_setores, public.auditoria_lista to authenticated;

notify pgrst, 'reload schema';
