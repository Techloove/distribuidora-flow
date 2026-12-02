-- Instalador da entrega: fases383 e384, seguido da consulta histórica da Jeannye.
-- Gerado das fontes indicadas; execute completo no SQL Editor do Supabase.
begin;
-- Fonte: db/fase383_nome_representante_maiusculo.sql
-- Nome do cadastro inicial em maiúsculas, preservando as validações e ACLs instaladas.
do $$ declare d text; novo text; begin
 select pg_get_functiondef('public.completar_meu_cadastro_238(jsonb)'::regprocedure) into d;
 if position($s$v_nome:=upper(btrim(_dados->>'nome'));$s$ in d)=0 then
  novo:=replace(d,$s$v_nome:=btrim(_dados->>'nome');$s$,$s$v_nome:=upper(btrim(_dados->>'nome'));$s$);
  if novo=d then raise exception 'Cadastro inicial divergente: revisar padronização do nome antes de aplicar';end if;
  execute novo;
 end if;
 select pg_get_functiondef('public.handle_new_user()'::regprocedure) into d;
 if position($s$left(upper(trim(coalesce(new.raw_user_meta_data->>'nome',''))),120)$s$ in d)=0 then
  novo:=replace(d,$s$left(trim(coalesce(new.raw_user_meta_data->>'nome','')),120)$s$,$s$left(upper(trim(coalesce(new.raw_user_meta_data->>'nome',''))),120)$s$);
  if novo=d then raise exception 'Criação de usuário divergente: revisar padronização do nome antes de aplicar';end if;
  execute novo;
 end if;
end $$;
-- Correção pontual solicitada: não renomeia outros usuários nem cria novos vínculos.
do $$
declare r public.representantes; p public.profiles; pessoa public.pessoas; pid uuid;
begin
 select * into r from public.representantes where id='881921c7-4906-4bf3-864d-12aecfb3ba34' for update;
 if r.id is null then return;end if;
 if upper(btrim(r.nome))<>'JEANNYE PEREIRA DE ABREU MOREIRA' or r.profile_id is null then raise exception 'Confira a identidade e o vínculo da representante antes de corrigir o nome';end if;
 select * into p from public.profiles where id=r.profile_id for update;
 if p.id is null then raise exception 'Usuário vinculado não encontrado';end if;
 pid:=r.pessoa_id;
 if pid is null then
  if (select count(*) from public.pessoas where profile_id=r.profile_id)>1 then raise exception 'Mais de um cadastro unificado para o login; revisar antes da correção';end if;
  select id into pid from public.pessoas where profile_id=r.profile_id;
 end if;
 if pid is not null then
  select * into pessoa from public.pessoas where id=pid for update;
  if pessoa.id is null or (pessoa.profile_id is not null and pessoa.profile_id<>r.profile_id) then raise exception 'Cadastro unificado com vínculo divergente';end if;
  update public.pessoas set razao_social=upper(btrim(razao_social)) where id=pid and razao_social is distinct from upper(btrim(razao_social));
 end if;
 update public.representantes set nome=upper(btrim(r.nome)) where id=r.id and nome is distinct from upper(btrim(r.nome));
 update public.profiles set nome=upper(btrim(nome)) where id=p.id and nome is distinct from upper(btrim(nome));
 -- Um espelhamento não pode aproveitar a correção para alterar regras comerciais ou acesso.
 if exists(select 1 from public.representantes x where x.id=r.id and (to_jsonb(x)-array['nome','updated_at']) is distinct from (to_jsonb(r)-array['nome','updated_at']))
 or exists(select 1 from public.profiles x where x.id=p.id and (to_jsonb(x)-array['nome','updated_at']) is distinct from (to_jsonb(p)-array['nome','updated_at']))
 or (pid is not null and exists(select 1 from public.pessoas x where x.id=pid and (to_jsonb(x)-array['razao_social','updated_at']) is distinct from (to_jsonb(pessoa)-array['razao_social','updated_at']))) then
  raise exception 'O espelhamento alteraria outros dados. Nenhuma correção aplicada; revisar os cadastros vinculados';
 end if;
end $$;
notify pgrst,'reload schema';

-- Fonte: db/fase384_auditoria_por_registro.sql
-- Pesquisa histórica por identificador comercial, sem alterar dados ou ampliar RLS.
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

commit;
