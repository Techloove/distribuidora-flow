-- Execute no Editor SQL do Supabase e navegue no ERP em outra aba por 20 segundos.
-- Uma instrução de leitura. Não limpa estatísticas nem retorna SQL, parâmetros ou usuários.
-- O intervalo considera consultas concluídas, inclusive rotinas automáticas.
-- A dependência entre as etapas força duas leituras distintas. A primeira dispensa o texto SQL.
-- Uma consulta nova entra com base zero. Descartes e resets invalidam a comparação.
with inicio as materialized (
  select clock_timestamp() instante, stats_reset, dealloc from pg_stat_statements_info
), antes as materialized (
  select s.userid,s.queryid,s.calls,s.total_exec_time
  from inicio i cross join lateral pg_stat_statements(i.instante is null) s
  where s.dbid=(select oid from pg_database where datname=current_database())
    and s.toplevel and s.queryid is not null
), espera as materialized (
  select a.n,pg_sleep(20) from (select count(*) n from antes) a where a.n>=0
), depois as materialized (
  select s.userid,s.queryid,s.calls,s.total_exec_time,lower(replace(s.query,'"','')) fonte
  from espera e cross join lateral pg_stat_statements(e.n>=0) s
  where s.dbid=(select oid from pg_database where datname=current_database())
    and s.toplevel and s.queryid is not null
), fim as materialized (
  select clock_timestamp() instante, f.stats_reset,f.dealloc
  from pg_stat_statements_info f offset (select count(*) * 0 from depois)
), delta as (
  select d.queryid,d.fonte,d.calls-coalesce(a.calls,0) chamadas,
         d.total_exec_time-coalesce(a.total_exec_time,0) tempo
  from depois d left join antes a using(userid,queryid)
  where d.calls>coalesce(a.calls,0) and d.total_exec_time>=coalesce(a.total_exec_time,0)
    and d.fonte not like '%pg_stat_statements%'
), maiores as (
  select queryid,min(fonte) fonte,sum(chamadas) chamadas,sum(tempo) tempo
  from delta group by queryid order by sum(tempo) desc limit 20
), objetos as (
  select relname::text nome from pg_class where relnamespace='public'::regnamespace
  union select proname::text from pg_proc where pronamespace='public'::regnamespace
), resumo as (
  select m.queryid::text consulta,m.chamadas,round(m.tempo::numeric,2) total_ms,
    round(m.tempo::numeric/m.chamadas,2) media_ms,
    array(select distinct o.nome from regexp_matches(m.fonte,
    '\m(?:public\.\s*|(?:from|join|update|into|call)\s+(?:public\.)?)([a-z_][a-z_0-9]*)\M','g') as r(partes)
    join objetos o on o.nome=r.partes[1] order by o.nome) rotinas
  from maiores m
)
select i.instante inicio,f.instante fim,
  case when (i.stats_reset,i.dealloc) is distinct from (f.stats_reset,f.dealloc)
       then 'Estatísticas reiniciadas ou descartadas. Repita a medição.'
       else 'Amostra das consultas concluídas no intervalo' end situacao,
  case when (i.stats_reset,i.dealloc) is not distinct from (f.stats_reset,f.dealloc)
       then coalesce((select jsonb_agg(r order by total_ms desc) from resumo r),'[]'::jsonb) end consultas
from inicio i cross join fim f;
