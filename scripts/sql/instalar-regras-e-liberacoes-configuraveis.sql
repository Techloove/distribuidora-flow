-- Instalação única: fases386 a389. Executar integralmente no SQL Editor do Supabase.
begin;
-- Padrão por papel com exceções individuais explícitas. Não concede opções novas automaticamente.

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

-- Alcance de leitura e de operação separados. As políticas de loja e os papéis são preservados.

create or replace function public.cliente_na_minha_carteira(_cliente uuid) returns boolean
language sql stable security definer set search_path=public as $$
 select public.usuario_ativo() and exists(select 1 from public.clientes c where c.id=_cliente and (
 c.representante_id=public.meu_representante_id() or (public.usuario_pode_acessar_centro(c.centro_id)
 and public.pode_rotina('representantes_clientes_outros_ver') and public.pode_rotina('representantes_clientes_outros_operar'))));
$$;
create or replace function public.consultar_cliente_387(_cliente uuid) returns boolean
language sql stable security definer set search_path=public as $$
 select public.usuario_ativo() and exists(select 1 from public.clientes c where c.id=_cliente and (
 (public.usuario_pode_acessar_centro(c.centro_id) and (not public.escopo_representante() or c.representante_id=public.meu_representante_id() or public.pode_rotina('representantes_clientes_outros_ver')))
 or (c.representante_id=public.meu_representante_id() and c.centro_id is null and not c.loja_pendente and exists(select 1 from public.meus_centros()))));
$$;
create or replace function public.consultar_pedido_387(_pedido uuid) returns boolean
language sql stable security definer set search_path=public as $$
 select public.usuario_ativo() and exists(select 1 from public.pedidos p where p.id=_pedido and public.usuario_pode_acessar_centro(p.centro_id)
 and (not public.escopo_representante() or public.pode_rotina('representantes_vendas_outros_ver')
 or ((p.representante_id is null or p.representante_id=public.meu_representante_id()) and public.consultar_cliente_387(p.cliente_id))));
$$;
create or replace function public.documento_pode_consultar_387(_tabela text,_id uuid) returns boolean
language plpgsql stable security definer set search_path=public as $$begin
 if not public.usuario_ativo() then return false;end if;
 if _tabela='pedidos' then return public.consultar_pedido_387(_id);end if;
 if _tabela='pedido_itens' then return exists(select 1 from public.pedido_itens where id=_id and public.consultar_pedido_387(pedido_id));end if;
 if _tabela='clientes' then return public.consultar_cliente_387(_id);end if;
 return public.documento_na_minha_carteira(_tabela,_id);
end $$;
-- A operação continua usando documento_na_minha_carteira; somente consulta usa a nova função.
do $$declare d text;begin
 select pg_get_functiondef('public.documento_na_minha_carteira(text,uuid)'::regprocedure) into d;
 if position('-- clientes_operacao_387' in d)=0 then
  -- Mantém as formas anteriores para tabelas genéricas, adicionando apenas o escopo de clientes autorizado.
  d:=replace(d,'and c.representante_id=public.meu_representante_id()', 'and public.cliente_na_minha_carteira(c.id)');
  d:=replace(d,'and p.representante_id=public.meu_representante_id() and c.representante_id=public.meu_representante_id()', 'and p.representante_id=public.meu_representante_id() and public.cliente_na_minha_carteira(c.id)');
  -- O ramo de pessoa/cliente usa o vínculo explícito; seu ajuste é validado pela RPC de revisão.
  d:=regexp_replace(d,'\mBEGIN\M',E'BEGIN\n -- clientes_operacao_387\n if _tabela=''clientes'' then return public.cliente_na_minha_carteira(_id);end if;\n if _tabela=''pessoas'' and public.pode_rotina(''representantes_clientes_outros_operar'') and public.pode_rotina(''representantes_clientes_outros_ver'') then return exists(select 1 from public.pessoas where id=_id and is_cliente and public.usuario_pode_acessar_centro(centro_id));end if;','i');
  execute d;
 end if;
end $$;
-- Divide as políticas antigas em leitura e escrita, preservando a expressão original para escrita.
do $$declare r record;leitura text;escrita text;begin
 for r in select p.*,pg_get_expr(polqual,polrelid) usando,pg_get_expr(polwithcheck,polrelid) verificando,c.relname
 from pg_policy p join pg_class c on c.oid=p.polrelid where c.relnamespace='public'::regnamespace
 and p.polname in('carteira_representante_206','pessoas_carteira_restrita') and p.polcmd='*' loop
  escrita:=coalesce(r.verificando,r.usando);
  leitura:=r.usando;
  if r.relname='pedidos' then leitura:='not public.escopo_representante() or public.consultar_pedido_387(id)';
  elsif r.relname='clientes' then
   leitura:='not public.escopo_representante() or public.consultar_cliente_387(id)';
   escrita:='not public.escopo_representante() or representante_id=public.meu_representante_id() or (public.usuario_pode_acessar_centro(centro_id) and public.pode_rotina(''representantes_clientes_outros_ver'') and public.pode_rotina(''representantes_clientes_outros_operar''))';
  elsif r.relname='pessoas' then
   leitura:='not public.escopo_representante() or representante_id=public.meu_representante_id() or (is_cliente and public.usuario_pode_acessar_centro(centro_id) and public.pode_rotina(''representantes_clientes_outros_ver''))';
   escrita:='not public.escopo_representante() or representante_id=public.meu_representante_id() or (is_cliente and public.usuario_pode_acessar_centro(centro_id) and public.pode_rotina(''representantes_clientes_outros_ver'') and public.pode_rotina(''representantes_clientes_outros_operar''))';
  elsif r.relname='representantes' then leitura:='not public.escopo_representante() or id=public.meu_representante_id() or (public.usuario_pode_acessar_centro(centro_id) and (public.pode_rotina(''representantes_clientes_outros_ver'') or public.pode_rotina(''representantes_vendas_outros_ver'')))';
  end if;
  -- Tabelas filhas não ganham escrita só porque o pai passou a ser consultável.
  if r.relname not in('pedidos','clientes','pessoas') and exists(select 1 from pg_attribute where attrelid=r.polrelid and attname='pedido_id' and not attisdropped) then
   escrita:='('||escrita||') and (not public.escopo_representante() or pedido_id is null or public.documento_na_minha_carteira(''pedidos'',pedido_id))';
  end if;
  execute format('drop policy %I on public.%I',r.polname,r.relname);
  execute format('create policy %I on public.%I as restrictive for select to authenticated using(%s)',r.polname||'_leitura_387',r.relname,leitura);
  execute format('create policy %I on public.%I as restrictive for insert to authenticated with check(%s)',r.polname||'_inserir_387',r.relname,escrita);
  execute format('create policy %I on public.%I as restrictive for update to authenticated using(%s) with check(%s)',r.polname||'_editar_387',r.relname,escrita,escrita);
  execute format('create policy %I on public.%I as restrictive for delete to authenticated using(%s)',r.polname||'_excluir_387',r.relname,escrita);
 end loop;
end $$;
-- Somente rotinas de consulta verificadas; validações de escrita conservam a guarda da carteira.
do $$declare r record;d text;begin
 for r in select p.oid from pg_proc p where p.pronamespace='public'::regnamespace and p.prokind='f'
 and p.proname in('produtos_impressao_pedidos_380','acompanhar_pedido_235','alertas_estoque_pedido_332','pedidos_permitidos_modalidade_300','pedido_na_modalidade_300','historico_cliente_intermediacao_310','validar_pedido') loop
  select pg_get_functiondef(r.oid) into d;
  if position('documento_na_minha_carteira' in d)>0 then execute replace(d,'public.documento_na_minha_carteira(','public.documento_pode_consultar_387(');end if;
 end loop;
end $$;
-- Dados do cliente necessários à consulta/impressão de vendas autorizadas, sem abrir o cadastro inteiro.
create or replace function public.clientes_dos_pedidos_387(_pedidos uuid[]) returns jsonb
language plpgsql stable security definer set search_path=public as $$begin
 if not public.usuario_ativo() or _pedidos is null or cardinality(_pedidos)>500 or exists(select 1 from unnest(_pedidos) x where not public.consultar_pedido_387(x)) then raise exception 'Pedidos sem acesso à consulta';end if;
 return coalesce((select jsonb_agg(to_jsonb(d)) from (
 select distinct c.id,c.razao_social,c.nome_fantasia,case when c.pessoa_id is not null then p.codigo else c.codigo end codigo,c.pessoa_id,c.cnpj_cpf,c.inscricao_estadual,c.email,c.telefone,
 c.logradouro,c.numero,c.complemento,c.bairro,c.cidade,c.uf,c.cep,c.rota_id,c.centro_id,c.representante_id
 from public.clientes c join public.pedidos d on d.cliente_id=c.id left join public.pessoas p on p.id=c.pessoa_id where d.id=any(_pedidos)
 )d),'[]'::jsonb);
end $$;
revoke all on function public.cliente_na_minha_carteira(uuid),public.consultar_cliente_387(uuid),public.consultar_pedido_387(uuid),public.documento_pode_consultar_387(text,uuid),public.clientes_dos_pedidos_387(uuid[]) from public,anon;
grant execute on function public.cliente_na_minha_carteira(uuid),public.consultar_cliente_387(uuid),public.consultar_pedido_387(uuid),public.documento_pode_consultar_387(text,uuid),public.clientes_dos_pedidos_387(uuid[]) to authenticated;
notify pgrst,'reload schema';

-- Revisão por usuário autorizado, sempre pela operação controlada e com auditoria.

create table if not exists public.cliente_revisao_contexto_388(pessoa_id uuid primary key,usuario_id uuid not null,transacao bigint not null);
alter table public.cliente_revisao_contexto_388 enable row level security;
revoke all on public.cliente_revisao_contexto_388 from public,anon,authenticated;
create or replace function public.contexto_cliente_revisao_388(_tabela text,_id uuid) returns boolean
language sql stable security definer set search_path=public as $$
 select public.usuario_ativo() and exists(select 1 from public.cliente_revisao_contexto_388 x where x.usuario_id=auth.uid() and x.transacao=txid_current()
 and ((_tabela='pessoas' and x.pessoa_id=_id) or (_tabela='clientes' and exists(select 1 from public.clientes c where c.id=_id and c.pessoa_id=x.pessoa_id))));
$$;
revoke all on function public.contexto_cliente_revisao_388(text,uuid) from public,anon,authenticated;
do $$declare d text;alvo text;begin
 select pg_get_functiondef('public.proteger_credito_cliente_284()'::regprocedure) into d;
 if position('-- revisao_delegada_388' in d)=0 then
  alvo:='declare admin boolean:=public.has_role(auth.uid(),''admin''); rep boolean:=public.escopo_representante(); pendente boolean;';
  if position(alvo in d)=0 then raise exception 'Proteção do crédito divergente: revisar antes de aplicar a fase388';end if;
  d:=replace(d,alvo,'declare admin boolean:=public.has_role(auth.uid(),''admin''); rep boolean:=public.escopo_representante(); pendente boolean;');
  execute regexp_replace(d,'\mBEGIN\M',E'BEGIN\n -- revisao_delegada_388\n if tg_op=''UPDATE'' and public.contexto_cliente_revisao_388(tg_table_name,new.id) then admin:=true;rep:=false;end if;','i');
 end if;
 select pg_get_functiondef('public.cadastrar_cliente_representante_284(jsonb)'::regprocedure) into d;
 if position('-- rota_permissao_388' in d)=0 then
  execute regexp_replace(d,'\mBEGIN\M',E'BEGIN\n -- rota_permissao_388\n if nullif(_dados->>''rota_id'','''') is not null and not public.pode_rotina(''clientes_rota_definir'') then raise exception ''Definir a rota não está liberado para este usuário'';end if;','i');
 end if;
end $$;
do $$declare nome text;d text;begin
 foreach nome in array array['rota_cliente_representante_284(uuid)','rotas_cadastro_representante_284()'] loop
  select pg_get_functiondef(to_regprocedure('public.'||nome)) into d;
  if position('clientes_rota_definir' in d)=0 then
   d:=replace(d,'public.pode_rotina(''clientes_cadastrar'')','(public.pode_rotina(''clientes_cadastrar'') or public.pode_rotina(''clientes_rota_definir''))');
   execute d;
  end if;
 end loop;
end $$;
create or replace function public.revisar_cliente_388(_pessoa uuid,_dados jsonb) returns void
language plpgsql security definer set search_path=public as $$
declare p public.pessoas;n public.pessoas;c public.clientes;k text;v jsonb;liberar boolean;alvo_rep public.representantes;
begin
 if not coalesce(public.usuario_ativo(),false) then raise exception 'Usuário sem acesso';end if;
 if _dados is null or jsonb_typeof(_dados)<>'object' or length(_dados::text)>18000 then raise exception 'Dados de revisão inválidos';end if;
 for k,v in select * from jsonb_each(_dados) loop
  if k<>all(array['razao_social','nome_fantasia','cnpj_cpf','inscricao_estadual','email','telefone','logradouro','numero','complemento','bairro','cidade','uf','cep','codigo_ibge','observacoes','rota_id','limite_credito','liberar','representante_id'])
  or (k='liberar' and jsonb_typeof(v)<>'boolean') or (k<>'liberar' and jsonb_typeof(v) not in('string','number','null'))
  or length(coalesce(v#>>'{}',''))>(case when k='observacoes' then 2000 else 250 end) then raise exception 'Campo de revisão inválido: %',k;end if;
 end loop;
 select * into p from public.pessoas where id=_pessoa for update;
 select * into c from public.clientes where pessoa_id=_pessoa for update;
 if p.id is null or not p.is_cliente or c.id is null or not public.usuario_pode_acessar_centro(p.centro_id)
 or (public.escopo_representante() and not public.cliente_na_minha_carteira(c.id)) then raise exception 'Cliente fora do alcance de operação deste usuário';end if;
 n:=jsonb_populate_record(p,_dados-'liberar');
 if _dados ? 'cnpj_cpf' then n.tipo_pessoa:=case when length(regexp_replace(n.cnpj_cpf,'[^A-Za-z0-9]','','g'))=11 then 'PF' else 'PJ' end;end if;
 liberar:=coalesce((_dados->>'liberar')::boolean,false);
 if exists(select 1 from jsonb_object_keys(_dados) x where x<>all(array['rota_id','limite_credito','liberar','representante_id'])) and not public.pode_rotina('clientes_dados_editar') then raise exception 'Revisar os dados do cliente não está liberado';end if;
 if n.rota_id is distinct from p.rota_id then
  if not public.pode_rotina('clientes_rota_definir') then raise exception 'Definir a rota não está liberado';end if;
  if public.escopo_representante() and n.rota_id is not null and not public.rota_cliente_representante_284(n.rota_id) then raise exception 'Rota fora das rotas autorizadas ao representante';end if;
 end if;
 if n.limite_credito is distinct from p.limite_credito and not public.pode_rotina('clientes_limite_definir') then raise exception 'Definir limite de crédito não está liberado';end if;
 if n.limite_credito is null or n.limite_credito<0 or n.limite_credito::text in('NaN','Infinity','-Infinity') or n.limite_credito>999999999999.99 then raise exception 'Limite de crédito inválido';end if;
 if n.representante_id is distinct from p.representante_id then
  if not public.pode_rotina('clientes_representante_definir') then raise exception 'Alterar o representante do cliente não está liberado';end if;
  select * into alvo_rep from public.representantes where id=n.representante_id and ativo and (centro_id is null or centro_id=p.centro_id) for share;
  if alvo_rep.id is null then raise exception 'Selecione um representante ativo da loja';end if;
 end if;
 if liberar then
  if not p.credito_pendente or not p.ativo then raise exception 'Selecione um cadastro ativo com revisão pendente';end if;
  if not public.pode_rotina('clientes_cadastro_liberar') then raise exception 'Liberar o cadastro não está autorizado';end if;
  if not exists(select 1 from public.rotas where id=n.rota_id and ativo) then raise exception 'Defina uma rota ativa antes de liberar o cadastro';end if;
  if n.limite_credito<=0 and not public.pode_rotina('pedidos_sem_limite') then raise exception 'Cliente sem limite cadastrado: defina um limite antes de liberar';end if;
  n.credito_pendente:=false;n.status:='ativo';
 elsif p.credito_pendente and n.limite_credito<>0 then raise exception 'Defina o limite junto com a liberação do cadastro pendente';
 end if;
 if nullif(btrim(n.razao_social),'') is null or length(regexp_replace(coalesce(n.cnpj_cpf,''),'[^A-Za-z0-9]','','g')) not in(11,14) then raise exception 'Informe nome e CPF/CNPJ válido';end if;
 insert into public.cliente_revisao_contexto_388 values(p.id,auth.uid(),txid_current());
 update public.pessoas set razao_social=upper(btrim(n.razao_social)),nome_fantasia=upper(n.nome_fantasia),
 tipo_pessoa=n.tipo_pessoa,cnpj_cpf=upper(regexp_replace(n.cnpj_cpf,'[^A-Za-z0-9]','','g')),inscricao_estadual=n.inscricao_estadual,email=lower(n.email),telefone=n.telefone,
 logradouro=upper(n.logradouro),numero=n.numero,complemento=upper(n.complemento),bairro=upper(n.bairro),cidade=upper(n.cidade),uf=upper(n.uf),cep=n.cep,codigo_ibge=n.codigo_ibge,observacoes=n.observacoes,
 rota_id=n.rota_id,representante_id=n.representante_id,limite_credito=n.limite_credito,credito_pendente=n.credito_pendente,status=n.status where id=p.id;
 delete from public.cliente_revisao_contexto_388 where pessoa_id=p.id;
 if liberar then update public.pedidos d set rota_id=n.rota_id where d.cliente_id=c.id and d.centro_id=p.centro_id and d.rota_id is null and d.status in('rascunho','digitacao','aguardando_aprovacao');end if;
 insert into public.auditoria(tabela,registro_id,acao,user_id,detalhe) values('pessoas',p.id,'revisar_cadastro_delegado_388',auth.uid(),jsonb_build_object('antes',jsonb_build_object('rota_id',p.rota_id,'representante_id',p.representante_id,'limite_credito',p.limite_credito,'credito_pendente',p.credito_pendente),'depois',jsonb_build_object('rota_id',n.rota_id,'representante_id',n.representante_id,'limite_credito',n.limite_credito,'credito_pendente',n.credito_pendente),'campos_revisados',(select jsonb_agg(key) from jsonb_each(_dados))));
end $$;
revoke all on function public.revisar_cliente_388(uuid,jsonb) from public,anon;
grant execute on function public.revisar_cliente_388(uuid,jsonb) to authenticated;
create or replace function public.clientes_revisaveis_388() returns jsonb
language plpgsql stable security definer set search_path=public as $$begin
 if not public.usuario_ativo() or not (public.pode_rotina('clientes_dados_editar') or public.pode_rotina('clientes_rota_definir') or public.pode_rotina('clientes_limite_definir') or public.pode_rotina('clientes_cadastro_liberar') or public.pode_rotina('clientes_representante_definir')) then raise exception 'Revisar clientes não está liberado';end if;
 return coalesce((select jsonb_agg(to_jsonb(d) order by d.razao_social,d.id) from (
 select distinct p.id,p.codigo,p.razao_social,p.credito_pendente from public.pessoas p join public.clientes c on c.pessoa_id=p.id
 where p.is_cliente and public.usuario_pode_acessar_centro(p.centro_id) and (not public.escopo_representante() or public.cliente_na_minha_carteira(c.id)))d),'[]');
end $$;
create or replace function public.cliente_para_revisao_388(_pessoa uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$declare p public.pessoas;c public.clientes;dados jsonb;begin
 if not public.usuario_ativo() or not (public.pode_rotina('clientes_dados_editar') or public.pode_rotina('clientes_rota_definir') or public.pode_rotina('clientes_limite_definir') or public.pode_rotina('clientes_cadastro_liberar') or public.pode_rotina('clientes_representante_definir')) then raise exception 'Revisar clientes não está liberado';end if;
 select * into p from public.pessoas where id=_pessoa and is_cliente;
 select * into c from public.clientes where pessoa_id=_pessoa;
 if p.id is null or c.id is null or not public.usuario_pode_acessar_centro(p.centro_id) or (public.escopo_representante() and not public.cliente_na_minha_carteira(c.id)) then raise exception 'Cliente sem acesso à revisão';end if;
 select jsonb_object_agg(k,to_jsonb(p)->k) into dados from unnest(array['razao_social','nome_fantasia','cnpj_cpf','inscricao_estadual','email','telefone','logradouro','numero','complemento','bairro','cidade','uf','cep','codigo_ibge','observacoes','rota_id','limite_credito','representante_id','credito_pendente'])k;
 return jsonb_build_object('dados',dados,
 'rotas',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'nome',r.nome) order by r.nome) from public.rotas r where r.ativo and (not public.escopo_representante() or public.rota_cliente_representante_284(r.id) or r.id=p.rota_id)),'[]'),
 'representantes',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'nome',r.nome) order by r.nome) from public.representantes r where (r.id=p.representante_id or (public.pode_rotina('clientes_representante_definir') and r.ativo and (r.centro_id is null or r.centro_id=p.centro_id)))),'[]'));
end $$;
revoke all on function public.clientes_revisaveis_388(),public.cliente_para_revisao_388(uuid) from public,anon;
grant execute on function public.clientes_revisaveis_388(),public.cliente_para_revisao_388(uuid) to authenticated;
notify pgrst,'reload schema';

-- Mantém a validação original e registra dispensas específicas em vez de apagar os avisos.

create or replace function public.permissao_bloqueio_389(_mensagem text) returns text
language sql immutable security invoker set search_path=public as $$select case
 when _mensagem like 'Limite de crédito excedido (%' then 'pedidos_dispensar_limite'
 when _mensagem like 'Cliente possui % em títulos vencidos' then 'pedidos_dispensar_vencidos'
 when _mensagem like 'Desconto de % acima do máximo permitido (%' or _mensagem='Desconto de produto acima do máximo configurado para esta loja' then 'pedidos_dispensar_desconto'
 when _mensagem like 'Margem de % abaixo do mínimo (%' or _mensagem='Margem de contribuição abaixo do mínimo ou produto sem custo: requer aprovação' then 'pedidos_dispensar_margem'
 else null end$$;
revoke all on function public.permissao_bloqueio_389(text) from public,anon;
grant execute on function public.permissao_bloqueio_389(text) to authenticated;
do $$declare d text;begin
 if to_regprocedure('public.validar_pedido_base_389(uuid)') is null then
  select pg_get_functiondef('public.validar_pedido(uuid)'::regprocedure) into d;
  execute replace(d,'FUNCTION public.validar_pedido(','FUNCTION public.validar_pedido_base_389(');
 end if;
end $$;
revoke all on function public.validar_pedido_base_389(uuid) from public,anon,authenticated,service_role;
create or replace function public.validar_pedido(_pedido_id uuid) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare res jsonb:='[]';v jsonb;acao text;limite numeric;
begin
 for v in select value from jsonb_array_elements(public.validar_pedido_base_389(_pedido_id)) loop
  acao:=public.permissao_bloqueio_389(v->>'mensagem');
  if v->>'nivel'='bloqueio' and acao is not null and not public.can_manage(auth.uid()) and public.pode_rotina(acao) then
   v:=v||jsonb_build_object('nivel','alerta','dispensado',true,'permissao',acao,'observacao','Liberação específica do papel ou do usuário; demais bloqueios permanecem.');
  end if;
  res:=res||jsonb_build_array(v);
 end loop;
 select c.limite_credito into limite from public.pedidos p join public.clientes c on c.id=p.cliente_id where p.id=_pedido_id;
 if not public.can_manage(auth.uid()) and coalesce(limite,0)<=0 and not public.pode_rotina('pedidos_sem_limite') then
  res:=res||jsonb_build_array(jsonb_build_object('nivel','bloqueio','codigo','sem_limite_cadastrado','mensagem','Cliente sem limite de crédito cadastrado: requer aprovação'));
 end if;
 return res;
end $$;
create or replace function public.exigir_estoque_representante_333(_pedido uuid,_acao text) returns void
language plpgsql security definer set search_path=public as $$begin
 if not public.escopo_representante() then return;end if;
 if _acao in('aprovado','recusado') then
  if _acao='aprovado' and public.contexto_aprovacao_orcamento_241(_pedido) and public.pode_rotina('pedidos_aprovacao_automatica') then
   if exists(select 1 from public.alertas_estoque_pedido_332(_pedido) where insuficiente) and not public.pode_rotina('pedidos_dispensar_estoque') then raise exception 'Estoque insuficiente. Envie para aprovação comercial';end if;
   return;
  end if;
  raise exception 'A aprovação manual deste pedido depende da gestão';
 end if;
 if _acao in('confirmado','separacao') and not public.pode_rotina('pedidos_dispensar_estoque') and exists(select 1 from public.alertas_estoque_pedido_332(_pedido) where insuficiente) then raise exception 'Estoque insuficiente. Envie para aprovação comercial';end if;
end $$;
revoke all on function public.exigir_estoque_representante_333(uuid,text) from public,anon,authenticated,service_role;
-- Permissões de criação/edição/confirmação: concessão inicial conserva o comportamento anterior.
do $$declare r record;d text;assinatura regprocedure;begin
 for r in select * from(values
 ('criar_pedido_rascunho(uuid,uuid,uuid,uuid,date,text,uuid,date)','pedidos_criar'),
 ('criar_orcamento_base_240(uuid,uuid,uuid,uuid,date,text,uuid,date)','pedidos_criar'),
 ('adicionar_item_pedido(uuid,uuid,numeric,numeric,numeric)','pedidos_itens_editar'),
 ('atualizar_item_pedido(uuid,numeric,numeric,numeric)','pedidos_itens_editar'),
 ('remover_item_pedido(uuid)','pedidos_itens_editar'),
 ('confirmar_pedido(uuid)','pedidos_confirmar')
 )x(assinatura,acao) loop
  assinatura:=to_regprocedure('public.'||r.assinatura);if assinatura is null then raise exception 'Rotina ausente: %',r.assinatura;end if;
  select pg_get_functiondef(assinatura) into d;
  if position('-- permissao_389' in d)=0 then execute regexp_replace(d,'\mBEGIN\M',format(E'BEGIN\n -- permissao_389\n if not public.pode_rotina(%L) then raise exception ''Operação bloqueada nas permissões do usuário'';end if;\n',r.acao),'i');end if;
 end loop;
 -- Registra os motivos dispensados na confirmação, preservando a validação no motor original.
 select pg_get_functiondef('public.confirmar_pedido(uuid)'::regprocedure) into d;
 if position('-- dispensas_auditoria_389' in d)=0 then
  if position('perform public.recalcular_pedido(_pedido_id);' in d)=0 then raise exception 'Revisar a confirmação antes de instalar a auditoria de dispensas';end if;
  execute replace(d,'perform public.recalcular_pedido(_pedido_id);',$nova$perform public.recalcular_pedido(_pedido_id);
 -- dispensas_auditoria_389
 if exists(select 1 from jsonb_array_elements(public.validar_pedido(_pedido_id)) v where v->>'dispensado'='true') then
 insert into public.auditoria(tabela,registro_id,acao,user_id,detalhe) values('pedidos',_pedido_id,'venda_com_liberacao_especifica_389',auth.uid(),jsonb_build_object('liberacoes',(select jsonb_agg(v) from jsonb_array_elements(public.validar_pedido(_pedido_id)) v where v->>'dispensado'='true')));
 end if;
$nova$);
 end if;
end $$;
-- Aceite comercial continua possível quando a aprovação automática não foi concedida.
do $$declare d text;alvo text:='validacoes:=public.validar_pedido(_pedido);';begin
 select pg_get_functiondef('public.decidir_orcamento_236(uuid,text,text)'::regprocedure) into d;
 if position('-- regra_aprovacao_automatica_389' in d)=0 then
  if position(alvo in d)=0 then raise exception 'Revisar o aceite antes de configurar aprovação automática';end if;
  execute replace(d,alvo,alvo||E'\n -- regra_aprovacao_automatica_389\n if public.escopo_representante() and not public.pode_rotina(''pedidos_aprovacao_automatica'') then validacoes:=validacoes||jsonb_build_array(jsonb_build_object(''nivel'',''bloqueio'',''mensagem'',''Aprovação automática não liberada para este usuário; aguarda decisão da gestão''));end if;');
 end if;
end $$;
notify pgrst,'reload schema';

commit;
