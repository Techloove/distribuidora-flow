-- Função de validação do ERP instalada em 02/12/2026, sem dados de usuários.
CREATE OR REPLACE FUNCTION public.validar_pedido(_pedido_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  ped record; cli record;
  res jsonb := '[]'::jsonb;
  vencidos numeric(14,2); aberto numeric(14,2);
  margem numeric(14,4); custo numeric(14,4);
  margem_min numeric := coalesce((select valor::numeric from public.parametros_da_loja_243((select centro_id from public.pedidos where id=_pedido_id)) where chave = 'margem_minima'), 10);
  desc_max numeric := coalesce((select valor::numeric from public.parametros_da_loja_243((select centro_id from public.pedidos where id=_pedido_id)) where chave = 'desconto_maximo'), 15);
  regra_limite boolean := coalesce((select valor from public.parametros_da_loja_243((select centro_id from public.pedidos where id=_pedido_id)) where chave = 'aprovacao_limite_credito'), 'true') = 'true';
  regra_vencidos boolean := coalesce((select valor from public.parametros_da_loja_243((select centro_id from public.pedidos where id=_pedido_id)) where chave = 'aprovacao_titulos_vencidos'), 'true') = 'true';
  regra_util boolean := coalesce((select valor from public.parametros_da_loja_243((select centro_id from public.pedidos where id=_pedido_id)) where chave = 'vencimento_fim_semana_feriado'), 'true') = 'true';
  tolerancia int := coalesce((select nullif(valor,'')::int from public.parametros_da_loja_243((select centro_id from public.pedidos where id=_pedido_id)) where chave = 'tolerancia_dias_vencidos'), 0);
  item record;
BEGIN
 -- margem_209
 if not public.usuario_ativo() or not exists(select 1 from public.pedidos where id=_pedido_id and public.usuario_pode_acessar_centro(centro_id)) or (public.escopo_representante() and not public.documento_na_minha_carteira('pedidos',_pedido_id)) then raise exception 'Pedido sem acesso'; end if;
 -- carteira_rpc_206

 if public.escopo_representante() and _pedido_id is not null and not public.documento_na_minha_carteira('pedidos',_pedido_id) then raise exception 'Documento fora da sua carteira de representante'; end if;

  select * into ped from public.pedidos where id = _pedido_id;
  if ped is null then return res; end if;
  select * into cli from public.clientes where id = ped.cliente_id;

  select coalesce(sum(valor - coalesce(valor_pago,0)), 0) into vencidos
    from public.contas_receber_efetivas_internas_299
   where cliente_id = ped.cliente_id and status not in ('pago','cancelado')
     and (case when regra_util then public.vencimento_util(vencimento) else vencimento end) + tolerancia < current_date;
  select coalesce(sum(valor - coalesce(valor_pago,0)), 0) into aberto
    from public.contas_receber_efetivas_internas_299
   where cliente_id = ped.cliente_id and status not in ('pago','cancelado');

  if cli.status = 'bloqueado' then
    res := res || jsonb_build_object('nivel','bloqueio','mensagem',(case when exists(select 1 from public.pessoas cadastro_cliente_334 where cadastro_cliente_334.id=cli.pessoa_id and cadastro_cliente_334.credito_pendente) then 'Aguardando aprovação de cadastro do cliente pelo administrador' else 'Cliente bloqueado no cadastro' end));
  end if;
  if regra_vencidos and vencidos > 0 then
    res := res || jsonb_build_object('nivel','bloqueio',
      'mensagem','Cliente possui ' || to_char(vencidos,'FM999999990.00') || ' em títulos vencidos');
  end if;
  if regra_limite and coalesce(cli.limite_credito,0) > 0 and ((aberto + case when exists (select 1 from public.contas_receber_efetivas_internas_299 cr291 where cr291.pedido_id=ped.id and cr291.cliente_id=ped.cliente_id and cr291.ciclo_pedido_289=ped.ciclo_reabertura_289 and cr291.status<>'cancelado') then 0 else ped.total_liquido end)) > cli.limite_credito then
    res := res || jsonb_build_object('nivel','bloqueio',
      'mensagem','Limite de crédito excedido (limite ' || to_char(cli.limite_credito,'FM999999990.00')
        || ', exposição ' || to_char((aberto + case when exists (select 1 from public.contas_receber_efetivas_internas_299 cr291 where cr291.pedido_id=ped.id and cr291.cliente_id=ped.cliente_id and cr291.ciclo_pedido_289=ped.ciclo_reabertura_289 and cr291.status<>'cancelado') then 0 else ped.total_liquido end),'FM999999990.00') || ')');
  end if;
  if ped.forma_pagamento_id is null then
    res := res || jsonb_build_object('nivel','alerta','mensagem','Forma de pagamento não informada');
  end if;
  if ped.centro_id is null then
    res := res || jsonb_build_object('nivel','alerta','mensagem','Centro de custo não informado');
  end if;

  for item in
    select pi.quantidade, pi.preco_unitario, pi.desconto_percentual,
           p.descricao, p.estoque_atual, case when ped.modalidade_venda='intermediacao' then pi.custo_unitario_base else p.custo_medio end as custo_medio, p.margem_minima
      from public.pedido_itens pi join public.produtos p on p.id = pi.produto_id
     where pi.pedido_id = _pedido_id
  loop
    if ped.modalidade_venda<>'intermediacao' and item.quantidade > coalesce(item.estoque_atual,0) then
      res := res || jsonb_build_object('nivel','alerta',
        'mensagem','Estoque insuficiente de ' || item.descricao ||
          ' (disponível ' || to_char(coalesce(item.estoque_atual,0),'FM999999990.###') || ')');
    end if;
    custo := coalesce(item.custo_medio, 0);
    /* minimo_intermediacao_298 */ if ped.modalidade_venda<>'intermediacao' and custo > 0 and item.preco_unitario > 0 then
      margem := round(((item.preco_unitario * (1 - coalesce(item.desconto_percentual,0)/100) / custo) - 1) * 100, 2);
      if margem < greatest(coalesce(item.margem_minima,0), margem_min) then
        res := res || jsonb_build_object('nivel','bloqueio',
          'mensagem','Margem de ' || item.descricao || ' abaixo do mínimo (' || margem || '%)');
      end if;
    end if;
    if coalesce(item.desconto_percentual,0) > desc_max then
      res := res || jsonb_build_object('nivel','bloqueio',
        'mensagem','Desconto de ' || item.descricao || ' acima do máximo permitido (' || desc_max || '%)');
    end if;
  end loop;
  if ped.modalidade_venda<>'intermediacao' and public.margem_inadequada_215(_pedido_id) then
 res := res || jsonb_build_object('nivel','bloqueio','mensagem','Margem de contribuição abaixo do mínimo ou produto sem custo: requer aprovação');
 end if;
 
  -- catalogo_loja_244
  if exists(select 1 from public.pedido_itens i join public.pedidos p on p.id=i.pedido_id left join public.loja_produtos l on l.centro_id=p.centro_id and l.produto_id=i.produto_id where p.id=_pedido_id and (l.disponivel is distinct from true or not public.produto_categoria_loja_246(p.centro_id,i.produto_id))) then
   res:=res||jsonb_build_object('nivel','bloqueio','mensagem','Pedido contém produto indisponível nesta loja');
  end if;
  if exists(select 1 from public.pedido_itens i join public.pedidos p on p.id=i.pedido_id join public.loja_produtos l on l.centro_id=p.centro_id and l.produto_id=i.produto_id where p.id=_pedido_id and l.desconto_maximo is not null and coalesce(i.desconto_percentual,0)>l.desconto_maximo) then
   res:=res||jsonb_build_object('nivel','bloqueio','mensagem','Desconto de produto acima do máximo configurado para esta loja');
  end if;
  return res;
end $function$
;
