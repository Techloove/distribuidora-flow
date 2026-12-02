-- Mantém a validação original e registra dispensas específicas em vez de apagar os avisos.
begin;
create or replace function public.permissao_bloqueio_389(_mensagem text) returns text
language sql immutable security invoker set search_path=public as $$select case
 when _mensagem like 'Limite de crédito excedido (%' then 'pedidos_dispensar_limite'
 when _mensagem like 'Cliente possui % em títulos vencidos' then 'pedidos_dispensar_vencidos'
 when _mensagem like 'Desconto de % acima do máximo permitido (%' or _mensagem='Desconto de produto acima do máximo configurado para esta loja' then 'pedidos_dispensar_desconto'
 when _mensagem like 'Margem de % abaixo do mínimo (%' or _mensagem='Margem de contribuição abaixo do mínimo ou produto sem custo: requer aprovação' then 'pedidos_dispensar_margem'
 else null end$$;
revoke all on function public.permissao_bloqueio_389(text) from public,anon;
grant execute on function public.permissao_bloqueio_389(text) to authenticated;
do $$declare d text;begin
 if to_regprocedure('public.validar_pedido_base_389(uuid)') is null then
  select pg_get_functiondef('public.validar_pedido(uuid)'::regprocedure) into d;
  execute replace(d,'FUNCTION public.validar_pedido(','FUNCTION public.validar_pedido_base_389(');
 end if;
end $$;
revoke all on function public.validar_pedido_base_389(uuid) from public,anon,authenticated,service_role;
create or replace function public.validar_pedido(_pedido_id uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare res jsonb:='[]';v jsonb;acao text;limite numeric;
begin
 for v in select value from jsonb_array_elements(public.validar_pedido_base_389(_pedido_id)) loop
  acao:=public.permissao_bloqueio_389(v->>'mensagem');
  if v->>'nivel'='bloqueio' and acao is not null and not public.can_manage(auth.uid()) and public.pode_rotina(acao) then
   v:=v||jsonb_build_object('nivel','alerta','dispensado',true,'permissao',acao,'observacao','Liberação específica do papel ou do usuário; demais bloqueios permanecem.');
  end if;
  res:=res||jsonb_build_array(v);
 end loop;
 select c.limite_credito into limite from public.pedidos p join public.clientes c on c.id=p.cliente_id where p.id=_pedido_id;
 if not public.can_manage(auth.uid()) and coalesce(limite,0)<=0 and not public.pode_rotina('pedidos_sem_limite') then
  res:=res||jsonb_build_array(jsonb_build_object('nivel','bloqueio','codigo','sem_limite_cadastrado','mensagem','Cliente sem limite de crédito cadastrado: requer aprovação'));
 end if;
 return res;
end $$;
create or replace function public.exigir_estoque_representante_333(_pedido uuid,_acao text) returns void
language plpgsql security definer set search_path=public as $$begin
 if not public.escopo_representante() then return;end if;
 if _acao in('aprovado','recusado') then
  if _acao='aprovado' and public.contexto_aprovacao_orcamento_241(_pedido) and public.pode_rotina('pedidos_aprovacao_automatica') then
   if exists(select 1 from public.alertas_estoque_pedido_332(_pedido) where insuficiente) and not public.pode_rotina('pedidos_dispensar_estoque') then raise exception 'Estoque insuficiente. Envie para aprovação comercial';end if;
   return;
  end if;
  raise exception 'A aprovação manual deste pedido depende da gestão';
 end if;
 if _acao in('confirmado','separacao') and not public.pode_rotina('pedidos_dispensar_estoque') and exists(select 1 from public.alertas_estoque_pedido_332(_pedido) where insuficiente) then raise exception 'Estoque insuficiente. Envie para aprovação comercial';end if;
end $$;
revoke all on function public.exigir_estoque_representante_333(uuid,text) from public,anon,authenticated,service_role;
-- Permissões de criação/edição/confirmação: concessão inicial conserva o comportamento anterior.
do $$declare r record;d text;assinatura regprocedure;begin
 for r in select * from(values
 ('criar_pedido_rascunho(uuid,uuid,uuid,uuid,date,text,uuid,date)','pedidos_criar'),
 ('criar_orcamento_base_240(uuid,uuid,uuid,uuid,date,text,uuid,date)','pedidos_criar'),
 ('adicionar_item_pedido(uuid,uuid,numeric,numeric,numeric)','pedidos_itens_editar'),
 ('atualizar_item_pedido(uuid,numeric,numeric,numeric)','pedidos_itens_editar'),
 ('remover_item_pedido(uuid)','pedidos_itens_editar'),
 ('confirmar_pedido(uuid)','pedidos_confirmar')
 )x(assinatura,acao) loop
  assinatura:=to_regprocedure('public.'||r.assinatura);if assinatura is null then raise exception 'Rotina ausente: %',r.assinatura;end if;
  select pg_get_functiondef(assinatura) into d;
  if position('-- permissao_389' in d)=0 then execute regexp_replace(d,'\mBEGIN\M',format(E'BEGIN\n -- permissao_389\n if not public.pode_rotina(%L) then raise exception ''Operação bloqueada nas permissões do usuário'';end if;\n',r.acao),'i');end if;
 end loop;
 -- Registra os motivos dispensados na confirmação, preservando a validação no motor original.
 select pg_get_functiondef('public.confirmar_pedido(uuid)'::regprocedure) into d;
 if position('-- dispensas_auditoria_389' in d)=0 then
  if position('perform public.recalcular_pedido(_pedido_id);' in d)=0 then raise exception 'Revisar a confirmação antes de instalar a auditoria de dispensas';end if;
  execute replace(d,'perform public.recalcular_pedido(_pedido_id);',$nova$perform public.recalcular_pedido(_pedido_id);
 -- dispensas_auditoria_389
 if exists(select 1 from jsonb_array_elements(public.validar_pedido(_pedido_id)) v where v->>'dispensado'='true') then
 insert into public.auditoria(tabela,registro_id,acao,user_id,detalhe) values('pedidos',_pedido_id,'venda_com_liberacao_especifica_389',auth.uid(),jsonb_build_object('liberacoes',(select jsonb_agg(v) from jsonb_array_elements(public.validar_pedido(_pedido_id)) v where v->>'dispensado'='true')));
 end if;
$nova$);
 end if;
end $$;
-- Aceite comercial continua possível quando a aprovação automática não foi concedida.
do $$declare d text;alvo text:='validacoes:=public.validar_pedido(_pedido);';begin
 select pg_get_functiondef('public.decidir_orcamento_236(uuid,text,text)'::regprocedure) into d;
 if position('-- regra_aprovacao_automatica_389' in d)=0 then
  if position(alvo in d)=0 then raise exception 'Revisar o aceite antes de configurar aprovação automática';end if;
  execute replace(d,alvo,alvo||E'\n -- regra_aprovacao_automatica_389\n if public.escopo_representante() and not public.pode_rotina(''pedidos_aprovacao_automatica'') then validacoes:=validacoes||jsonb_build_array(jsonb_build_object(''nivel'',''bloqueio'',''mensagem'',''Aprovação automática não liberada para este usuário; aguarda decisão da gestão''));end if;');
 end if;
end $$;
notify pgrst,'reload schema';
commit;
