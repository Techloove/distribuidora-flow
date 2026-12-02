-- Executar integralmente após as fases386 a390. Retorna diagnóstico ao final.
begin;
-- Torna efetiva a permissão legada, preservando os motores financeiros instalados.

-- Registro privado: reinstalar um motor antigo não deve restaurar uma concessão retirada.
create table if not exists public.migracoes_configuracao_391(chave text primary key,aplicada_em timestamptz not null default now());
alter table public.migracoes_configuracao_391 enable row level security;
revoke all on public.migracoes_configuracao_391 from public,anon,authenticated;
grant select on public.migracoes_configuracao_391 to service_role;
do $$declare r record;d text;primeira boolean;begin
 if to_regprocedure('public.admin_salvar_permissoes_usuario_386(uuid,jsonb,jsonb)') is null then raise exception 'Aplique a fase386 antes da fase391';end if;
 insert into public.migracoes_configuracao_391(chave) values('financeiro_comissoes_inicial') on conflict do nothing returning true into primeira;
 insert into public.permissoes(codigo,nome,grupo,ordem,modulo,descricao)
 values('comissoes_pagar','Pagar e estornar comissões','Comissões',140,'/comissoes','Autoriza gerar ou cancelar lotes e agendamentos de comissão. Exige também papel financeiro, loja autorizada e os demais requisitos da operação; pagamento proporcional conserva sua permissão específica. A baixa e a alteração financeira dos títulos vinculados exigem também as permissões financeiras próprias.')
 on conflict(codigo) do update set nome=excluded.nome,grupo=excluded.grupo,modulo=excluded.modulo,descricao=excluded.descricao;
 -- Antes desta fase, o financeiro já podia pagar. Concessão única conserva esse acesso.
 if primeira then insert into public.role_permissoes(role,permissao) select codigo,'comissoes_pagar' from public.papeis where codigo='financeiro' on conflict do nothing;end if;
 for r in select * from(values
 ('pagar_comissoes(uuid,uuid[],date,uuid,uuid,uuid,text)'),
 ('cancelar_pagamento_comissao(uuid,text)'),
 ('agendar_comissao_217(uuid,numeric,date,uuid)'),
 ('estornar_comissao_217(uuid,text)')) x(assinatura) loop
  if to_regprocedure('public.'||r.assinatura) is null then raise exception 'Rotina ausente: %',r.assinatura;end if;
  select pg_get_functiondef(to_regprocedure('public.'||r.assinatura)) into d;
  if r.assinatura like 'pagar_comissoes(%' then
   d:=replace(d,'min(cm.centro_id)','min(cm.centro_id::text)::uuid');
  end if;
  if r.assinatura='cancelar_pagamento_comissao(uuid,text)' and position('-- escopo_estorno_391' in d)=0 then
   if position('select * into lote from public.comissao_pagamentos where id = _pagamento_id;' in d)=0 then raise exception 'Revisar motor de estorno antes de instalar a fase391';end if;
   d:=replace(d,'select * into lote from public.comissao_pagamentos where id = _pagamento_id;',$novo$select * into lote from public.comissao_pagamentos where id = _pagamento_id for update;
 -- escopo_estorno_391
 if lote.id is not null and not public.usuario_pode_acessar_centro(lote.centro_id) then raise exception 'Pagamento de comissão de loja sem acesso';end if;
 if lote.conta_pagar_id is not null then
  perform 1 from public.contas_pagar where id=lote.conta_pagar_id for update;
  if exists(select 1 from public.contas_pagar where id=lote.conta_pagar_id and (centro_id is distinct from lote.centro_id or not public.usuario_pode_acessar_centro(centro_id))) then raise exception 'Conta vinculada de loja incompatível ou sem acesso';end if;
 end if;
$novo$);
  end if;
  if position('-- pagamento_permissao_391' in d)=0 then
   d:=regexp_replace(d,'\mBEGIN\M',E'BEGIN\n -- pagamento_permissao_391\n if not coalesce(public.usuario_ativo(),false) or not coalesce(public.can_finance(auth.uid()),false) or not coalesce(public.pode_rotina(''comissoes_pagar''),false) then raise exception ''Pagamento e estorno de comissões não liberados para esta conta'';end if;\n','i');
  end if;
  execute d;
 end loop;
end $$;
-- Fecha os caminhos de escrita direta e de alteração financeira de títulos vinculados.
create or replace function public.proteger_pagamento_comissao_391() returns trigger
language plpgsql security definer set search_path=public as $$declare controla boolean:=true;begin
 if auth.uid() is null then return coalesce(new,old);end if; -- manutenção SQL/serviço confiável sem usuário
 if tg_table_name='comissoes' then
  if tg_op='INSERT' then controla:=new.status='paga';
  elsif tg_op='DELETE' then controla:=old.status='paga';
  else controla:=old.status is distinct from new.status and (old.status='paga' or new.status='paga');end if;
 elsif tg_table_name='contas_pagar' then
  controla:=exists(select 1 from public.comissao_pagamentos where conta_pagar_id=old.id) or exists(select 1 from public.comissao_parcelas where conta_pagar_id=old.id);
  if tg_op='UPDATE' then
   controla:=controla and (new.status is distinct from old.status or new.valor is distinct from old.valor or new.valor_pago is distinct from old.valor_pago or new.vencimento is distinct from old.vencimento or new.centro_id is distinct from old.centro_id or new.conta_financeira_id is distinct from old.conta_financeira_id);
  end if;
 end if;
 if controla and (not coalesce(public.usuario_ativo(),false) or not coalesce(public.can_finance(auth.uid()),false) or not coalesce(public.pode_rotina('comissoes_pagar'),false)) then raise exception 'Pagamento e estorno de comissões não liberados para esta conta';end if;
 return coalesce(new,old);
end $$;
revoke all on function public.proteger_pagamento_comissao_391() from public,anon,authenticated;
create index if not exists comissao_pagamentos_conta_391 on public.comissao_pagamentos(conta_pagar_id);
create index if not exists comissao_parcelas_conta_391 on public.comissao_parcelas(conta_pagar_id);
drop trigger if exists proteger_pagamento_comissao_391 on public.comissoes;
create trigger proteger_pagamento_comissao_391 before insert or update or delete on public.comissoes for each row execute function public.proteger_pagamento_comissao_391();
drop trigger if exists proteger_pagamento_comissao_391 on public.contas_pagar;
create trigger proteger_pagamento_comissao_391 before update or delete on public.contas_pagar for each row execute function public.proteger_pagamento_comissao_391();
do $$declare t text;begin
 foreach t in array array['comissao_pagamentos','comissao_pagamento_itens','comissao_parcelas'] loop
  execute format('drop trigger if exists proteger_pagamento_comissao_391 on public.%I',t);
  execute format('create trigger proteger_pagamento_comissao_391 before insert or update or delete on public.%I for each row execute function public.proteger_pagamento_comissao_391()',t);
 end loop;
end $$;
notify pgrst,'reload schema';

-- Intervalo padrão por loja: apenas na ausência de prazo explícito; não recalcula títulos.

do $$begin if to_regprocedure('public.parametros_da_loja_243(uuid)') is null then raise exception 'Aplique a fase243 antes da fase392';end if;end$$;
update public.parametros set descricao='Intervalo sugerido entre parcelas (dias), preservando prazos explícitos das formas de pagamento e dos títulos' where chave='prazo_padrao_dias';
create or replace function public.prazo_padrao_loja_392(_loja uuid) returns integer
language plpgsql stable security definer set search_path=public as $$declare v text;n numeric;begin
 if not coalesce(public.usuario_ativo(),false) or _loja is null or not coalesce(public.usuario_pode_acessar_centro(_loja),false) then raise exception 'Loja sem acesso para consultar prazo padrão';end if;
 select valor into v from public.parametros_da_loja_243(_loja) where chave='prazo_padrao_dias';
 if nullif(btrim(v),'') is null then return 30;end if;
 v:=btrim(v);
 if length(v)>12 or v!~'^[0-9]+([.][0-9]+)?$' then raise exception 'Prazo padrão inválido: configure de 0 a 3650 dias nas regras da loja';end if;
 n:=v::numeric;
 if n>3650 or n<>trunc(n) then raise exception 'Prazo padrão inválido: configure de 0 a 3650 dias nas regras da loja';end if;
 return n::integer;
end $$;
revoke all on function public.prazo_padrao_loja_392(uuid) from public,anon;
grant execute on function public.prazo_padrao_loja_392(uuid) to authenticated;
do $$declare r record;d text;novo text;begin
 if (select count(*) from pg_proc where pronamespace='public'::regnamespace and proname in('criar_receita','criar_despesa') and prokind='f')<>2 then raise exception 'Revisar funções de títulos antes de instalar a fase392';end if;
 -- Omissão ou NULL usa a configuração; um intervalo explícito, inclusive zero, é preservado.
 for r in select oid,proname from pg_proc where pronamespace='public'::regnamespace and proname in('criar_receita','criar_despesa') and prokind='f' loop
  select pg_get_functiondef(r.oid) into d;
  if position('-- prazo_padrao_392' in d)=0 then
   novo:=regexp_replace(d,'_intervalo_dias integer DEFAULT 30','_intervalo_dias integer DEFAULT NULL::integer','i');
   if novo=d then raise exception 'Revisar assinatura de % antes de configurar o prazo padrão',r.proname;end if;
   novo:=regexp_replace(novo,'\mBEGIN\M',E'BEGIN\n -- prazo_padrao_392\n if _intervalo_dias is null then
  if _forma_id is not null then
   select intervalo_dias into _intervalo_dias from public.formas_pagamento where id=_forma_id for share;
   if not found then raise exception ''Forma de pagamento não encontrada'';end if;
  end if;
  if _intervalo_dias is null then _intervalo_dias:=public.prazo_padrao_loja_392(_centro_id);end if;
 end if;\n','i');
   execute novo;
  end if;
 end loop;
 select pg_get_functiondef('public.vencimento_pedido_227(uuid,integer)'::regprocedure) into d;
 if position('-- prazo_pedido_392' in d)=0 then
  if position('if p.forma_pagamento_id is not null then' in lower(d))=0 then raise exception 'Revisar motor de vencimentos antes de configurar prazo padrão';end if;
  execute regexp_replace(d,'if p.forma_pagamento_id is not null then',E'-- prazo_pedido_392\n if p.forma_pagamento_id is null then perform 1 from public.centros where id=p.centro_id for share;intervalo:=public.prazo_padrao_loja_392(p.centro_id);end if;\n if p.forma_pagamento_id is not null then','i');
 end if;
end $$;
notify pgrst,'reload schema';

commit;
-- Somente leitura. Executar após as fases391 e392. Não altera parâmetros, permissões ou dados.
-- Referência explícita indica uso encontrado, não substitui teste funcional de cada integração.
with catalogo_tela(codigo) as (values ('comissoes_pagar'),('financeiro_ver'),('bancos_ver'),('boletos_tarifa_registrar'),('carga_capacidade_editar'),('cargas_operar'),('categorias_gerenciar'),('centros_cobranca_configurar'),('centros_gerenciar'),('clientes_cadastrar'),('clientes_cadastro_liberar'),('clientes_dados_editar'),('clientes_limite_definir'),('clientes_reativar'),('clientes_representante_definir'),('clientes_rota_definir'),('cobranca_acompanhar'),('comercial_acompanhar'),('comissao_ajustes_conferir'),('comissao_ajustes_ver'),('comissao_proporcional_operar'),('compra_xml_importar'),('compras_operar'),('compras_planejar'),('configuracao_rotinas_editar'),('custos_ver'),('deposito_operar'),('devolucao_operar'),('dre_ver'),('entrega_parcial_operar'),('entrega_registrar'),('entregas_operar'),('extrato_conciliar'),('extrato_desconciliar'),('extrato_importar'),('extrato_ver'),('faturamento_emitir_nfe'),('frete_pedido_editar'),('indicadores_comparar'),('integridade_ver'),('inventario_conferir'),('inventario_contar'),('lead_rota_operar'),('lojas_catalogo_configurar'),('lojas_frete_volume_configurar'),('lojas_ofertas_configurar'),('margem_pedido_ver'),('margens_ver'),('pagar_aprovar'),('pagar_criar'),('pagar_editar'),('pedidos_acompanhar'),('pedidos_aprovacao_automatica'),('pedidos_confirmar'),('pedidos_criar'),('pedidos_dispensar_desconto'),('pedidos_dispensar_estoque'),('pedidos_dispensar_limite'),('pedidos_dispensar_margem'),('pedidos_dispensar_vencidos'),('pedidos_encargos_editar'),('pedidos_enviar_separacao'),('pedidos_itens_editar'),('pedidos_orcamentos'),('pedidos_sem_limite'),('pix_gerar'),('receber_baixar'),('receber_criar'),('receber_editar'),('receber_renegociar'),('rentabilidade_editar'),('reposicao_ver'),('representantes_clientes_outros_operar'),('representantes_clientes_outros_ver'),('representantes_vendas_outros_ver'),('separacao_concluir'),('sicoob_operar'),('transferir'),('troca_vincular'),('vendas_relatorio_ver'),('vendas_rentabilidade_ver')),
rotinas as materialized (
 select p.oid,p.proname,pg_get_functiondef(p.oid) fonte
 from pg_proc p where p.pronamespace='public'::regnamespace and p.prokind='f'
), inventario as (
 select p.codigo,p.nome,p.grupo,p.modulo,
 exists(select 1 from catalogo_tela c where c.codigo=p.codigo) codigo_tipado_no_cliente,
 (select count(*) from public.role_permissoes r where r.permissao=p.codigo) papeis_com_liberacao,
 (select count(*) from public.usuario_permissoes_386 u where u.permissao=p.codigo) excecoes_individuais,
 (select coalesce(jsonb_agg(distinct r.proname),'[]') from rotinas r
  where position(quote_literal(p.codigo) in r.fonte)>0) rotinas_com_referencia
 from public.permissoes p
)
select jsonb_build_object(
 'observacao','Leitura da instalação atual. Referências dinâmicas, papéis operacionais e requisitos de loja também participam da validação; ausência de referência literal exige análise, não comprova opção sem efeito.',
 'resumo',jsonb_build_object('permissoes',(select count(*) from inventario),'excecoes',(select count(*) from public.usuario_permissoes_386),'parametros_por_loja',(select count(*) from public.loja_parametros)),
 'catalogo',(select jsonb_agg(to_jsonb(i) order by i.grupo,i.nome) from inventario i),
 'codigos_da_tela_ausentes_no_banco',(select coalesce(jsonb_agg(c.codigo),'[]') from catalogo_tela c where not exists(select 1 from public.permissoes p where p.codigo=c.codigo)),
 'referencias_invalidas',jsonb_build_object(
  'permissoes_de_papel',(select count(*) from public.role_permissoes r where not exists(select 1 from public.permissoes p where p.codigo=r.permissao)),
  'excecoes',(select count(*) from public.usuario_permissoes_386 u where not exists(select 1 from public.profiles p where p.id=u.usuario_id) or not exists(select 1 from public.permissoes p where p.codigo=u.permissao))),
 'relatorios',(select jsonb_agg(jsonb_build_object('funcao',r.proname,'alcance_configuravel',position('-- alcance_relatorio_390' in fonte)>0,'tem_restricao_de_loja',position('usuario_pode_acessar_centro' in fonte)>0)) from rotinas r where proname in('relatorio_vendas_230','relatorio_vendas_230_mod_300','relatorio_vendas_filtros_230','relatorio_vendas_filtros_230_mod_300')),
 'comissoes', (select jsonb_agg(jsonb_build_object('funcao',proname,'permissao_ativa',position('-- pagamento_permissao_391' in fonte)>0)) from rotinas where proname in('pagar_comissoes','cancelar_pagamento_comissao','agendar_comissao_217','estornar_comissao_217')),
 'guardas_pagamentos',(select jsonb_agg(jsonb_build_object('tabela',c.relname,'ativa',t.tgenabled<>'D') order by c.relname) from pg_trigger t join pg_class c on c.oid=t.tgrelid where c.relnamespace='public'::regnamespace and t.tgname='proteger_pagamento_comissao_391'),
 'prazo_padrao',jsonb_build_object('helper_instalado',to_regprocedure('public.prazo_padrao_loja_392(uuid)') is not null,'motores',(select jsonb_agg(jsonb_build_object('funcao',proname,'padrao_ativo',position('-- prazo_padrao_392' in fonte)>0 or position('-- prazo_pedido_392' in fonte)>0)) from rotinas where proname in('criar_receita','criar_despesa','vencimento_pedido_227'))),
 'politicas_antigas_de_carteira',(select count(*) from pg_policy p join pg_class c on c.oid=p.polrelid where c.relnamespace='public'::regnamespace and p.polname in('carteira_representante_206','pessoas_carteira_restrita') and p.polcmd='*'),
 'parametros_exibidos_na_tela',to_jsonb(array['prazo_padrao_dias','alerta_estoque_minimo','estoque_media_dias','estoque_cobertura_dias','intermediacao_habilitada','aprovacao_limite_credito','aprovacao_titulos_vencidos','vencimento_fim_semana_feriado','tolerancia_dias_vencidos','margem_minima','margem_liquida_minima','desconto_maximo','comissao_fato_gerador','exigir_nf_carga','exigir_nf_boleto']::text[]),
 'parametros_fora_dessa_tela',(select coalesce(jsonb_agg(jsonb_build_object('chave',chave,'descricao',descricao) order by chave),'[]') from public.parametros where chave<>all(array['prazo_padrao_dias','alerta_estoque_minimo','estoque_media_dias','estoque_cobertura_dias','intermediacao_habilitada','aprovacao_limite_credito','aprovacao_titulos_vencidos','vencimento_fim_semana_feriado','tolerancia_dias_vencidos','margem_minima','margem_liquida_minima','desconto_maximo','comissao_fato_gerador','exigir_nf_carga','exigir_nf_boleto']::text[]) and chave<>'desconto_maximo_percentual')
) diagnostico;
