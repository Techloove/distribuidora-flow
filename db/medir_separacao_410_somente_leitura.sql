-- Execute após instalar a fase 410 e repita após usar Separação e Pendências.
-- Compare apenas pares de mesmo identificador/perfil, sem reset das estatísticas.
-- Média no intervalo = diferença de total_ms dividida pela diferença positiva de chamadas.
select now() medicao,queryid::text,userid::text perfil_id,toplevel principal,
 calls chamadas,round(total_exec_time::numeric,2) total_ms,
 round(mean_exec_time::numeric,2) media_historica_ms,
 case when query ilike '%vw_separacao_mod_300%' then 'modalidade' else 'geral' end origem
from pg_stat_statements
where dbid=(select oid from pg_database where datname=current_database())
 and queryid is not null and query ~* '\mvw_separacao(_mod_300)?\M'
 and query !~* 'pg_stat_statements|create (or replace )?view'
order by total_exec_time desc;
