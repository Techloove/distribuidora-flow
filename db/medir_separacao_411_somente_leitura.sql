-- Após abrir Separação e Central de Pendências, mede somente as novas rotinas.
-- Sem textos das consultas, dados operacionais ou reinicialização de contadores.
with chamadas as (
 select case when query ilike '%separacao_lista_411%' then 'Separação' else 'Pendências' end rotina,
 case when query ilike '%411_mod_300%' then 'Por modalidade' else 'Geral' end escopo,
 calls,total_exec_time,max_exec_time
 from pg_stat_statements where dbid=(select oid from pg_database where datname=current_database())
 and toplevel and queryid is not null
 and query ~* '\mseparacao_(lista|pendencias)_411(_mod_300)?\M'
 and query !~* 'pg_stat_statements|create (or replace )?function|grant execute|revoke all'
)
select now() medicao,rotina,escopo,sum(calls) execucoes,
 round(sum(total_exec_time)::numeric/nullif(sum(calls),0),2) media_ms,
 round(max(max_exec_time)::numeric,2) pico_ms,
 round(sum(total_exec_time)::numeric,2) total_ms
from chamadas group by rotina,escopo order by rotina,escopo;
