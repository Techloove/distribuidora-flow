-- Aplicar após fase385. Corrige somente o orçamento220 conferido no diagnóstico.
begin;
do $$ declare p public.pedidos;begin
 select * into p from public.pedidos where id='00f21fe7-b6cc-4cf0-8e64-1894f9744c41' for update;
 if p.id is null or p.numero<>220 or p.cliente_id is distinct from 'd578dcec-68e4-4832-ae98-eddba514d70f'::uuid then raise exception 'Documento220 diferente do diagnóstico; nenhuma correção aplicada';end if;
 perform public.corrigir_representante_orcamento_385(p.id,'206d5874-25fb-447f-ba94-e7d7f8f95d2e','92585c89-d6d4-4847-be4f-6760686b8fdc');
end $$;
select p.numero,p.tipo_documento,p.status,r.nome representante,p.total_liquido,p.comissao_percentual,p.comissao_valor
from public.pedidos p join public.representantes r on r.id=p.representante_id where p.id='00f21fe7-b6cc-4cf0-8e64-1894f9744c41';
commit;
