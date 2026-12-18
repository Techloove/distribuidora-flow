-- Requer a fase 410. Consultas sob as permissões do usuário. Sem gravações operacionais.
begin;
set local search_path=pg_catalog,public;
set local lock_timeout='3s';
do $fase$
declare sufixo text; alvo regclass;
begin
 foreach sufixo in array array['','_mod_300'] loop
  alvo:=('public.vw_separacao'||sufixo)::regclass;
  execute format($modelo$create temp view modelo_411 as
select p.id as pedido_id, p.numero, p.status, p.centro_id, c.nome as centro,
       cli.razao_social as cliente, p.onda_id, p.rota_id,
       rep.nome as representante,
       pi.id as item_id,
       pr.id as produto_id, pr.codigo as produto_codigo, pr.descricao as produto,
       pi.quantidade as quantidade, pi.quantidade_separada, pi.divergencia_acao, pi.divergencia_obs,
       pi.conferido, pr.estoque_atual,
       r.nome as rota, r.sequencia as rota_sequencia,
       cli.sequencia_entrega as sequencia_entrega,
       e.numero as romaneio_numero, e.status as expedicao_status,
       s.status as separacao_status, s.separador_id, s.conferente_id,
       s.separada_em, s.conferida_em,
       p.observacoes, p.data_pedido,p.previsao_entrega,p.cliente_id,cli.cidade,pr.unidade,p.modalidade_venda
  from public.pedidos%1$s p
  join public.pedido_itens%1$s pi on pi.pedido_id = p.id
  join public.produtos pr on pr.id = pi.produto_id
  left join public.clientes cli on cli.id = p.cliente_id
  left join public.centros c on c.id = p.centro_id
  left join public.rotas r on r.id = p.rota_id
  left join public.representantes rep on rep.id = p.representante_id
  left join public.expedicoes%1$s e on e.pedido_id = p.id
  left join public.pedido_separacoes%1$s s on s.pedido_id = p.id
 where p.status in ('aprovado','confirmado','separacao','separado','conferido','faturado','nf_emitida','em_carga','em_rota')
$modelo$,sufixo);
  if pg_get_viewdef(alvo,false)<>pg_get_viewdef('pg_temp.modelo_411'::regclass,false) then
    raise exception 'Definição inesperada de %. Confira a fase 410.',alvo;
  end if;
  drop view pg_temp.modelo_411;
  execute format($ddl$
  create or replace function public.separacao_lista_411%1$s(_centro uuid)
  returns jsonb language sql stable security invoker set search_path=pg_catalog,public as $sql$
  with cabecalhos as materialized (
   select p.id pedido_id,p.numero,p.status,p.centro_id,c.nome centro,cli.razao_social cliente,
    p.onda_id,p.rota_id,rep.nome representante,r.nome rota,r.sequencia rota_sequencia,
    cli.sequencia_entrega,e.numero romaneio_numero,e.status expedicao_status,
    s.status separacao_status,s.separador_id,s.conferente_id,s.separada_em,s.conferida_em,
    p.observacoes,p.data_pedido,p.previsao_entrega,p.cliente_id,cli.cidade,p.modalidade_venda
   from public.pedidos%1$s p
   left join public.clientes cli on cli.id=p.cliente_id
   left join public.centros c on c.id=p.centro_id
   left join public.rotas r on r.id=p.rota_id
   left join public.representantes rep on rep.id=p.representante_id
   left join public.expedicoes%1$s e on e.pedido_id=p.id
   left join public.pedido_separacoes%1$s s on s.pedido_id=p.id
   where (_centro is null or p.centro_id=_centro)
   and p.status in ('aprovado','confirmado','separacao','separado','conferido','faturado','nf_emitida','em_carga','em_rota')
  )
  select coalesce(jsonb_agg(to_jsonb(h)||jsonb_build_object('itens',d.itens) order by h.numero,h.pedido_id),'[]'::jsonb)
  from cabecalhos h cross join lateral (
   select jsonb_agg(to_jsonb(i) order by i.item_id) itens from (
    select pi.id item_id,pr.id produto_id,pr.codigo produto_codigo,pr.descricao produto,
     pi.quantidade,pi.quantidade_separada,pi.divergencia_acao,pi.divergencia_obs,pi.conferido,
     pr.estoque_atual,pr.unidade
    from public.pedido_itens%1$s pi join public.produtos pr on pr.id=pi.produto_id
    where pi.pedido_id=h.pedido_id
   ) i
  ) d where d.itens is not null
  $sql$;
  $ddl$,sufixo);

  -- Mesma unidade de contagem da view (linhas de itens, inclusive expedições).
  execute format($ddl$
  create or replace function public.separacao_pendencias_411%1$s(_centro uuid)
  returns jsonb language sql stable security invoker set search_path=pg_catalog,public as $sql$
  with divergentes as materialized (
    select pedido_id from public.pedido_separacoes%1$s where status='divergente'
  ), lista as materialized (
    select p.id pedido_id,p.numero,p.centro_id,i.item_id,i.divergencia_obs
    from divergentes s
    join public.pedidos%1$s p on p.id=s.pedido_id
    left join public.expedicoes%1$s e on e.pedido_id=p.id
    cross join lateral (
      select pi.id item_id,pi.divergencia_obs
      from public.pedido_itens%1$s pi join public.produtos pr on pr.id=pi.produto_id
      where pi.pedido_id=p.id offset 0
    ) i
    where (_centro is null or p.centro_id=_centro)
    and p.status in ('aprovado','confirmado','separacao','separado','conferido','faturado','nf_emitida','em_carga','em_rota')
  )
  select jsonb_build_object('total',(select count(*) from lista),'itens',
    coalesce((select jsonb_agg(a) from (select * from lista order by numero,pedido_id,item_id limit 40)a),'[]'::jsonb))
  $sql$;
  $ddl$,sufixo);
  execute format('revoke all on function public.separacao_lista_411%1$s(uuid),public.separacao_pendencias_411%1$s(uuid) from public,anon',sufixo);
  execute format('grant execute on function public.separacao_lista_411%1$s(uuid),public.separacao_pendencias_411%1$s(uuid) to authenticated',sufixo);
 end loop;
end $fase$;
notify pgrst,'reload schema';
commit;
