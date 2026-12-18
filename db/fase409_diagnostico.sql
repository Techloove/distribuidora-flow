-- Após a fase 408. Não envia comandos aos bancos nem altera títulos na instalação.
begin;
-- Trava em ordem estável, no mesmo contexto transacional da baixa.
create or replace function public.conferir_saldos_409(_tabela text,_itens jsonb)
returns uuid[] language plpgsql security definer set search_path=pg_catalog,public as $$
declare ids uuid[]; linha record; n integer:=0;
begin
 if not coalesce(public.usuario_ativo() and public.can_finance(auth.uid()),false)
 or _tabela is null or _tabela not in ('contas_receber','contas_pagar') then
 raise exception 'Acesso negado' using errcode='42501'; end if;
 select array_agg(x.id order by x.id) into ids from jsonb_to_recordset(_itens) x(id uuid);
 if coalesce(cardinality(ids),0)=0 or cardinality(ids)<>(select count(distinct i) from unnest(ids) i)
 then raise exception 'Seleção vazia ou repetida'; end if;
 for linha in execute format('select t.status,t.valor_pago,t.valor+t.juros+t.multa+t.acrescimo-t.desconto-t.valor_pago as saldo,
 x.saldo as esperado,x.pago from public.%I t join jsonb_to_recordset($1) x(id uuid,saldo numeric,pago numeric)
 on x.id=t.id where public.usuario_pode_acessar_centro(t.centro_id) order by t.id for update of t',_tabela) using _itens loop
  n:=n+1;
  if linha.status not in ('aberto','parcial') or linha.saldo is distinct from linha.esperado
    or linha.valor_pago is distinct from linha.pago or coalesce(linha.saldo,0)<=0
  then raise exception 'Saldo ou situação alterada. Reabra a baixa e confira os valores.'; end if;
 end loop;
 if n<>cardinality(ids) then raise exception 'Verifique o acesso aos títulos selecionados'; end if;
 return ids;
end $$;

create or replace function public.baixa_conferida_409(_tabela text,_itens jsonb,_dados jsonb,_lote boolean)
returns integer language plpgsql security invoker set search_path=pg_catalog,public as $$
declare ids uuid[]; d record; n integer;
begin
 ids:=public.conferir_saldos_409(_tabela,_itens);
 select * into d from jsonb_to_record(_dados) x(_valor numeric,_data date,_conta_id uuid,_forma_id uuid,_juros numeric,_multa numeric,_desconto numeric);
 if _lote then
  n:=public.baixar_titulos_lote(_tabela,ids,d._data,d._conta_id,d._forma_id);
  if n is distinct from cardinality(ids) then raise exception 'Lote incompleto. Confira a seleção.'; end if;
  return n;
 end if;
 if cardinality(ids)<>1 then raise exception 'Selecione um título'; end if;
 if _tabela='contas_receber' then
  perform public.receber_titulo(ids[1],d._valor,d._data,d._conta_id,d._forma_id,d._juros,d._multa,d._desconto,null::text);
 else
  perform public.pagar_titulo(ids[1],d._valor,d._data,d._conta_id,d._forma_id,d._juros,d._multa,d._desconto,null::text);
 end if;
 return 1;
end $$;

-- Visão administrativa de produção por loja permitida, abrangendo ambas as modalidades.
create or replace function public.diagnostico_409(_centro uuid default null)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
 if not coalesce(public.usuario_ativo() and public.has_role(auth.uid(),'admin'),false)
 or (_centro is not null and not coalesce(public.usuario_pode_acessar_centro(_centro),false))
 then raise exception 'Acesso negado' using errcode='42501'; end if;
 return (
 with lojas as materialized (select id from public.centros where (_centro is null or id=_centro) and public.usuario_pode_acessar_centro(id)),
 base as materialized (
 select b.id,b.banco,b.nosso_numero,b.status,r.status as financeiro,
 case when b.banco='sicredi' then s.erro is not null else coalesce(o.erros,0)>0 end as falha,
 count(*) filter(where b.status='registrado') over(partition by b.conta_receber_id,b.centro_id) as ativos,
 b.conta_receber_id
 from public.boletos b join lojas l on l.id=b.centro_id
 left join public.contas_receber r on r.id=b.conta_receber_id and r.centro_id=b.centro_id
 left join public.sicredi_auto_fila_247 s on s.boleto_id=b.id
 left join public.sicoob_auto_fila_358 o on o.boleto_id=b.id
 where b.ambiente='producao' and b.canal='api' and b.banco in ('sicredi','sicoob') and b.status in ('registrado','liquidado')
 ), pendencias as (
 select boleto_id from public.sicoob_operacoes_316 where estado in ('reservado','enviado','incerto') and created_at<now()-interval '1 hour'
 union select boleto_id from public.sicredi_condicoes_historico_292 where estado in ('solicitado','enviado','incerto') and created_at<now()-interval '1 hour'
 union select boleto_id from public.sicredi_boleto_alteracoes where estado in ('pendente','enviado','incerto') and created_at<now()-interval '1 hour'
 ), tarifas as (
 select boleto_id from public.sicredi_tarifas_financeiro_282 where estado like 'conferir%' or (estado='lancado' and movimento_id is null)
 union select boleto_id from public.sicoob_tarifas_financeiro_355 where estado like 'conferir%' or (estado='lancado' and movimento_id is null)
 ), alertas as (
 select b.id,b.banco,b.nosso_numero,a.motivo from base b left join pendencias p on p.boleto_id=b.id
 left join tarifas f on f.boleto_id=b.id
 cross join lateral (values
 ('Tarifa para conferência',f.boleto_id is not null),
 ('Cobrança registrada com título pago',b.status='registrado' and b.financeiro='pago'),
 ('Liquidação com título em aberto',b.status='liquidado' and b.financeiro in ('aberto','parcial')),
 ('Mais de uma cobrança ativa no título',b.status='registrado' and b.ativos>1 and b.conta_receber_id is not null),
 ('Falha na fila de consulta',b.falha and b.status='registrado'),
 ('Solicitação pendente há mais de uma hora',p.boleto_id is not null)
 ) a(motivo,exibir) where a.exibir
 )
 select jsonb_build_object('hora',now(),'verificados',(select count(*) from base),
 'total',(select count(*) from alertas),'alertas',coalesce((select jsonb_agg(t) from
 (select * from alertas order by motivo,banco,id limit 50)t),'[]'::jsonb),
 'automacoes',(select jsonb_agg(t) from (
 select 'Sicredi' as banco,ativo,ultima_chamada from public.sicredi_auto_config_247
 union all select 'Sicoob',ativo,ultima_chamada from public.sicoob_auto_config_358)t))
 );
end $$;
revoke all on function public.conferir_saldos_409(text,jsonb),public.baixa_conferida_409(text,jsonb,jsonb,boolean),public.diagnostico_409(uuid) from public,anon;
grant execute on function public.conferir_saldos_409(text,jsonb),public.baixa_conferida_409(text,jsonb,jsonb,boolean),public.diagnostico_409(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
