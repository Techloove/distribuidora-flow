import { useQuery } from "@tanstack/react-query";
import { useSupabase } from "@/lib/supabase-provider";
import { useAcesso } from "@/lib/permissoes";

export const ACOES_ROTINAS = {
  comissoes_pagar: "/comissoes",
  representantes_vendas_outros_ver: "/pedidos",
  representantes_clientes_outros_ver: "/pessoas",
  representantes_clientes_outros_operar: "/pessoas",
  clientes_dados_editar: "/pessoas",
  clientes_rota_definir: "/pessoas",
  clientes_limite_definir: "/pessoas",
  clientes_cadastro_liberar: "/pessoas",
  clientes_representante_definir: "/pessoas",
  pedidos_dispensar_limite: "/pedidos",
  pedidos_dispensar_vencidos: "/pedidos",
  pedidos_sem_limite: "/pedidos",
  pedidos_dispensar_desconto: "/pedidos",
  pedidos_dispensar_margem: "/pedidos",
  pedidos_dispensar_estoque: "/pedidos",
  pedidos_aprovacao_automatica: "/pedidos",
  pedidos_entrada: "/pedidos",
  pedidos_criar: "/pedidos",
  pedidos_itens_editar: "/pedidos",
  pedidos_confirmar: "/pedidos",
  receber_editar: "/receber",
  pagar_editar: "/pagar",
  sicoob_operar: "/boletos",
  clientes_cadastrar: "/pessoas",
  boletos_tarifa_registrar: "/boletos",
  faturamento_emitir_nfe: "/notas",
  lojas_frete_volume_configurar: "/centros",
  pedidos_encargos_editar: "/pedidos",
  lojas_ofertas_configurar: "/centros",
  lojas_catalogo_configurar: "/centros",
  centros_cobranca_configurar: "/centros",
  integridade_ver: "/configuracoes",
  receber_renegociar: "/receber",
  comissao_proporcional_operar: "/comissoes",
  compras_operar: "/compras",
  compras_planejar: "/compras",
  compra_xml_importar: "/compras",
  pix_gerar: "/receber",
  indicadores_comparar: "/relatorio-vendas",
  vendas_relatorio_ver: "/relatorio-vendas",
  vendas_rentabilidade_ver: "/relatorio-vendas",
  deposito_operar: "/estoque",
  inventario_contar: "/estoque",
  inventario_conferir: "/estoque",
  entrega_parcial_operar: "/entregas",
  rentabilidade_editar: "/pedidos",
  margem_pedido_ver: "/pedidos",
  frete_pedido_editar: "/pedidos",
  reposicao_ver: "/compras",
  lead_rota_operar: "/agenda-comercial",
  comercial_acompanhar: "/agenda-comercial",
  cobranca_acompanhar: "/agenda-comercial",
  clientes_reativar: "/agenda-comercial",
  entrega_registrar: "/entregas",
  entregas_operar: "/entregas",
  pedidos_orcamentos: "/pedidos",
  pedidos_acompanhar: "/pedidos",
  pedidos_enviar_separacao: "/pedidos",
  separacao_concluir: "/separacao",
  cargas_operar: "/cargas",
  carga_capacidade_editar: "/cargas",
  devolucao_operar: "/devolucoes",
  troca_vincular: "/devolucoes",
  comissao_ajustes_ver: "/comissoes",
  comissao_ajustes_conferir: "/comissoes",
  extrato_ver: "/movimentacoes",
  extrato_importar: "/movimentacoes",
  extrato_conciliar: "/movimentacoes",
  extrato_desconciliar: "/movimentacoes",
  configuracao_rotinas_editar: "/centros",
} as const;
export type AcaoRotina = keyof typeof ACOES_ROTINAS;

const CAPACIDADES: Partial<Record<AcaoRotina, readonly string[]>> = {
  deposito_operar: ["estoque"],
  inventario_contar: ["estoque"],
  inventario_conferir: ["estoque"],
  entrega_parcial_operar: ["expedicao", "estoque"],
  separacao_concluir: ["expedicao", "estoque"],
  cargas_operar: ["expedicao", "estoque"],
  entregas_operar: ["expedicao", "estoque"],
  receber_renegociar: ["financeiro"],
  receber_editar: ["financeiro"],
  pagar_editar: ["financeiro"],
  sicoob_operar: ["financeiro"],
  pix_gerar: ["financeiro"],
  comissao_proporcional_operar: ["financeiro"],
  comissoes_pagar: ["financeiro"],
  compra_xml_importar: ["estoque", "expedicao", "financeiro"],
  indicadores_comparar: [],
  integridade_ver: [],
  rentabilidade_editar: [],
};

/** Ação e menu são necessários; o servidor continua conferindo papel, centro e carteira. */
export function usePermissoesRotinas() {
  const { client, user, roles, loading, error } = useSupabase();
  const acesso = useAcesso();
  const q = useQuery({
    queryKey: ["minhas_permissoes", user?.id, roles.slice().sort().join(",")],
    enabled: !!client && !!user && !loading && !error,
    // Atualização periódica compartilhada pelo AppLayout.
    queryFn: async () => {
      const { data, error } = await client!.rpc("minhas_permissoes");
      if (error) throw new Error("Não foi possível verificar as permissões das rotinas.");
      return (data ?? []) as string[];
    },
  });
  const carregando = loading || acesso.carregando || q.isPending;
  const total = roles.includes("admin") || roles.includes("gestor");
  return {
    carregando,
    erro: q.error,
    assinatura: [...(q.data ?? [])].sort().join(","),
    pode: (acao: AcaoRotina) =>
      !error &&
      !loading &&
      !acesso.erro &&
      !q.isError &&
      acesso.pode(ACOES_ROTINAS[acao]) &&
      (total || !CAPACIDADES[acao] || roles.some((role) => CAPACIDADES[acao]!.includes(role))) &&
      (roles.includes("admin") ||
        (total && acao !== "comissoes_pagar" && acao !== "pedidos_entrada") ||
        (!carregando && (q.data ?? []).includes(acao))),
  };
}
