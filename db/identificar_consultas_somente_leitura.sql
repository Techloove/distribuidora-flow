-- Apenas leitura. Não executa o SQL observado nem retorna texto, parâmetros ou nomes de usuários.
-- Execute também após navegar no ERP para comparar chamadas e tempo acumulado.
with objetos as materialized (
 select relname::text nome from pg_class where relnamespace='public'::regnamespace and relkind in ('r','p','v','m')
 union select proname::text from pg_proc where pronamespace='public'::regnamespace
), amostra as materialized (
 select queryid,userid,toplevel,calls,total_exec_time,mean_exec_time,max_exec_time,
 lower(replace(query,'"','')) fonte
 from pg_stat_statements
 where dbid=(select oid from pg_database where datname=current_database())
 and queryid is not null
 order by total_exec_time desc limit 20
)
select now() medicao, a.queryid::text, a.userid::text perfil_id, a.toplevel principal,
 a.calls chamadas,round(a.total_exec_time::numeric,2) total_ms,
 round(a.mean_exec_time::numeric,2) media_ms, round(a.max_exec_time::numeric,2) pico_ms,
 array(select distinct o.nome from regexp_matches(a.fonte,
 '\m(?:public\.\s*|(?:from|join|update|into|call)\s+(?:public\.)?)([a-z_][a-z_0-9]*)\M','g') as m(captura)
 join objetos o on o.nome=m.captura[1] order by o.nome) referencias_public
from amostra a order by a.total_exec_time desc;
