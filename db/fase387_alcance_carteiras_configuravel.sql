-- Alcance de leitura e de operação separados. As políticas de loja e os papéis são preservados.
begin;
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
commit;
