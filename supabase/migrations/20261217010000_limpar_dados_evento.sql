-- =====================================================================
-- "Limpar dados" de um evento arquivado: apaga as cortesias, o histórico
-- delas na auditoria e os dados das pessoas (nome, CPF, telefone) que não
-- têm cortesia em outro evento. O evento e os setores ficam, vazios.
-- Só Admin Master. Rodar UMA vez no SQL Editor (depois do arquivar_evento.sql).
-- =====================================================================
alter table public.eventos add column if not exists limpo_em timestamptz;

drop view if exists public.eventos_status;
create view public.eventos_status
with (security_invoker = true) as
select e.*,
       private.evento_aberto(e.id) as aberto,
       case when e.arquivado then 'Arquivado'
            when private.evento_aberto(e.id) then 'Ativo' else 'Inativo' end as status
from public.eventos e;
grant select on public.eventos_status to authenticated;

create or replace function public.limpar_evento(p_evento_id uuid)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
  v_pessoas uuid[];
  v_total integer;
begin
  if (select auth.uid()) is null or not private.is_master() then
    raise exception 'Só o Admin Master pode limpar os dados de um evento.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.eventos where id = p_evento_id and arquivado) then
    raise exception 'Arquive o evento antes de limpar os dados.' using errcode = 'P0001';
  end if;

  select array_agg(id), array_agg(distinct pessoa_id), count(*) into v_ids, v_pessoas, v_total
  from public.cortesias where evento_id = p_evento_id;

  delete from public.cortesias where evento_id = p_evento_id;
  delete from public.auditoria where cortesia_id = any(coalesce(v_ids, '{}'));
  delete from public.pessoas p
  where p.id = any(coalesce(v_pessoas, '{}'))
    and not exists (select 1 from public.cortesias c where c.pessoa_id = p.id);
  update public.eventos set limpo_em = now() where id = p_evento_id;
  return coalesce(v_total, 0);
end;
$$;
revoke execute on function public.limpar_evento(uuid) from public, anon;
grant execute on function public.limpar_evento(uuid) to authenticated;

notify pgrst, 'reload schema';
