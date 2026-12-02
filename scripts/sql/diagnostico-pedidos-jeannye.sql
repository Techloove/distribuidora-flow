-- Somente leitura: documentos vinculados/criados e eventos históricos disponíveis.
with alvo as (
 select r.id representante_id,r.nome representante,r.profile_id,r.pessoa_id,p.nome usuario
 from public.representantes r left join public.profiles p on p.id=r.profile_id
 where r.id='881921c7-4906-4bf3-864d-12aecfb3ba34'
), candidatos as (
 select r.id,r.nome,r.profile_id,r.pessoa_id,r.ativo
 from public.representantes r where upper(r.nome) like '%JEANNYE%'
 or r.profile_id in(select profile_id from alvo)
), documentos as (
 select p.id,p.numero,p.tipo_documento,p.status,p.data_pedido,p.created_at,
 p.created_by,p.representante_id,r.nome representante_atual,c.nome loja,cl.razao_social cliente,
 p.created_by in(select profile_id from alvo) criado_pelo_login_jeannye,
 p.representante_id in(select representante_id from alvo) vinculado_a_jeannye
 from public.pedidos p left join public.representantes r on r.id=p.representante_id
 left join public.centros c on c.id=p.centro_id left join public.clientes cl on cl.id=p.cliente_id
 where p.created_by in(select profile_id from alvo) or p.representante_id in(select id from candidatos)
), eventos as (
 select a.id,a.tabela,a.registro_id,a.acao,a.created_at,a.user_id,a.detalhe
 from public.auditoria a
 where a.tabela in('pedidos','pedido_itens') and (
  a.user_id in(select profile_id from alvo)
  or a.registro_id in(select id from documentos)
  or a.detalhe#>>'{antes,created_by}' in(select profile_id::text from alvo)
  or a.detalhe#>>'{depois,created_by}' in(select profile_id::text from alvo)
  or a.detalhe#>>'{antes,representante_id}' in(select id::text from candidatos)
  or a.detalhe#>>'{depois,representante_id}' in(select id::text from candidatos)
  or a.detalhe->>'representante_anterior' in(select id::text from candidatos)
  or a.detalhe->>'representante_novo' in(select id::text from candidatos)
 )
)
select jsonb_build_object(
 'cadastro',(select to_jsonb(a) from alvo a),
 'cadastros_a_conferir',coalesce((select jsonb_agg(to_jsonb(c)) from candidatos c),'[]'),
 'documentos_atuais',coalesce((select jsonb_agg(to_jsonb(d) order by d.numero) from documentos d),'[]'),
 'total_criados_pelo_login',(select count(*) from documentos where criado_pelo_login_jeannye),
 'total_vinculados_atualmente',(select count(*) from documentos where vinculado_a_jeannye),
 'historico_disponivel',coalesce((select jsonb_agg(to_jsonb(e) order by e.created_at,e.id) from eventos e),'[]'),
 'observacao','Ausência de eventos não comprova que nunca existiu documento anterior à implantação ou à retenção da auditoria.'
) as diagnostico;
