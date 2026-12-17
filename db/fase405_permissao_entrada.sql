-- Após 404. Nenhuma concessão automática a papéis operacionais.
begin;
insert into public.permissoes(codigo,nome,grupo,ordem,modulo,descricao)
values ('pedidos_entrada','Usar condição com entrada','Pedidos',205,'/pedidos',
'Permite ao representante selecionar condições com entrada e alterar a entrada em vendas e orçamentos. Cadastro da condição exclusivo do administrador.')
on conflict(codigo) do update set nome=excluded.nome, descricao=excluded.descricao,modulo=excluded.modulo;

create or replace function public.pode_entrada_405() returns boolean
language sql stable security definer set search_path=public,pg_temp as $$
 select coalesce(public.usuario_ativo() and (
   public.has_role(auth.uid(),'admin') or (
    public.has_role(auth.uid(),'representante')
    and exists(select from public.user_roles u join public.role_menus m on m.role::text=u.role::text
               where u.user_id=auth.uid() and m.path='/pedidos')
    and coalesce((select permitido from public.usuario_permissoes_386
                  where usuario_id=auth.uid() and permissao='pedidos_entrada'),
                 exists(select from public.role_permissoes where role='representante' and permissao='pedidos_entrada'))
   )),false);
$$;
revoke all on function public.pode_entrada_405() from public,anon;
grant execute on function public.pode_entrada_405() to authenticated;

-- Preserva as restrições de comissões da fase 393 e evita a liberação geral de gestão.
create or replace function public.tem_permissao(_permissao text) returns boolean
language sql stable security definer set search_path=public as $$
 select coalesce(public.usuario_ativo(),false) and
 (case when _permissao='comissoes_pagar' then not public.restricao_comissoes_393() or public.has_role(auth.uid(),'admin') else true end)
 and case when _permissao='pedidos_entrada' then public.pode_entrada_405() else public.tem_permissao_base_393(_permissao) end;
$$;
create or replace function public.pode_rotina(_acao text) returns boolean
language sql stable security definer set search_path=public as $$
 select coalesce(public.usuario_ativo(),false) and
 (case when _acao='comissoes_pagar' then not public.restricao_comissoes_393() or public.has_role(auth.uid(),'admin') else true end)
 and case when _acao='pedidos_entrada' then public.pode_entrada_405() else public.pode_rotina_base_393(_acao) end;
$$;

alter table public.formas_pagamento enable row level security;
drop policy if exists entrada_anon_405 on public.formas_pagamento;
create policy entrada_anon_405 on public.formas_pagamento as restrictive to anon using (not com_entrada_404);
drop policy if exists entrada_ler_405 on public.formas_pagamento;
create policy entrada_ler_405 on public.formas_pagamento as restrictive for select to authenticated
 using (not com_entrada_404 or (select public.pode_entrada_405()));
drop policy if exists entrada_criar_405 on public.formas_pagamento;
create policy entrada_criar_405 on public.formas_pagamento as restrictive for insert to authenticated
 with check (not com_entrada_404 or public.has_role(auth.uid(),'admin'));
drop policy if exists entrada_editar_405 on public.formas_pagamento;
create policy entrada_editar_405 on public.formas_pagamento as restrictive for update to authenticated
 using (not com_entrada_404 or public.has_role(auth.uid(),'admin'))
 with check (not com_entrada_404 or public.has_role(auth.uid(),'admin'));
drop policy if exists entrada_excluir_405 on public.formas_pagamento;
create policy entrada_excluir_405 on public.formas_pagamento as restrictive for delete to authenticated
 using (not com_entrada_404 or public.has_role(auth.uid(),'admin'));

-- Também protege RPCs security definer. Executa após zz_forma_pedido_404.
create or replace function public.proteger_entrada_405() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if (new.com_entrada_404 or new.entrada_valor_404 is not null
     or (tg_op='UPDATE' and old.com_entrada_404)
     or exists(select from public.formas_pagamento where id=new.forma_pagamento_id and com_entrada_404))
    and not public.pode_entrada_405() then
   raise exception 'Condição de pagamento restrita. Consulte o administrador.' using errcode='42501';
 end if;
 return new;
end $$;
revoke all on function public.proteger_entrada_405() from public,anon,authenticated;
drop trigger if exists zzz_proteger_entrada_405 on public.pedidos;
create trigger zzz_proteger_entrada_405 before insert or update of forma_pagamento_id,com_entrada_404,entrada_valor_404
 on public.pedidos for each row execute function public.proteger_entrada_405();
notify pgrst,'reload schema';
commit;
