-- Somente leitura: inventário das regras instaladas; não contém dados de clientes.
select jsonb_build_object(
 'politicas',coalesce((select jsonb_agg(jsonb_build_object('tabela',tablename,'nome',policyname,'tipo',permissive,'operacao',cmd,'condicao',qual,'gravacao',with_check) order by tablename,policyname)
 from pg_policies where schemaname='public' and (tablename in('pedidos','pedido_itens','clientes','pessoas','representantes','contas_receber','boletos','comissoes','profiles','user_roles','role_menus','role_permissoes') or policyname like '%carteira%')),'[]'::jsonb),
 'funcoes',coalesce((select jsonb_agg(jsonb_build_object('assinatura',p.oid::regprocedure::text,'linguagem',l.lanname,'volatilidade',p.provolatile,'definer',p.prosecdef,'fonte',pg_get_functiondef(p.oid)) order by p.proname,p.oid)
 from pg_proc p join pg_language l on l.oid=p.prolang where p.pronamespace='public'::regnamespace and p.proname in(
 'escopo_representante','cliente_na_minha_carteira','documento_na_minha_carteira','meu_representante_id','usuario_pode_acessar_centro',
 'pode_rotina','tem_permissao','minhas_permissoes','validar_pedido','exigir_credito_liberado_284','proteger_credito_cliente_284',
 'cadastrar_cliente_representante_284','liberar_credito_cliente_284','liberar_cliente_284','exigir_cadastro_cliente_334',
 'exigir_rota_aprovacao_336','decidir_orcamento_236','avancar_pedido','confirmar_pedido','pedidos_permitidos_modalidade_300',
 'pedido_na_modalidade_300','produtos_impressao_pedidos_380','admin_salvar_acesso')),'[]'::jsonb),
 'permissoes',coalesce((select jsonb_agg(to_jsonb(p) order by p.grupo,p.ordem,p.codigo) from public.permissoes p),'[]'::jsonb),
 'parametros',coalesce((select jsonb_agg(jsonb_build_object('chave',p.chave,'valor',p.valor,'descricao',p.descricao) order by p.chave) from public.parametros p where p.chave in('aprovacao_limite_credito','aprovacao_titulos_vencidos','vencimento_fim_semana_feriado','tolerancia_dias_vencidos','margem_minima','margem_liquida_minima','desconto_maximo','aprovacao_limite_credito','exigir_nf_carga','exigir_nf_boleto','estoque_negativo')),'[]'::jsonb)
) as diagnostico;
