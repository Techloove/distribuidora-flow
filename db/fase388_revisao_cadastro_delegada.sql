-- Revisão por usuário autorizado, sempre pela operação controlada e com auditoria.
begin;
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
commit;
