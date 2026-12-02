-- Pesquisa histórica por identificador comercial, sem alterar dados ou ampliar RLS.
begin;
create index if not exists auditoria_registro_ordem_384 on public.auditoria(tabela,registro_id,created_at desc,id desc);
-- Extrai somente referências conhecidas, inclusive de listas de parcelas e snapshots.
create or replace function public.auditoria_referencias_384(_dados jsonb)
returns table(chave text,valor text) language sql immutable security invoker set search_path=public as $$
 with recursive nos(dado) as (
  select coalesce(_dados,'{}'::jsonb)
  union all
  select x.valor from nos n cross join lateral (
   select value valor from jsonb_each(case when jsonb_typeof(n.dado)='object' then n.dado else '{}'::jsonb end)
   union all
   select value from jsonb_array_elements(case when jsonb_typeof(n.dado)='array' then n.dado else '[]'::jsonb end)
  ) x where jsonb_typeof(x.valor) in('object','array')
 )
 select distinct p.key,p.value#>>'{}' from nos n
 cross join lateral jsonb_each(case when jsonb_typeof(n.dado)='object' then n.dado else '{}'::jsonb end) p
 where p.key in('pedido_id','pedido','cliente_id','pessoa_id','conta_receber_id','conta_pagar_id','boleto_id','compra_id')
 and p.value#>>'{}' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
$$;
revoke all on function public.auditoria_referencias_384(jsonb) from public,anon;
grant execute on function public.auditoria_referencias_384(jsonb) to authenticated;
create or replace function public.auditoria_registro_384(_tipo text,_codigo text,_pagina integer default 0,_filtros jsonb default '{}')
returns jsonb language plpgsql stable security invoker set search_path=public as $$
declare resultado jsonb; v_codigo text:=upper(btrim(_codigo));inicio timestamptz;fim timestamptz;
begin
 if auth.uid() is null or not public.usuario_ativo() or not public.can_manage(auth.uid()) then raise exception 'Consulta de auditoria restrita à gestão';end if;
 if _tipo is null or _tipo not in('pedido','cliente','receber','pagar') or v_codigo is null or length(v_codigo) not between 1 and 100 or _pagina is null or _pagina<0 or _pagina>100000 then raise exception 'Informe o tipo de registro e seu número ou código';end if;
 if jsonb_typeof(_filtros) is distinct from 'object' then raise exception 'Filtros inválidos';end if;
 inicio:=(nullif(_filtros->>'de','')::date::text||' 00:00:00 America/Sao_Paulo')::timestamptz;
 fim:=((nullif(_filtros->>'ate','')::date+1)::text||' 00:00:00 America/Sao_Paulo')::timestamptz;
 if inicio is not null and fim is not null and fim<=inicio then raise exception 'Confira as datas do período';end if;
 with recursive
 historico as materialized(select a.* from public.auditoria_consulta_382 a),
 snapshots as (
  select h.tabela,h.registro_id,s.dados from historico h
  cross join lateral(values(h.detalhe),(h.detalhe->'antes'),(h.detalhe->'depois'),(h.detalhe->'anterior'),(h.detalhe->'novo'))s(dados)
  where jsonb_typeof(s.dados)='object'
 ),
 alvos(tabela,id) as (
  select 'pedidos',p.id::text from public.pedidos p where _tipo='pedido' and p.numero::text=v_codigo
  union select 'pessoas',p.id::text from public.pessoas p where _tipo='cliente' and p.is_cliente and upper(btrim(p.codigo))=v_codigo
  union select 'clientes',c.id::text from public.clientes c left join public.pessoas p on p.id=c.pessoa_id
   where _tipo='cliente' and upper(btrim(coalesce(p.codigo,c.codigo)))=v_codigo
  union select 'contas_receber',r.id::text from public.contas_receber r where _tipo='receber' and (upper(btrim(r.documento))=v_codigo or upper(btrim(r.documento)||'/'||r.parcela::text)=v_codigo)
  union select 'contas_pagar',r.id::text from public.contas_pagar r where _tipo='pagar' and (upper(btrim(r.documento))=v_codigo or upper(btrim(r.documento)||'/'||r.parcela::text)=v_codigo)
  union select s.tabela,s.registro_id::text from snapshots s where s.registro_id is not null and (
   (_tipo='pedido' and s.tabela='pedidos' and s.dados->>'numero'=v_codigo)
   or (_tipo='cliente' and s.tabela in('clientes','pessoas') and upper(btrim(s.dados->>'codigo'))=v_codigo and (s.tabela='clientes' or s.dados->>'is_cliente'='true'))
   or (_tipo in('receber','pagar') and s.tabela=case when _tipo='receber' then 'contas_receber' else 'contas_pagar' end
    and (upper(btrim(s.dados->>'documento'))=v_codigo or upper(btrim(s.dados->>'documento')||'/'||(s.dados->>'parcela'))=v_codigo))
  )
 ),
 atuais(tabela,id,dados) as (
  select 'clientes',c.id::text,jsonb_build_object('pessoa_id',c.pessoa_id) from public.clientes c
  union all select 'pedidos',p.id::text,jsonb_build_object('cliente_id',p.cliente_id) from public.pedidos p
  union all select 'pedido_itens',i.id::text,jsonb_build_object('pedido_id',i.pedido_id) from public.pedido_itens i
  union all select 'contas_receber',r.id::text,jsonb_build_object('pedido_id',r.pedido_id,'cliente_id',r.cliente_id) from public.contas_receber r
  union all select 'contas_pagar',r.id::text,jsonb_build_object('compra_id',r.compra_id) from public.contas_pagar r
  union all select 'boletos',b.id::text,jsonb_build_object('pedido_id',b.pedido_id,'cliente_id',b.cliente_id,'conta_receber_id',b.conta_receber_id) from public.boletos b
  union all select 'comissoes',c.id::text,jsonb_build_object('pedido_id',c.pedido_id) from public.comissoes c
  union all select 'movimentos_financeiros',m.id::text,jsonb_build_object('conta_receber_id',m.conta_receber_id,'conta_pagar_id',m.conta_pagar_id) from public.movimentos_financeiros m
 ),
 ligacoes(pai_tabela,pai_id,tabela,id) as (
  select case r.chave when 'pedido' then 'pedidos' when 'pedido_id' then 'pedidos' when 'cliente_id' then 'clientes' when 'pessoa_id' then 'pessoas' when 'conta_receber_id' then 'contas_receber' when 'conta_pagar_id' then 'contas_pagar' when 'boleto_id' then 'boletos' when 'compra_id' then 'compras' end,
   r.valor,d.tabela,d.id
  from (select tabela,id,dados from atuais union all select tabela,registro_id::text,detalhe from historico where registro_id is not null)d
  cross join lateral public.auditoria_referencias_384(d.dados) r
 ),
 trilha(tabela,id) as (
  select tabela,id from alvos
  union
  select l.tabela,l.id from ligacoes l join trilha t on l.pai_tabela=t.tabela and l.pai_id=t.id
 ),
 pagina as (
  select h.id,h.tabela,h.registro_id,h.acao,h.detalhe,h.user_id,h.created_at,h.responsavel
  from historico h where exists(select 1 from trilha t where t.tabela=h.tabela and t.id=h.registro_id::text)
  and (inicio is null or h.created_at>=inicio) and (fim is null or h.created_at<fim)
  and (coalesce(_filtros->>'tabela','')='' or h.tabela=_filtros->>'tabela')
  and (coalesce(_filtros->>'tipo','')='' or h.tipo=_filtros->>'tipo')
  and (coalesce(btrim(_filtros->>'busca'),'')='' or position(lower(btrim(_filtros->>'busca')) in h.busca)>0)
  order by h.created_at desc,h.id desc limit 51 offset (_pagina::bigint*50)
 ), exibidos as(select * from pagina order by created_at desc,id desc limit 50)
 select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at desc,e.id desc) from exibidos e),'[]'::jsonb),
  'proxima',(select count(*)>50 from pagina),'encontrado',exists(select 1 from alvos)) into resultado;
 return resultado;
end $$;
revoke all on function public.auditoria_registro_384(text,text,integer,jsonb) from public,anon;
grant execute on function public.auditoria_registro_384(text,text,integer,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
