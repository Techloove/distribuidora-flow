-- SOMENTE LEITURA. Não consulta o banco Sicredi, não baixa título e não altera cobrança/tarifa.
-- O retorno salvo pode ser anterior à última consulta que falhou; ausência de dados não comprova falta de pagamento.
with alvo as materialized (
 select b.* from public.boletos b
 where b.banco='sicredi' and b.nosso_numero='600000791'
), dados as (
 select b.*,case when jsonb_typeof(b.retorno->'dadosLiquidacao')='object' then b.retorno->'dadosLiquidacao' end dl
 from alvo b
), valores as (
 select d.*,
 (select jsonb_object_agg(k,case when length(dl->>k)<=20 and dl->>k ~ '^[0-9]+([.][0-9]{1,2})?$' then to_jsonb((dl->>k)::numeric) else 'null'::jsonb end)
  from unnest(array['valor','juros','multa','desconto','abatimento'])k) numeros
 from dados d
)
select jsonb_build_object(
 'observacao','A tarifa não comprova liquidação. A comparação utiliza apenas os dados bancários já salvos; eles podem não ser a última resposta da consulta com erro.',
 'encontrados',(select count(*) from alvo),
 'boletos',(select coalesce(jsonb_agg(jsonb_build_object(
  'id',b.id,'centro_id',b.centro_id,'conta_receber_id',b.conta_receber_id,'documento',b.documento,'parcela',b.parcela,
  'nosso_numero',b.nosso_numero,'canal',b.canal,'ambiente',b.ambiente,'status',b.status,'valor_nominal',b.valor,
  'vencimento',b.vencimento,'data_liquidacao',b.data_liquidacao,'valor_liquidado',b.valor_liquidado,'erro',b.erro,
  'situacao_retornada',coalesce(b.retorno->>'situacao',b.retorno->>'situacaoBoleto'),
  'data_movimento_retornada',b.retorno->>'dataMovimento',
  'tem_dados_liquidacao_salvos',b.dl is not null,
  'dados_liquidacao_salvos',case when b.dl is not null then jsonb_build_object('valor',b.dl->'valor','juros',b.dl->'juros','multa',b.dl->'multa','desconto',b.dl->'desconto','abatimento',b.dl->'abatimento','data',b.dl->'data') end,
  'liquidacao_api_confirmada',to_jsonb(b)->'sicredi_liquidacao_api',
  'comparacao',case when b.dl is not null then jsonb_build_object(
    'recebido_retornado',b.numeros->'valor',
    'esperado_nominal_mais_encargos_menos_descontos',case when not exists(select 1 from unnest(array['juros','multa','desconto','abatimento'])k where b.dl ? k and (b.numeros->k)='null'::jsonb) then round(b.valor+coalesce((b.numeros->>'juros')::numeric,0)+coalesce((b.numeros->>'multa')::numeric,0)-coalesce((b.numeros->>'desconto')::numeric,0)-coalesce((b.numeros->>'abatimento')::numeric,0),2) end,
    'diferenca_recebido_menos_nominal',round((b.numeros->>'valor')::numeric-b.valor,2)) end
 ) order by b.id),'[]'::jsonb) from valores b),
 'titulos',(select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'pedido_id',c.pedido_id,'documento',c.documento,'parcela',c.parcela,'valor',c.valor,'valor_pago',c.valor_pago,'juros',c.juros,'multa',c.multa,'desconto',c.desconto,'acrescimo',c.acrescimo,'status',c.status,'data_pagamento',to_jsonb(c)->'data_pagamento','saldo_atual',round(coalesce(c.valor,0)+coalesce(c.juros,0)+coalesce(c.multa,0)+coalesce(c.acrescimo,0)-coalesce(c.desconto,0)-coalesce(c.valor_pago,0),2)) order by c.id),'[]'::jsonb) from public.contas_receber c where c.id in(select conta_receber_id from alvo)),
 'ciclos_do_pedido',(select coalesce(jsonb_agg(jsonb_build_object(
  'titulo_id',c.id,'pedido_id',c.pedido_id,'documento',c.documento,'parcela',c.parcela,
  'valor_titulo',c.valor,'status_titulo',c.status,'valor_pago',c.valor_pago,
  'boleto_id',b.id,'nosso_numero',b.nosso_numero,'status_boleto',b.status,
  'valor_boleto',b.valor,'vencimento_boleto',b.vencimento,
  'boleto_investigado',coalesce(b.id in(select id from alvo),false),
  'situacao_bancaria_salva',coalesce(b.retorno->>'situacao',b.retorno->>'situacaoBoleto')
 ) order by c.parcela,c.id,b.id),'[]'::jsonb)
 from public.contas_receber c left join public.boletos b on b.conta_receber_id=c.id
 where c.pedido_id in(select pedido_id from public.contas_receber where id in(select conta_receber_id from alvo))),
 'tarifas_api',(select coalesce(jsonb_agg(jsonb_build_object('boleto_id',t.boleto_id,'data_lancamento',t.data_lancamento,'tarifa_total',t.tarifa_total,'outros_debitos',t.outros_debitos,'debitos',t.debitos,'consultado_em',t.consultado_em) order by t.data_lancamento desc),'[]'::jsonb) from public.sicredi_tarifas_api_280 t where t.boleto_id in(select id from alvo)),
 'tarifas_contabilizadas',(select coalesce(jsonb_agg(jsonb_build_object('boleto_id',t.boleto_id,'data',t.data_lancamento,'estado',t.estado,'valor_lancado',t.valor_lancado,'movimento_id',t.movimento_id,'tipo_movimento',m.tipo,'origem_movimento',m.origem,'valor_movimento',m.valor,'situacao_movimento',to_jsonb(m)->'status') order by t.data_lancamento desc),'[]'::jsonb) from public.sicredi_tarifas_financeiro_282 t left join public.movimentos_financeiros m on m.id=t.movimento_id where t.boleto_id in(select id from alvo)),
 'movimentos_do_titulo',(select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'tipo',m.tipo,'origem',m.origem,'valor',m.valor,'data',m.data,'status',to_jsonb(m)->'status') order by m.data desc,m.id),'[]'::jsonb) from public.movimentos_financeiros m where m.conta_receber_id in(select conta_receber_id from alvo)),
 'consulta_automatica',(select coalesce(jsonb_agg(jsonb_build_object('boleto_id',f.boleto_id,'ultima_consulta',f.ultima_consulta,'resultado',f.resultado,'erro',f.erro,'proxima_consulta',f.proxima_consulta,'diagnostico',to_jsonb(f)->'diagnostico_277')),'[]'::jsonb) from public.sicredi_auto_fila_247 f where f.boleto_id in(select id from alvo)),
 'historico_recente',(select coalesce(jsonb_agg(to_jsonb(h) order by h.created_at desc),'[]'::jsonb) from (
 select a.created_at,a.acao,a.tabela,a.detalhe->>'situacao' situacao,a.detalhe->>'valor' valor,a.detalhe->>'data' data,a.detalhe->>'origem' origem
 from public.auditoria a where (a.tabela='boletos' and a.registro_id in(select id from alvo)) or (a.tabela='contas_receber' and a.registro_id in(select conta_receber_id from alvo))
 order by a.created_at desc limit 15)h)
) diagnostico;
