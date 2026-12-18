-- Somente leitura. Vínculo pelo título exato do boleto, sem buscar outras parcelas do pedido.
with alvo as (
 select t.id titulo_id,t.documento,t.parcela,t.status financeiro,t.valor,t.valor_pago,t.data_pagamento,
 t.juros,t.multa,t.acrescimo,t.desconto,b.id boleto_id,b.nosso_numero,b.status boleto,b.banco,b.canal,
 b.valor valor_boleto,b.valor_liquidado,b.data_liquidacao,b.retorno->>'situacao' situacao_retorno,
 b.sicredi_liquidacao_api is not null liquidacao_api_gravada,
 f.resultado ultima_automacao,f.erro erro_fila,f.ultima_consulta at time zone 'America/Sao_Paulo' consulta_brasilia
 from public.boletos b join public.contas_receber t on t.id=b.conta_receber_id
 left join public.sicredi_auto_fila_247 f on f.boleto_id=b.id
 where b.nosso_numero='600002360' and b.banco='sicredi' and b.ambiente='producao'
 and t.documento='PED-233' and t.parcela=1
)
select jsonb_build_object('encontrados',count(*),'diagnostico',jsonb_agg(to_jsonb(a)||jsonb_build_object(
 'movimentos',coalesce((select jsonb_agg(jsonb_build_object(
 'registrado_em_brasilia',m.created_at at time zone 'America/Sao_Paulo','usuario_registrado',p.nome,
 'data_financeira',m.data,'origem',m.origem,'tipo',m.tipo,'status',m.status,'valor',m.valor,
 'forma_cadastrada',fp.nome,'banco_caixa',cf.nome,'estorno',m.estorno_de is not null) order by m.created_at)
 from public.movimentos_financeiros m left join public.profiles p on p.id=m.created_by
 left join public.formas_pagamento fp on fp.id=m.forma_pagamento_id
 left join public.contas_financeiras cf on cf.id=m.conta_id
 where m.conta_receber_id=a.titulo_id),'[]'::jsonb),
 'consultas_bancarias',coalesce((select jsonb_agg(jsonb_build_object(
 'origem',h.chave,'situacao',h.situacao,'http',h.http,'quando_brasilia',h.registrado_em at time zone 'America/Sao_Paulo') order by h.registrado_em)
 from public.boleto_acompanhamento_399 h where h.boleto_id=a.boleto_id),'[]'::jsonb),
 'auditoria',coalesce((select jsonb_agg(jsonb_build_object(
 'quando_brasilia',x.created_at at time zone 'America/Sao_Paulo','usuario_registrado',p.nome,
 'tabela',x.tabela,'acao',x.acao,'valor',x.detalhe->>'valor','pago_depois',x.detalhe->>'pago_depois') order by x.created_at)
 from public.auditoria x left join public.profiles p on p.id=x.user_id
 where (x.tabela='contas_receber' and x.registro_id=a.titulo_id)
 or (x.tabela='boletos' and x.registro_id=a.boleto_id and x.acao !~* '^consultar')),'[]'::jsonb)
))) as resultado from alvo a;
