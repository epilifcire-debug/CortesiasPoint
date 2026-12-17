-- =====================================================================
-- Arquivar evento (some de listas, filtros e relatório; dá para desarquivar)
-- e apagar evento de vez com os dados das pessoas (só Admin Master).
-- Rodar UMA vez no SQL Editor.
-- =====================================================================
alter table public.eventos
  add column if not exists arquivado boolean not null default false,
  add column if not exists arquivado_em timestamptz;

-- Evento arquivado não aceita cadastro nem conferência de usuário comum
create or replace function private.evento_aberto(p_evento uuid)
returns boolean
language sql stable
set search_path = ''
as $$
  select exists (
    select 1 from public.eventos e
    where e.id = p_evento
      and e.ativo
      and not e.arquivado
      and e.data_evento >= (now() at time zone 'America/Sao_Paulo')::date
  );
$$;

-- a view usa e.*: recria para incluir "arquivado"
drop view if exists public.eventos_status;
create view public.eventos_status
with (security_invoker = true) as
select e.*,
       private.evento_aberto(e.id) as aberto,
       case when e.arquivado then 'Arquivado'
            when private.evento_aberto(e.id) then 'Ativo' else 'Inativo' end as status
from public.eventos e;
grant select on public.eventos_status to authenticated;

-- Apaga o evento e tudo dele: cortesias, histórico da auditoria, setores e
-- as pessoas que não têm cortesia em outro evento. Só Admin Master e só arquivado.
create or replace function public.apagar_evento(p_evento_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
  v_pessoas uuid[];
begin
  if (select auth.uid()) is null or not private.is_master() then
    raise exception 'Só o Admin Master pode apagar um evento de vez.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.eventos where id = p_evento_id and arquivado) then
    raise exception 'Arquive o evento antes de apagar.' using errcode = 'P0001';
  end if;

  select array_agg(id), array_agg(distinct pessoa_id) into v_ids, v_pessoas
  from public.cortesias where evento_id = p_evento_id;

  delete from public.cortesias where evento_id = p_evento_id;
  delete from public.auditoria where cortesia_id = any(coalesce(v_ids, '{}'));
  delete from public.pessoas p
  where p.id = any(coalesce(v_pessoas, '{}'))
    and not exists (select 1 from public.cortesias c where c.pessoa_id = p.id);
  delete from public.setores where evento_id = p_evento_id;
  delete from public.eventos where id = p_evento_id;
end;
$$;
revoke execute on function public.apagar_evento(uuid) from public, anon;
grant execute on function public.apagar_evento(uuid) to authenticated;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------
-- Para arquivar a Confraternização agora (confira o nome antes):
--   select id, nome, data_evento from public.eventos where nome ilike '%confratern%';
--   update public.eventos set arquivado = true, arquivado_em = now() where nome ilike '%confratern%';
-- ---------------------------------------------------------------------
