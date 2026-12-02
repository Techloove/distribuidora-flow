-- Fase382: leitura paginada da auditoria. Não modifica nem remove eventos.
-- A view executa com as permissões do usuário e mantém as políticas das tabelas.
begin;
create index if not exists auditoria_ordem_382 on public.auditoria(created_at desc,id desc);
create index if not exists auditoria_modulo_ordem_382 on public.auditoria(tabela,created_at desc,id desc);
create or replace view public.auditoria_consulta_382 with(security_invoker=on) as
select a.id,a.tabela,a.registro_id,a.acao,a.detalhe,a.user_id,a.created_at,
 nullif(p.nome,'') as responsavel,
 case when lower(a.acao) in ('insert','insert_campos') then 'criacao'
      when lower(a.acao) in ('update','update_campos') then 'alteracao'
      when lower(a.acao) in ('delete','delete_campos') then 'exclusao'
      else 'operacao' end as tipo,
 lower(concat_ws(' ',a.tabela,a.acao,a.registro_id::text,a.detalhe::text,p.nome)) as busca
from public.auditoria a left join public.profiles p on p.id=a.user_id
where public.usuario_ativo() and public.can_manage(auth.uid());
revoke all on public.auditoria_consulta_382 from public,anon,authenticated;
grant select on public.auditoria_consulta_382 to authenticated;
comment on view public.auditoria_consulta_382 is 'Consulta somente leitura. Busca no conteúdo histórico; nomes relacionados são consultados sob demanda com RLS.';
notify pgrst,'reload schema';
commit;
