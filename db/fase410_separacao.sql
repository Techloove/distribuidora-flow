-- Após 300. Executar no SQL Editor. Nenhum dado operacional é alterado.
-- Reconstitui a definição das fases 42/248/296/300 e só substitui versões conhecidas.
begin;
set local lock_timeout='3s';
set local search_path=pg_catalog,public;
do $fase$
declare
 base text:=$consulta$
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
       p.observacoes%2$s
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
$consulta$;
 sufixo text; alvo regclass; anterior text; nova text; original text; opcoes text;
begin
 foreach sufixo in array array['','_mod_300'] loop
  alvo:=('public.vw_separacao'||sufixo)::regclass;
  original:=pg_get_viewdef(alvo,false);
  nova:=format(base,sufixo,', p.data_pedido,p.previsao_entrega,p.cliente_id,cli.cidade,pr.unidade,p.modalidade_venda');
  execute 'create temp view nova_410 as '||nova;
  if original<>pg_get_viewdef('pg_temp.nova_410'::regclass,false) then
   anterior:=format($antiga$
    select origem296.*,p296.modalidade_venda from (
     select v.*,p.data_pedido,p.previsao_entrega,p.cliente_id,cli.cidade,pr.unidade
     from (%2$s) v join public.pedidos%1$s p on p.id=v.pedido_id
     left join public.clientes cli on cli.id=p.cliente_id
     join public.produtos pr on pr.id=v.produto_id
    ) origem296 join public.pedidos%1$s p296 on p296.id=origem296.pedido_id
   $antiga$,sufixo,format(base,sufixo,''));
   execute 'create temp view anterior_410 as '||anterior;
   if original<>pg_get_viewdef('pg_temp.anterior_410'::regclass,false) then
    raise exception 'Definição inesperada de %. Operação revertida. Confira as fases 42, 248, 296 e 300.',alvo;
   end if;
   -- Preserva as opções das duas views, incluindo security_invoker e security_barrier.
   select array_to_string(reloptions,',') into opcoes from pg_class where oid=alvo;
   if coalesce(opcoes,'') !~ 'security_invoker=(true|on|1)' then raise exception 'Confira segurança de %',alvo; end if;
   execute format('create or replace view public.%I with (%s) as %s','vw_separacao'||sufixo,opcoes,nova);
   drop view pg_temp.anterior_410;
  end if;
  drop view pg_temp.nova_410;
 end loop;
end $fase$;
notify pgrst,'reload schema';
commit;
