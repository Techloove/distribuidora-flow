-- Executar no SQL Editor administrativo. Não retorna textos SQL, nomes de pessoas ou dados bancários.
-- Compare os resultados em datas diferentes para medir crescimento. Estatísticas são cumulativas.
with tabelas as (
 select relname,pg_total_relation_size(relid) bytes,n_live_tup vivas,n_dead_tup mortas,
 last_autoanalyze,last_autovacuum,seq_scan,idx_scan
 from pg_stat_user_tables where schemaname='public'
 order by bytes desc limit 15
), fases as (
 select f, to_regprocedure(nome) is not null presente from (values
 (406,'public.dashboard_bloco_406(uuid,date,text)'),
 (409,'public.diagnostico_409(uuid)'),
 (409,'public.baixa_conferida_409(text,jsonb,jsonb,boolean)')) v(f,nome)
)
select jsonb_build_object('medicao',now(),'bytes_banco',pg_database_size(current_database()),
 'maiores_tabelas',(select jsonb_agg(t) from tabelas t),
 'rotinas_verificadas',(select jsonb_agg(fases) from fases),
 'esperando_trava',(select count(*) from pg_stat_activity where datname=current_database() and wait_event_type='Lock'),
 'transacoes_acima_1min',(select count(*) from pg_stat_activity where datname=current_database() and now()-xact_start>interval '1 minute'),
 'estatisticas_desde',(select stats_reset from pg_stat_database where datname=current_database()),
 'backup','Verificar última cópia, retenção e teste de restauração no provedor.') as saude;
