-- Instala a correção controlada e regulariza SOMENTE o orçamento220 identificado.
-- Executar completo no SQL Editor. Não altera o pedido200 nem outros documentos.
begin;
-- Fonte: db/fase385_correcao_representante_orcamento.sql
-- Correção administrativa controlada de orçamento em negociação para a carteira do cliente.
create table if not exists public.orcamento_representante_contexto_385(
 pedido_id uuid primary key,usuario_id uuid,representante_antes uuid,representante_depois uuid not null,transacao bigint not null
);
alter table public.orcamento_representante_contexto_385 enable row level security;
revoke all on public.orcamento_representante_contexto_385 from public,anon,authenticated;
create or replace function public.editor_sql_representante_385() returns boolean
language sql stable security invoker set search_path=public as $$
 select auth.uid() is null and session_user in('postgres','supabase_admin') and current_setting('role') in('none','postgres','supabase_admin');
$$;
revoke all on function public.editor_sql_representante_385() from public,anon,authenticated;
create or replace function public.contexto_representante_orcamento_385(_pedido uuid,_novo uuid) returns boolean
language sql stable security definer set search_path=public as $$
 select exists(select 1 from public.orcamento_representante_contexto_385 c join public.pedidos p on p.id=c.pedido_id
 where c.pedido_id=_pedido and c.transacao=txid_current() and c.usuario_id is not distinct from auth.uid()
 and c.representante_antes is not distinct from p.representante_id and c.representante_depois=_novo
 and (public.editor_sql_representante_385() or (public.usuario_ativo() and public.has_role(auth.uid(),'admin'))));
$$;
revoke all on function public.contexto_representante_orcamento_385(uuid,uuid) from public,anon,authenticated;
-- Mantém os bloqueios existentes fora da execução desta RPC e sem desabilitar gatilhos.
do $$ declare d text;trecho text;nome text;begin
 foreach nome in array array['proteger_orcamento_236','validar_troca_representante_370'] loop
  select pg_get_functiondef(to_regprocedure('public.'||nome||'()')) into d;
  if d is null then raise exception 'Aplique as fases236 e370 antes da fase385';end if;
  if position('-- contexto_orcamento_385' in d)=0 then
   trecho:=$patch$BEGIN
   -- contexto_orcamento_385: apenas troca de representante, validada na RPC.
   if tg_table_name='pedidos' and tg_op='UPDATE' then
    if public.contexto_representante_orcamento_385(old.id,new.representante_id)
     and (to_jsonb(new)-array['representante_id','updated_at']) is not distinct from (to_jsonb(old)-array['representante_id','updated_at']) then return new;end if;
   end if;
$patch$;
   execute regexp_replace(d,'\mBEGIN\M',trecho,'i');
  end if;
 end loop;
end $$;
create or replace function public.corrigir_representante_orcamento_385(_pedido uuid,_representante uuid,_anterior uuid)
returns void language plpgsql security definer set search_path=public as $$
declare p public.pedidos;c public.clientes;rp public.representantes;atual public.pedidos;
begin
 if not public.editor_sql_representante_385() and (auth.uid() is null or not coalesce(public.usuario_ativo(),false) or not coalesce(public.has_role(auth.uid(),'admin'),false)) then raise exception 'Somente administrador corrige o representante do orçamento';end if;
 select * into p from public.pedidos where id=_pedido for update;
 if p.id is null or p.tipo_documento<>'orcamento' or p.status<>'rascunho' or p.orcamento_situacao is distinct from 'negociacao' or p.orcamento_validade is null or p.orcamento_validade<(now() at time zone 'America/Sao_Paulo')::date then raise exception 'Selecione um orçamento em negociação e dentro da validade';end if;
 if not public.editor_sql_representante_385() and not public.usuario_pode_acessar_centro(p.centro_id) then raise exception 'Orçamento de loja sem acesso';end if;
 select * into c from public.clientes where id=p.cliente_id for share;
 if _representante is null or c.id is null or c.representante_id is distinct from _representante then raise exception 'O representante deve corresponder à carteira atual do cliente';end if;
 perform 1 from public.pessoas where id=c.pessoa_id for share;
 if exists(select 1 from public.pessoas where id=c.pessoa_id and representante_id is distinct from c.representante_id) then raise exception 'Carteira divergente entre cliente e cadastro unificado';end if;
 select * into rp from public.representantes where id=_representante for share;
 if rp.id is null or not coalesce(rp.ativo,false) or (rp.centro_id is not null and rp.centro_id is distinct from p.centro_id) then raise exception 'Representante inativo ou de outra loja';end if;
 if exists(select 1 from public.contas_receber where pedido_id=p.id) or exists(select 1 from public.boletos where pedido_id=p.id) or exists(select 1 from public.comissoes where pedido_id=p.id) or exists(select 1 from public.carga_pedidos where pedido_id=p.id) then raise exception 'Orçamento com vínculos financeiros ou logísticos: conferir antes de corrigir';end if;
 if p.representante_id is not distinct from _representante then return;end if;
 if p.representante_id is distinct from _anterior then raise exception 'Representante alterado por outra operação. Atualize a conferência';end if;
 insert into public.orcamento_representante_contexto_385 values(p.id,auth.uid(),p.representante_id,_representante,txid_current());
 update public.pedidos set representante_id=_representante where id=p.id;
 select * into atual from public.pedidos where id=p.id;
 if (to_jsonb(atual)-array['representante_id','updated_at']) is distinct from (to_jsonb(p)-array['representante_id','updated_at']) then raise exception 'A correção alteraria outros dados; nenhuma mudança aplicada';end if;
 delete from public.orcamento_representante_contexto_385 where pedido_id=p.id;
 insert into public.auditoria(tabela,registro_id,acao,user_id,detalhe) values('pedidos',p.id,'corrigir_representante_orcamento_385',auth.uid(),jsonb_build_object('representante_anterior',p.representante_id,'representante_novo',_representante,'motivo','Alinhar orçamento à carteira atual do cliente','origem',case when public.editor_sql_representante_385() then 'sql_editor' else 'aplicativo' end));
end $$;
revoke all on function public.corrigir_representante_orcamento_385(uuid,uuid,uuid) from public,anon;
grant execute on function public.corrigir_representante_orcamento_385(uuid,uuid,uuid) to authenticated;
notify pgrst,'reload schema';

-- Fonte: scripts/sql/corrigir-representante-orcamento-220.sql
-- Aplicar após fase385. Corrige somente o orçamento220 conferido no diagnóstico.
do $$ declare p public.pedidos;begin
 select * into p from public.pedidos where id='00f21fe7-b6cc-4cf0-8e64-1894f9744c41' for update;
 if p.id is null or p.numero<>220 or p.cliente_id is distinct from 'd578dcec-68e4-4832-ae98-eddba514d70f'::uuid then raise exception 'Documento220 diferente do diagnóstico; nenhuma correção aplicada';end if;
 perform public.corrigir_representante_orcamento_385(p.id,'206d5874-25fb-447f-ba94-e7d7f8f95d2e','92585c89-d6d4-4847-be4f-6760686b8fdc');
end $$;
select p.numero,p.tipo_documento,p.status,r.nome representante,p.total_liquido,p.comissao_percentual,p.comissao_valor
from public.pedidos p join public.representantes r on r.id=p.representante_id where p.id='00f21fe7-b6cc-4cf0-8e64-1894f9744c41';

commit;
