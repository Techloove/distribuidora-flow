-- Vendas: a quantidade da forma é a do saldo. A entrada ocupa o primeiro título.
-- Preserva pedidos anteriores, títulos existentes e o fluxo de aprovação da fase 306.
begin;
alter table public.formas_pagamento add column if not exists com_entrada_404 boolean not null default false;
alter table public.pedidos add column if not exists com_entrada_404 boolean not null default false,
 add column if not exists entrada_valor_404 numeric(14,2);
do $$begin
 if not exists(select from pg_constraint where conrelid='public.formas_pagamento'::regclass and conname='limite_entrada_404') then
  alter table public.formas_pagamento add constraint limite_entrada_404 check(not com_entrada_404 or parcelas_padrao between 1 and 35);
 end if;
end$$;

-- NULL significa divisão automática. Distribui centavos excedentes nas primeiras parcelas do saldo.
create or replace function public.valor_parcela_404(total numeric,entrada numeric,qtd int,n int)
returns numeric language plpgsql immutable set search_path=pg_catalog as $$
declare e numeric; restante numeric;
begin
 if qtd is null or qtd not between 2 and 36 or n is null or n not between 1 and qtd then
  raise exception 'Confira a quantidade de parcelas com entrada';end if;
 e:=coalesce(entrada,round(total/qtd,2));
 restante:=round((total-e)*100);
 if total is null or total<=0 or e<=0 or e<>round(e,2) or restante<qtd-1 then
  raise exception 'Informe uma entrada positiva que deixe pelo menos um centavo por parcela do saldo';end if;
 if n=1 then return e;end if;
 return round((trunc(restante/(qtd-1))+case when n-1<=mod(restante,qtd-1) then 1 else 0 end)/100,2);
end $$;
revoke all on function public.valor_parcela_404(numeric,numeric,int,int) from public,anon,authenticated;

create or replace function public.forma_pedido_404() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare f public.formas_pagamento;
begin
 select * into f from public.formas_pagamento where id=new.forma_pagamento_id for share;
 new.com_entrada_404:=coalesce(f.com_entrada_404,false);
 if new.com_entrada_404 then new.parcelas:=f.parcelas_padrao+1;end if;
 if not new.com_entrada_404 or tg_op='INSERT' or old.forma_pagamento_id is distinct from new.forma_pagamento_id then
  new.entrada_valor_404:=null;
 end if;
 return new;
end $$;
revoke all on function public.forma_pedido_404() from public,anon,authenticated;
drop trigger if exists zz_forma_pedido_404 on public.pedidos;
create trigger zz_forma_pedido_404 before insert or update of forma_pagamento_id on public.pedidos
 for each row execute function public.forma_pedido_404();

create or replace function public.salvar_pagamento_404(_pedido_id uuid,_forma_pagamento_id uuid,_frete_valor numeric,
 _desconto_valor numeric,_comissao_percentual numeric,_entrada numeric)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare p public.pedidos; creditos numeric;
begin
 if auth.uid() is null or not has_function_privilege('authenticated','public.atualizar_pedido_comercial(uuid,uuid,numeric,numeric,numeric)','EXECUTE') then
  raise exception 'Sem acesso para salvar o pagamento';end if;
 -- As validações de acesso, loja e edição seguem na rotina comercial instalada.
 perform public.atualizar_pedido_comercial(_pedido_id,_forma_pagamento_id,_frete_valor,_desconto_valor,_comissao_percentual);
 select * into strict p from public.pedidos where id=_pedido_id for update;
 if p.status<>'rascunho' or not p.com_entrada_404 or p.forma_pagamento_id is distinct from _forma_pagamento_id then
  raise exception 'Selecione uma condição com entrada no rascunho';end if;
 if coalesce(p.ciclo_reabertura_289,0)>0 and not coalesce(public.has_role(auth.uid(),'admin'),false) then
  raise exception 'Somente administrador altera a entrada de pedido reaberto';end if;
 if _entrada is not null then
  select coalesce(sum(valor),0) into creditos from public.creditos_clientes_aplicacoes where pedido_id=p.id and status='reservado';
  perform public.valor_parcela_404(p.total_liquido-creditos,_entrada,p.parcelas,1);
 end if;
 update public.pedidos set entrada_valor_404=_entrada where id=p.id;
 insert into public.auditoria(tabela,registro_id,acao,user_id,detalhe) values('pedidos',p.id,'entrada_pedido_404',auth.uid(),
 jsonb_build_object('entrada_anterior',p.entrada_valor_404,'entrada',_entrada,'parcelas_saldo',p.parcelas-1));
end $$;
revoke all on function public.salvar_pagamento_404(uuid,uuid,numeric,numeric,numeric,numeric) from public,anon;
grant execute on function public.salvar_pagamento_404(uuid,uuid,numeric,numeric,numeric,numeric) to authenticated;

do $mig$
declare d text; alvo text;
begin
 d:=pg_get_functiondef('public.vencimento_pedido_227(uuid,integer)'::regprocedure);
 if position('com_entrada_404' in d)=0 then
  alvo:='if coalesce(p.parcelas,1)<>f.parcelas_padrao then';
  if position(alvo in d)=0 or position('return data_aprovacao_306+(primeiro+(_parcela-1)*intervalo);' in d)=0 then
   raise exception 'Confira fases 227 e 306 antes de instalar a entrada';end if;
  d:=replace(d,alvo,'if coalesce(p.parcelas,1)<>f.parcelas_padrao + p.com_entrada_404::integer then');
  execute replace(d,'return data_aprovacao_306+(primeiro+(_parcela-1)*intervalo);',
  'if p.com_entrada_404 and _parcela=1 then return data_aprovacao_306; end if;
   return data_aprovacao_306+(primeiro+(_parcela-1-p.com_entrada_404::integer)*intervalo);');
 end if;
 d:=pg_get_functiondef('public.confirmar_pedido(uuid)'::regprocedure);
 if position('valor_parcela_404' in d)=0 then
  alvo:='saldo := valor_total - credito_total;';
  if position(alvo in d)=0 or position('for n in 1..parcelas loop' in d)=0 or position('public.vencimento_pedido_227(ped.id,n)' in d)=0 then
   raise exception 'Confira o motor de confirmação antes da fase 404';end if;
  d:=replace(d,alvo,alvo||' if ped.com_entrada_404 then perform public.valor_parcela_404(saldo,ped.entrada_valor_404,parcelas,1); end if;');
  execute replace(d,'for n in 1..parcelas loop','for n in 1..parcelas loop
   if ped.com_entrada_404 then valor_parcela:=public.valor_parcela_404(valor_total-credito_total,ped.entrada_valor_404,parcelas,n); end if;');
 end if;
 if to_regprocedure('public.negociar_preco_item_381(uuid,numeric,numeric,numeric,numeric,text)') is not null then
  d:=pg_get_functiondef('public.negociar_preco_item_381(uuid,numeric,numeric,numeric,numeric,text)'::regprocedure);
  if position('valor_parcela_404' in d)=0 then
   alvo:='valor_parcela:=case when posicao=titulos then';
   if position(alvo in d)=0 then raise exception 'Confira a negociação da fase 381';end if;
   execute replace(d,alvo,'valor_parcela:=case when atual.com_entrada_404 then public.valor_parcela_404(atual.total_liquido,atual.entrada_valor_404,titulos,posicao) when posicao=titulos then');
  end if;
 end if;
end $mig$;
notify pgrst,'reload schema';
commit;
