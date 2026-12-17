-- =====================================================================
-- Comparação entre eventos (inclui arquivados e eventos com dados limpos).
-- O "Limpar dados" passa a guardar um resumo só com números (sem nomes/CPF).
-- Rodar UMA vez no SQL Editor (depois do limpar_dados_evento.sql).
-- =====================================================================
alter table public.eventos add column if not exists resumo jsonb;

-- Números do evento: total, conferidos e por setor (cortesias ativas)
create or replace function private.resumo_evento(p_evento uuid)
returns jsonb
language sql stable
set search_path = ''
as $$
  select jsonb_build_object(
    'total', count(*),
    'conferidos', count(*) filter (where c.conferido),
    'setores', coalesce((
      select jsonb_agg(jsonb_build_object('setor', x.setor, 'total', x.total, 'conferidos', x.conferidos) order by x.setor)
      from (select s.nome as setor, count(*) as total, count(*) filter (where c2.conferido) as conferidos
            from public.cortesias c2 join public.setores s on s.id = c2.setor_id
            where c2.evento_id = p_evento and c2.ativa group by s.nome) x
    ), '[]'::jsonb)
  )
  from public.cortesias c
  where c.evento_id = p_evento and c.ativa;
$$;
grant execute on function private.resumo_evento(uuid) to authenticated;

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

  -- guarda os números antes de apagar, para a comparação entre eventos
  update public.eventos set resumo = private.resumo_evento(p_evento_id) where id = p_evento_id;
  delete from public.cortesias where evento_id = p_evento_id;
  delete from public.auditoria where cortesia_id = any(coalesce(v_ids, '{}'));
  delete from public.pessoas p
  where p.id = any(coalesce(v_pessoas, '{}'))
    and not exists (select 1 from public.cortesias c where c.pessoa_id = p.id);
  update public.eventos set limpo_em = now() where id = p_evento_id;
  return coalesce(v_total, 0);
end;
$$;

drop view if exists public.eventos_status;
create view public.eventos_status
with (security_invoker = true) as
select e.*,
       private.evento_aberto(e.id) as aberto,
       case when e.arquivado then 'Arquivado'
            when private.evento_aberto(e.id) then 'Ativo' else 'Inativo' end as status
from public.eventos e;
grant select on public.eventos_status to authenticated;

-- Comparativo por evento: números ao vivo; se os dados foram limpos, o resumo guardado
create or replace view public.comparativo_eventos
with (security_invoker = true) as
select e.id, e.nome, e.data_evento, e.arquivado, e.limpo_em,
       case when e.limpo_em is not null then coalesce((e.resumo->>'total')::int, 0)
            else (select count(*) from public.cortesias c where c.evento_id = e.id and c.ativa)::int end as total,
       case when e.limpo_em is not null then coalesce((e.resumo->>'conferidos')::int, 0)
            else (select count(*) from public.cortesias c where c.evento_id = e.id and c.ativa and c.conferido)::int end as conferidos,
       case when e.limpo_em is not null then coalesce(e.resumo->'setores', '[]'::jsonb)
            else private.resumo_evento(e.id)->'setores' end as setores
from public.eventos e;
grant select on public.comparativo_eventos to authenticated;

notify pgrst, 'reload schema';
