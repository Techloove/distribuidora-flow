-- Restrição global configurável, ativada inicialmente: gestores não equivalem a administradores.
begin;
create table if not exists public.regras_administrativas_393(
 id smallint primary key check(id=1),comissoes_somente_admin boolean not null default true,
 alterado_em timestamptz not null default now(),alterado_por uuid references public.profiles(id) on delete set null
);
alter table public.regras_administrativas_393 enable row level security;
revoke all on public.regras_administrativas_393 from public,anon,authenticated;
grant select on public.regras_administrativas_393 to service_role;
insert into public.regras_administrativas_393(id) values(1) on conflict do nothing;
create or replace function public.restricao_comissoes_393() returns boolean
language sql stable security definer set search_path=public as $$select coalesce((select comissoes_somente_admin from public.regras_administrativas_393 where id=1),true)$$;
revoke all on function public.restricao_comissoes_393() from public,anon,authenticated,service_role;
-- Conserva os motores de permissão existentes; suas cópias não são RPCs públicas.
do $$declare r record;d text;begin
 if to_regprocedure('public.proteger_pagamento_comissao_391()') is null then raise exception 'Aplique a fase391 antes da fase393';end if;
 for r in select * from(values('tem_permissao(text)','tem_permissao_base_393'),('pode_rotina(text)','pode_rotina_base_393'),('admin_permissoes_usuario_386(uuid)','admin_permissoes_usuario_base_393'))x(assinatura,novo) loop
  if to_regprocedure('public.'||r.novo||substring(r.assinatura from '\(.*')) is null then
   select pg_get_functiondef(to_regprocedure('public.'||r.assinatura)) into d;
   if d is null then raise exception 'Rotina de acesso ausente: %',r.assinatura;end if;
   execute replace(d,'FUNCTION public.'||split_part(r.assinatura,'(',1)||'(','FUNCTION public.'||r.novo||'(');
  end if;
 end loop;
end $$;
revoke all on function public.tem_permissao_base_393(text),public.pode_rotina_base_393(text),public.admin_permissoes_usuario_base_393(uuid) from public,anon,authenticated,service_role;
create or replace function public.tem_permissao(_permissao text) returns boolean
language sql stable security definer set search_path=public as $$
 select coalesce(public.usuario_ativo(),false) and
 (case when _permissao='comissoes_pagar' then not public.restricao_comissoes_393() or public.has_role(auth.uid(),'admin') else true end)
 and public.tem_permissao_base_393(_permissao);
$$;
create or replace function public.pode_rotina(_acao text) returns boolean
language sql stable security definer set search_path=public as $$
 select coalesce(public.usuario_ativo(),false) and
 (case when _acao='comissoes_pagar' then not public.restricao_comissoes_393() or public.has_role(auth.uid(),'admin') else true end)
 and public.pode_rotina_base_393(_acao);
$$;
create or replace function public.admin_permissoes_usuario_386(_usuario uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$declare d jsonb;begin
 d:=public.admin_permissoes_usuario_base_393(_usuario);
 return d||jsonb_build_object('restricoes_globais',case when public.restricao_comissoes_393() and not public.has_role(_usuario,'admin') then jsonb_build_array('comissoes_pagar') else '[]'::jsonb end);
end $$;
create or replace function public.admin_regra_comissoes_393() returns boolean
language plpgsql stable security definer set search_path=public as $$begin
 if not coalesce(public.usuario_ativo(),false) or not coalesce(public.has_role(auth.uid(),'admin'),false) then raise exception 'Somente administrador consulta esta configuração';end if;
 return public.restricao_comissoes_393();
end $$;
create or replace function public.admin_salvar_regra_comissoes_393(_somente_admin boolean,_anterior boolean) returns void
language plpgsql security definer set search_path=public as $$declare antes boolean;begin
 if not coalesce(public.usuario_ativo(),false) or not coalesce(public.has_role(auth.uid(),'admin'),false) then raise exception 'Somente administrador altera esta configuração';end if;
 if _somente_admin is null or _anterior is null then raise exception 'Configuração inválida';end if;
 select comissoes_somente_admin into antes from public.regras_administrativas_393 where id=1 for update;
 if not found then raise exception 'Configuração não encontrada';end if;
 if antes is distinct from _anterior then raise exception 'Configuração alterada por outra operação. Recarregue antes de salvar';end if;
 if antes is not distinct from _somente_admin then return;end if;
 update public.regras_administrativas_393 set comissoes_somente_admin=_somente_admin,alterado_em=now(),alterado_por=auth.uid() where id=1;
 insert into public.auditoria(tabela,registro_id,acao,user_id,detalhe) values('regras_administrativas_393',null,'alterar_restricao_comissoes',auth.uid(),jsonb_build_object('antes',jsonb_build_object('comissoes_somente_admin',antes),'depois',jsonb_build_object('comissoes_somente_admin',_somente_admin)));
end $$;
revoke all on function public.tem_permissao(text),public.pode_rotina(text),public.admin_permissoes_usuario_386(uuid),public.admin_regra_comissoes_393(),public.admin_salvar_regra_comissoes_393(boolean,boolean) from public,anon;
grant execute on function public.tem_permissao(text),public.pode_rotina(text),public.admin_permissoes_usuario_386(uuid),public.admin_regra_comissoes_393(),public.admin_salvar_regra_comissoes_393(boolean,boolean) to authenticated;
update public.permissoes set descricao=descricao||' A restrição administrativa Somente administradores prevalece sobre a liberação do grupo ou do usuário.' where codigo='comissoes_pagar' and position('restrição administrativa' in descricao)=0;
notify pgrst,'reload schema';
commit;

-- Diagnóstico somente leitura da instalação; não simula nem gera pagamento.
select jsonb_build_object(
 'comissoes_somente_administradores',(select comissoes_somente_admin from public.regras_administrativas_393 where id=1),
 'configuracao_editavel_pelo_admin',to_regprocedure('public.admin_salvar_regra_comissoes_393(boolean,boolean)') is not null,
 'restricao_em_pode_rotina',position('restricao_comissoes_393' in pg_get_functiondef('public.pode_rotina(text)'::regprocedure))>0,
 'restricao_em_tem_permissao',position('restricao_comissoes_393' in pg_get_functiondef('public.tem_permissao(text)'::regprocedure))>0,
 'protecoes_ativas',(select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid where c.relnamespace='public'::regnamespace and t.tgname='proteger_pagamento_comissao_391' and t.tgenabled<>'D')
) diagnostico;
