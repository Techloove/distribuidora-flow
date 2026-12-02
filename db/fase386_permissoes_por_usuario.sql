-- Padrão por papel com exceções individuais explícitas. Não concede opções novas automaticamente.
begin;
alter table public.permissoes add column if not exists descricao text not null default '';
create table if not exists public.usuario_permissoes_386(
 usuario_id uuid not null references public.profiles(id) on delete cascade,
 permissao text not null references public.permissoes(codigo) on delete cascade,
 permitido boolean not null,alterado_por uuid references public.profiles(id),alterado_em timestamptz not null default now(),
 primary key(usuario_id,permissao)
);
alter table public.usuario_permissoes_386 enable row level security;
revoke all on public.usuario_permissoes_386 from public,anon,authenticated;
grant select on public.usuario_permissoes_386 to authenticated;
drop policy if exists usuario_permissoes_leitura_386 on public.usuario_permissoes_386;
create policy usuario_permissoes_leitura_386 on public.usuario_permissoes_386 for select to authenticated
 using(public.usuario_ativo() and (usuario_id=auth.uid() or public.has_role(auth.uid(),'admin')));
-- Novas permissões negadas inicialmente; venda sem limite preserva o comportamento dos cadastros legados.
do $$declare r record;novo text;begin
 for r in select * from (values
 ('representantes_vendas_outros_ver','Visualizar vendas de outros representantes','Alcance dos dados','/pedidos','Desmarcado: consulta somente as próprias vendas. Marcado: pode consultar vendas das lojas autorizadas, sem ganhar permissão para alterá-las.'),
 ('representantes_clientes_outros_ver','Consultar clientes de outros representantes','Alcance dos dados','/pessoas','Desmarcado: consulta somente sua carteira. Marcado: permite consultar clientes das lojas autorizadas.'),
 ('representantes_clientes_outros_operar','Operar clientes de outros representantes','Alcance dos dados','/pessoas','Exige também consultar outros clientes e a permissão específica da operação. Não concede acesso a outras lojas.'),
 ('clientes_dados_editar','Revisar dados cadastrais de clientes','Cadastro e crédito','/pessoas','Permite revisar identificação, contato e endereço dos clientes acessíveis pela operação controlada.'),
 ('clientes_rota_definir','Definir rota no cadastro do cliente','Cadastro e crédito','/pessoas','Permite informar ou revisar uma rota ativa dentro das rotas autorizadas ao representante.'),
 ('clientes_limite_definir','Definir limite de crédito do cliente','Cadastro e crédito','/pessoas','Permite definir o valor do limite no cadastro acessível. A liberação de cadastro pendente é uma opção separada.'),
 ('clientes_cadastro_liberar','Liberar cadastro pendente do cliente','Cadastro e crédito','/pessoas','Permite concluir a revisão de cadastro com rota ativa. O limite e os dados obrigatórios continuam sendo validados.'),
 ('clientes_representante_definir','Alterar representante do cliente','Cadastro e crédito','/pessoas','Permite transferir a carteira de cliente acessível para um representante ativo da loja. A alteração é auditada e pode retirar seu acesso ao cliente.'),
 ('pedidos_dispensar_limite','Vender acima do limite de crédito','Liberações comerciais','/pedidos','Dispensa apenas o bloqueio por exposição acima do limite. O aviso permanece visível; outras pendências continuam exigindo aprovação.'),
 ('pedidos_dispensar_vencidos','Vender com títulos atrasados','Liberações comerciais','/pedidos','Dispensa apenas o bloqueio por títulos vencidos. Mantém as informações do débito e os demais bloqueios.'),
 ('pedidos_sem_limite','Vender sem limite cadastrado','Liberações comerciais','/pedidos','Quando desmarcado, limite zero ou ausente exige aprovação. Cadastro pendente e cliente bloqueado continuam exigindo liberação separada.'),
 ('pedidos_dispensar_desconto','Vender acima do desconto máximo','Liberações comerciais','/pedidos','Dispensa a aprovação comercial por desconto acima do máximo. Não altera preços nem percentuais gravados automaticamente.'),
 ('pedidos_dispensar_margem','Vender abaixo da margem mínima','Liberações comerciais','/pedidos','Dispensa a aprovação comercial por margem insuficiente ou custo pendente, mantendo o alerta e os valores originais.'),
 ('pedidos_dispensar_estoque','Confirmar venda com falta de estoque','Liberações comerciais','/pedidos','Dispensa a análise comercial por falta de estoque; não desativa as regras de saldo negativo, reserva ou movimentação física.'),
 ('pedidos_aprovacao_automatica','Aprovar automaticamente orçamento sem bloqueios','Liberações comerciais','/pedidos','Permite aprovação automática após o aceite quando todos os bloqueios forem resolvidos ou dispensados. Não concede aprovação manual de outros pedidos.'),
 ('pedidos_criar','Criar pedidos e orçamentos','Pedidos','/pedidos','Exige também papel operacional, acesso à loja, carteira permitida e dados obrigatórios.'),
 ('pedidos_itens_editar','Adicionar, alterar e remover itens','Pedidos','/pedidos','Exige documento em etapa editável. Preços, estoque, vínculos financeiros e restrições fiscais conservam suas validações.'),
 ('pedidos_confirmar','Confirmar pedido de venda','Pedidos','/pedidos','Exige também papel operacional e aprovação quando houver bloqueios não dispensados.')
 ) x(codigo,nome,grupo,modulo,descricao) loop
  novo:=null;
  insert into public.permissoes(codigo,nome,grupo,ordem,modulo,descricao) values(r.codigo,r.nome,r.grupo,200,r.modulo,r.descricao)
   on conflict(codigo) do nothing returning codigo into novo;
  update public.permissoes set descricao=r.descricao where codigo=r.codigo;
  if novo is not null and r.codigo in('pedidos_criar','pedidos_itens_editar','pedidos_confirmar','pedidos_sem_limite') then
   insert into public.role_permissoes(role,permissao) select codigo,r.codigo from public.papeis where codigo not in('admin','gestor') on conflict do nothing;
  end if;
 end loop;
end $$;
create or replace function public.tem_permissao(_permissao text)
returns boolean language sql stable security definer set search_path=public as $$
 select public.usuario_ativo() and exists(select 1 from public.permissoes p where p.codigo=_permissao) and (
 public.has_role(auth.uid(),'admin') or public.has_role(auth.uid(),'gestor')
 or coalesce((select permitido from public.usuario_permissoes_386 where usuario_id=auth.uid() and permissao=_permissao),
 exists(select 1 from public.user_roles u join public.role_permissoes r on r.role=u.role::text where u.user_id=auth.uid() and r.permissao=_permissao)));
$$;
create or replace function public.pode_rotina(_acao text)
returns boolean language sql stable security definer set search_path=public as $$
 select public.usuario_ativo() and exists(select 1 from public.permissoes p where p.codigo=_acao and p.modulo is not null and (
 public.can_manage(auth.uid()) or (public.tem_permissao(_acao) and exists(
 select 1 from public.user_roles u join public.role_menus r on r.role::text=u.role::text where u.user_id=auth.uid() and r.path=p.modulo))));
$$;
create or replace function public.minhas_permissoes() returns setof text
language sql stable security definer set search_path=public as $$select codigo from public.permissoes where public.tem_permissao(codigo)$$;
revoke all on function public.tem_permissao(text),public.pode_rotina(text),public.minhas_permissoes() from public,anon;
grant execute on function public.tem_permissao(text),public.pode_rotina(text),public.minhas_permissoes() to authenticated;
create or replace function public.admin_permissoes_usuario_386(_usuario uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$begin
 if not coalesce(public.usuario_ativo(),false) or not coalesce(public.has_role(auth.uid(),'admin'),false) then raise exception 'Somente administrador consulta configurações individuais';end if;
 if not exists(select 1 from public.profiles where id=_usuario) then raise exception 'Usuário não encontrado';end if;
 return jsonb_build_object(
 'papeis',(select coalesce(jsonb_agg(role::text order by role::text),'[]') from public.user_roles where user_id=_usuario),
 'menus',(select coalesce(jsonb_agg(distinct rm.path),'[]') from public.user_roles u join public.role_menus rm on rm.role::text=u.role::text where u.user_id=_usuario),
 'padrao',(select coalesce(jsonb_agg(distinct r.permissao),'[]') from public.user_roles u join public.role_permissoes r on r.role=u.role::text where u.user_id=_usuario),
 'excecoes',(select coalesce(jsonb_object_agg(permissao,permitido),'{}') from public.usuario_permissoes_386 where usuario_id=_usuario));
end $$;
create or replace function public.admin_salvar_permissoes_usuario_386(_usuario uuid,_excecoes jsonb,_anterior jsonb)
returns void language plpgsql security definer set search_path=public as $$declare antes jsonb;begin
 if not coalesce(public.usuario_ativo(),false) or not coalesce(public.has_role(auth.uid(),'admin'),false) then raise exception 'Somente administrador altera liberações individuais';end if;
 perform 1 from public.profiles where id=_usuario for update;
 if not found then raise exception 'Usuário não encontrado';end if;
 if exists(select 1 from public.user_roles where user_id=_usuario and role::text in('admin','gestor')) then raise exception 'Administrador e gestor mantêm o acesso total definido pelos papéis';end if;
 if _excecoes is null or jsonb_typeof(_excecoes)<>'object' or length(_excecoes::text)>20000 then raise exception 'Configuração inválida';end if;
 if exists(select 1 from jsonb_each(_excecoes) x where jsonb_typeof(x.value)<>'boolean' or not exists(select 1 from public.permissoes p where p.codigo=x.key)) then raise exception 'Permissão desconhecida ou valor inválido';end if;
 select coalesce(jsonb_object_agg(permissao,permitido),'{}') into antes from public.usuario_permissoes_386 where usuario_id=_usuario;
 if _anterior is null or antes is distinct from _anterior then raise exception 'As liberações foram alteradas por outra operação. Recarregue antes de salvar';end if;
 delete from public.usuario_permissoes_386 where usuario_id=_usuario;
 insert into public.usuario_permissoes_386(usuario_id,permissao,permitido,alterado_por)
 select _usuario,key,(value#>>'{}')::boolean,auth.uid() from jsonb_each(_excecoes);
 insert into public.auditoria(tabela,registro_id,acao,user_id,detalhe) values('usuario_permissoes_386',_usuario,'alterar_liberacoes_individuais',auth.uid(),jsonb_build_object('antes',antes,'depois',_excecoes));
end $$;
revoke all on function public.admin_permissoes_usuario_386(uuid),public.admin_salvar_permissoes_usuario_386(uuid,jsonb,jsonb) from public,anon;
grant execute on function public.admin_permissoes_usuario_386(uuid),public.admin_salvar_permissoes_usuario_386(uuid,jsonb,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
