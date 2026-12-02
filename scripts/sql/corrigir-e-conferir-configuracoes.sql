-- Aplica o alcance configurável também às consultas de Relatórios de Vendas.
-- Não altera carteiras, regras de comissão, cálculos, modalidades ou permissões de escrita.
begin;
do $$declare r record;d text;begin
 if to_regprocedure('public.pode_rotina(text)') is null or not exists(select 1 from public.permissoes where codigo='representantes_vendas_outros_ver') then raise exception 'Aplique as fases386 a389 antes da fase390';end if;
 if to_regprocedure('public.relatorio_vendas_230(date,date,uuid,uuid,uuid,text,text,text,text,text,boolean,integer,integer)') is null or to_regprocedure('public.relatorio_vendas_filtros_230()') is null then raise exception 'Relatórios ausentes: confira a instalação antes de aplicar a fase390';end if;
 for r in select p.oid from pg_proc p where p.pronamespace='public'::regnamespace and p.prokind='f' and p.proname in(
 'relatorio_vendas_230','relatorio_vendas_230_mod_300','relatorio_vendas_filtros_230','relatorio_vendas_filtros_230_mod_300') loop
  select pg_get_functiondef(r.oid) into d;
  if position('-- alcance_relatorio_390' in d)=0 and position('public.escopo_representante()' in d)>0 then
   d:=replace(d,'public.escopo_representante()','(public.escopo_representante() and not public.pode_rotina(''representantes_vendas_outros_ver''))');
   d:=regexp_replace(d,'\mBEGIN\M',E'BEGIN\n -- alcance_relatorio_390\n','i');
   execute d;
  end if;
 end loop;
end $$;
notify pgrst,'reload schema';
commit;

-- Somente leitura. Executar após a fase390. Não altera parâmetros, permissões ou dados.
-- Referência explícita indica uso encontrado, não substitui teste funcional de cada integração.
with catalogo_tela(codigo) as (values ('financeiro_ver'),('bancos_ver'),('boletos_tarifa_registrar'),('carga_capacidade_editar'),('cargas_operar'),('categorias_gerenciar'),('centros_cobranca_configurar'),('centros_gerenciar'),('clientes_cadastrar'),('clientes_cadastro_liberar'),('clientes_dados_editar'),('clientes_limite_definir'),('clientes_reativar'),('clientes_representante_definir'),('clientes_rota_definir'),('cobranca_acompanhar'),('comercial_acompanhar'),('comissao_ajustes_conferir'),('comissao_ajustes_ver'),('comissao_proporcional_operar'),('compra_xml_importar'),('compras_operar'),('compras_planejar'),('configuracao_rotinas_editar'),('custos_ver'),('deposito_operar'),('devolucao_operar'),('dre_ver'),('entrega_parcial_operar'),('entrega_registrar'),('entregas_operar'),('extrato_conciliar'),('extrato_desconciliar'),('extrato_importar'),('extrato_ver'),('faturamento_emitir_nfe'),('frete_pedido_editar'),('indicadores_comparar'),('integridade_ver'),('inventario_conferir'),('inventario_contar'),('lead_rota_operar'),('lojas_catalogo_configurar'),('lojas_frete_volume_configurar'),('lojas_ofertas_configurar'),('margem_pedido_ver'),('margens_ver'),('pagar_aprovar'),('pagar_criar'),('pagar_editar'),('pedidos_acompanhar'),('pedidos_aprovacao_automatica'),('pedidos_confirmar'),('pedidos_criar'),('pedidos_dispensar_desconto'),('pedidos_dispensar_estoque'),('pedidos_dispensar_limite'),('pedidos_dispensar_margem'),('pedidos_dispensar_vencidos'),('pedidos_encargos_editar'),('pedidos_enviar_separacao'),('pedidos_itens_editar'),('pedidos_orcamentos'),('pedidos_sem_limite'),('pix_gerar'),('receber_baixar'),('receber_criar'),('receber_editar'),('receber_renegociar'),('rentabilidade_editar'),('reposicao_ver'),('representantes_clientes_outros_operar'),('representantes_clientes_outros_ver'),('representantes_vendas_outros_ver'),('separacao_concluir'),('sicoob_operar'),('transferir'),('troca_vincular'),('vendas_relatorio_ver'),('vendas_rentabilidade_ver')),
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
 'politicas_antigas_de_carteira',(select count(*) from pg_policy p join pg_class c on c.oid=p.polrelid where c.relnamespace='public'::regnamespace and p.polname in('carteira_representante_206','pessoas_carteira_restrita') and p.polcmd='*'),
 'parametros_exibidos_na_tela',to_jsonb(array['alerta_estoque_minimo','estoque_media_dias','estoque_cobertura_dias','intermediacao_habilitada','aprovacao_limite_credito','aprovacao_titulos_vencidos','vencimento_fim_semana_feriado','tolerancia_dias_vencidos','margem_minima','margem_liquida_minima','desconto_maximo','comissao_fato_gerador','exigir_nf_carga','exigir_nf_boleto']::text[]),
 'parametros_fora_dessa_tela',(select coalesce(jsonb_agg(jsonb_build_object('chave',chave,'descricao',descricao) order by chave),'[]') from public.parametros where chave<>all(array['alerta_estoque_minimo','estoque_media_dias','estoque_cobertura_dias','intermediacao_habilitada','aprovacao_limite_credito','aprovacao_titulos_vencidos','vencimento_fim_semana_feriado','tolerancia_dias_vencidos','margem_minima','margem_liquida_minima','desconto_maximo','comissao_fato_gerador','exigir_nf_carga','exigir_nf_boleto']::text[]) and chave<>'desconto_maximo_percentual')
) diagnostico;
