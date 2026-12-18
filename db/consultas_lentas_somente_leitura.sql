-- Opcional. Requer pg_stat_statements já habilitado e visível no search_path.
-- Identificadores técnicos sem texto das consultas ou parâmetros.
select queryid::text, calls,round(mean_exec_time::numeric,2) media_ms,
round(max_exec_time::numeric,2) pico_ms,round(total_exec_time::numeric,2) total_ms,
rows,shared_blks_read,temp_blks_written
from pg_stat_statements where dbid=(select oid from pg_database where datname=current_database())
and queryid is not null order by total_exec_time desc limit 20;
