import { idsConsulta } from "@/lib/ids-consulta";
import { useListaPaginada } from "@/components/ui/lista-paginada";
import { planoEntrada, rotuloParcela } from "@/lib/entrada-pedido";
import { representantePadraoDocumento } from "@/lib/representante-documento";
import { NegociarPrecoItem } from "@/components/negociar-preco-item";
import { lerDatasPedido } from "@/lib/datas-pedido-consulta";
import { indexarPrimeiro } from "@/lib/indices-listas";
import { PrecificacaoCompra, LinhaPrecificacaoCompra } from "@/components/precificacao-compra";
import { FiltroStatusDocumento } from "@/components/filtro-status-documento";
import { alternarStatusSelecionado, statusSelecionados } from "@/lib/filtro-status-documento";
import { AlterarRepresentantePedido } from "@/components/alterar-representante-pedido";
import { conferirRotaRascunhoCliente } from "@/lib/rota-rascunho-cliente";
import { avisoEstoquePedido, type AlertaEstoquePedido } from "@/lib/aviso-estoque-pedido";
import { FiltroPeriodo } from "@/components/filtro-periodo";
import { SearchSelect } from "@/components/ui/search-select";
import { calcularItemCompra } from "@/lib/custo-compra";
import { custoItemPedido } from "@/lib/custo-pedido";
import { podeVerCustosProduto } from "@/lib/produtos-acesso";
import { RetomarDataPedido } from "@/components/retomar-data-pedido";
import { getModalidade } from "@/lib/modalidade-store";
import {
  ModalidadeInicial,
  ModalidadePedido,
  ItensIntermediacao,
} from "@/components/intermediacao";
import { ReabrirPedidoDigitacao } from "@/components/reabrir-pedido-digitacao";
import { ReferenciaRegistro } from "@/components/referencia-registro";
import { AcoesCancelamentoPedido } from "@/components/acoes-cancelamento-pedido";
import { ObservacoesPedido } from "@/components/observacoes-pedido";
import { Textarea } from "@/components/ui/textarea";
import { RegularizarStatusPedido } from "@/components/regularizar-status-pedido";
import { EncargosPedido } from "@/components/encargos-pedido";
import { OrcamentoPedido } from "@/components/orcamento-pedido";
import { usePermissoesRotinas } from "@/lib/permissoes-rotinas";
import { useAcompanhamentoPedido } from "@/lib/use-acompanhamento-pedido";
import { AcompanhamentoPedido } from "@/components/acompanhamento-pedido";
import { nomeStatusPedido, ordemStatusPedido, statusVisivelPedido } from "@/lib/status-pedido";
import { lerPaginas } from "@/lib/paginacao";
import { SelecionarPedidosLote } from "@/components/logistica-pratica";
import { MargemPedido } from "@/components/rotinas-distribuidora";
import { ResumoPedido } from "@/components/resumo-pedido";
import { conferirPedido, hojeSaoPaulo, type PedidoConferencia } from "@/lib/painel-trabalho";
import { ProgressoDescontoPeso } from "@/components/progresso-desconto-peso";
import { EmitirBoletosPedido } from "@/components/emitir-boletos-pedido";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ImprimirPedidos } from "@/components/imprimir-pedidos";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { FilterBar, FilterSelect, FilterText } from "@/components/filter-bar";
import { useCentro } from "@/lib/centro-store";
import { usePodeAlterarPreco } from "@/lib/papeis";
import { useSupabaseAnalitico as useSupabase } from "@/lib/supabase-provider";

import { brl, dataBr } from "@/lib/formatacao";
import { deslocarDataISO } from "@/lib/integridade-consultas";
export { brl } from "@/lib/formatacao";

type Row = Record<string, unknown>;

export type DocumentoConfig = {
  /** pedidos | compras */
  table: "pedidos" | "compras";
  itemsTable: "pedido_itens" | "compra_itens";
  parentKey: "pedido_id" | "compra_id";
  /** coluna de preço do item */
  itemPriceField: "preco_unitario" | "custo_unitario";
  itemPriceLabel: string;
  /** parceiro (cliente ou fornecedor) */
  partnerTable: "clientes" | "fornecedores";
  partnerKey: "cliente_id" | "fornecedor_id";
  partnerLabel: string;
  dateField: "data_pedido" | "data_entrada";
  dateLabel: string;
  /** ação de efetivação */
  rpc: "confirmar_pedido" | "receber_compra";
  rpcLabel: string;
  doneStatus: string;
};

const emptyItem = {
  produto_id: "",
  quantidade: "1",
  preco: "0",
  desconto: "0",
  frete: "0",
  ipi: "0",
  lote: "",
  validade: "",
};

export function DocumentoPage({
  config,
  initialDocId = null,
}: {
  config: DocumentoConfig;
  initialDocId?: string | null;
}) {
  const { client, roles, user } = useSupabase();
  const { centro } = useCentro();
  const queryClient = useQueryClient();
  const atualizarDocumento = () => {
    void queryClient.invalidateQueries({ queryKey: [config.table] });
    if (config.table === "pedidos") {
      void queryClient.invalidateQueries({ queryKey: ["acompanhamento_pedido_235"] });
      void queryClient.invalidateQueries({ queryKey: ["datas_pedido_306"] });
    }
  };
  const [encargosPendentes, setEncargosPendentes] = useState(false);
  const [intermediacaoPendente, setIntermediacaoPendente] = useState(false);
  const [observacoesPendentes, setObservacoesPendentes] = useState(false);
  const [selected, setSelected] = useState<string | null>(initialDocId);
  const [recemCriado, setRecemCriado] = useState<string | null>(null);
  useEffect(() => {
    if (!selected) setRecemCriado(null);
  }, [selected]);
  useEffect(() => {
    setSelected(initialDocId);
  }, [initialDocId]);
  const [openNew, setOpenNew] = useState(false);
  const [header, setHeader] = useState<Record<string, string>>({});
  const [item, setItem] = useState({ ...emptyItem });
  const consultaPreco = useRef(0);
  const [consultandoPreco, setConsultandoPreco] = useState(false);
  useEffect(() => {
    consultaPreco.current++;
    setItem({ ...emptyItem });
    setPromo(null);
    setConsultandoPreco(false);
  }, [selected]);
  const [promo, setPromo] = useState<{
    preco: number;
    nome: string;
    fim: string | null;
  } | null>(null);

  const canWrite = roles.length > 0;
  const permissoes = usePermissoesRotinas();
  /** Permissão por papel para alterar o preço unitário dos itens. */
  const podeAlterarPreco = usePodeAlterarPreco();
  const [precificacaoPendente, setPrecificacaoPendente] = useState(false);

  /** Dia comercial de São Paulo, independentemente do fuso do navegador. */
  const hoje = hojeSaoPaulo();
  /** Filtros da listagem de documentos: pedidos abrem já no dia atual. */
  const [filtros, setFiltros] = useState<Record<string, string>>(() =>
    config.table === "pedidos" ? { de: hoje, ate: hoje } : {},
  );
  const setF = (k: string, v: string) => setFiltros((s) => ({ ...s, [k]: v }));

  /** Presets rápidos de período. */
  const setPeriodo = (de: string, ate: string) => setFiltros((s) => ({ ...s, de, ate }));

  const docs = useQuery({
    queryKey: [
      ...[config.table, user?.id, roles.slice().sort().join(",")],
      permissoes.assinatura,
      getModalidade(),
      centro,
      filtros["de"] ?? "",
      filtros["ate"] ?? "",
    ],
    refetchInterval: config.table === "pedidos" ? 30_000 : false,
    enabled: !!client && !permissoes.carregando,
    queryFn: async ({ signal }) => {
      return lerPaginas<Row>((inicio, fim) => {
        let q = client!
          .from(config.table)
          .select("*")
          .order("numero", { ascending: false })
          .order("id");
        if (centro) q = q.eq("centro_id", centro);
        if (filtros["de"]) q = q.gte(config.dateField, filtros["de"]);
        if (filtros["ate"]) q = q.lte(config.dateField, filtros["ate"]);
        return q.range(inicio, fim).abortSignal(signal);
      });
    },
  });

  const partners = useQuery({
    queryKey: [
      ...[config.partnerTable, "options", config.table, user?.id, roles.slice().sort().join(",")],
      permissoes.assinatura,
      getModalidade(),
    ],
    enabled: !!client && !permissoes.carregando,
    staleTime: 15_000,
    queryFn: async ({ signal }) => {
      const columns =
        config.partnerTable === "clientes"
          ? "id, codigo, razao_social, nome_fantasia, cnpj_cpf, rota_id, centro_id, condicao_pagamento, limite_credito, representante_id, pessoa_id"
          : "id, codigo, razao_social, nome_fantasia, cnpj_cpf";
      return lerPaginas<Row>((inicio, fim) =>
        client!
          .from(config.partnerTable)
          .select(columns as string)
          .order("razao_social")
          .order("id")
          .range(inicio, fim)
          .abortSignal(signal)
          .returns<Row[]>(),
      );
    },
  });

  const clientesVendasCompartilhadas = useQuery({
    queryKey: [
      "clientes-pedidos-387",
      user?.id,
      (docs.data ?? []).map((d) => d["id"]).join(","),
      selected,
    ],
    enabled:
      !!client &&
      config.table === "pedidos" &&
      permissoes.pode("representantes_vendas_outros_ver") &&
      !roles.includes("admin") &&
      !roles.includes("gestor"),
    queryFn: async ({ signal }) => {
      const ids = [
        ...new Set([
          ...(docs.data ?? []).map((d) => String(d["id"])),
          ...(selected ? [selected] : []),
        ]),
      ];
      const rows: Row[] = [];
      for (let i = 0; i < ids.length; i += 500) {
        const { data, error } = await client!
          .rpc("clientes_dos_pedidos_387", {
            _pedidos: ids.slice(i, i + 500),
          })
          .abortSignal(signal);
        if (error) throw new Error(error.message);
        rows.push(...((data as Row[]) ?? []));
      }
      return rows;
    },
  });
  const parceirosPorId = useMemo(
    () =>
      indexarPrimeiro(
        [...(partners.data ?? []), ...(clientesVendasCompartilhadas.data ?? [])],
        (p) => p["id"],
      ),
    [partners.data, clientesVendasCompartilhadas.data],
  );
  const cadastrosPendentes = useQuery({
    queryKey: ["pessoas", "cadastros-pendentes-pedido", user?.id, roles.slice().sort().join(",")],
    enabled: !!client && config.partnerTable === "clientes",
    refetchInterval: 30_000,
    queryFn: ({ signal }) =>
      lerPaginas<Row>((inicio, fim) =>
        client!
          .from("pessoas")
          .select("id")
          .eq("credito_pendente", true)
          .order("id")
          .range(inicio, fim)
          .abortSignal(signal)
          .returns<Row[]>(),
      ),
  });
  const pessoasPendentes = useMemo(
    () => new Set(cadastrosPendentes.data?.map((p) => p["id"])),
    [cadastrosPendentes.data],
  );
  const clienteCadastroPendente = (id: unknown) => {
    const pessoa = parceirosPorId.get(id)?.["pessoa_id"];
    return !!pessoa && pessoasPendentes.has(pessoa);
  };

  const centros = useQuery({
    queryKey: [...["centros", "options", "documentos"], user?.id, getModalidade()],
    staleTime: 60_000,
    enabled: !!client,
    queryFn: async () => {
      const { data, error } = await client!
        .from("centros")
        .select("id, codigo, nome")
        .eq("ativo", true)
        .order("nome");
      if (error) throw new Error(error.message);
      return (data ?? []) as Row[];
    },
  });

  const rotas = useQuery({
    queryKey: [...["rotas", "options"], user?.id, getModalidade()],
    staleTime: 60_000,
    enabled: !!client && config.table === "pedidos",
    queryFn: async () => {
      const { data, error } = await client!
        .from("rotas")
        .select("id, nome")
        .eq("ativo", true)
        .order("nome");
      if (error) throw new Error(error.message);
      return (data ?? []) as Row[];
    },
  });

  const representantes = useQuery({
    queryKey: [...["representantes", "options", "documentos"], user?.id, getModalidade()],
    staleTime: 60_000,
    enabled: !!client && config.table === "pedidos",
    queryFn: async () => {
      const { data, error } = await client!
        .from("representantes")
        .select("id, nome, profile_id, ativo, centro_id")
        .order("nome");
      if (error) throw new Error(error.message);
      return (data ?? []) as Row[];
    },
  });

  /** Representante vinculado ao login atual (usado como padrão nos pedidos). */
  const meuRepresentante = String(
    representantes.data?.find((r) => r["profile_id"] && r["profile_id"] === user?.id)?.["id"] ?? "",
  );

  const representantesPorId = useMemo(
    () => indexarPrimeiro(representantes.data ?? [], (r) => r["id"]),
    [representantes.data],
  );
  const representanteNome = (id: unknown) => String(representantesPorId.get(id)?.["nome"] ?? "—");

  const podeEntrada = permissoes.pode("pedidos_entrada");
  const formas = useQuery({
    queryKey: [...["formas_pagamento", "options"], getModalidade(), user?.id, podeEntrada],
    enabled: !!client,
    queryFn: async () => {
      const { data, error } = await client!
        .from("formas_pagamento")
        .select("*")
        .eq("ativo", true)
        .order("nome");
      if (error) throw new Error(error.message);
      return ((data ?? []) as Row[]).filter((f) => podeEntrada || !f["com_entrada_404"]);
    },
  });

  const itens = useQuery({
    queryKey: [
      config.itemsTable,
      user?.id,
      roles.slice().sort().join(","),
      selected,
      permissoes.assinatura,
    ],
    enabled: !!client && !!selected,
    queryFn: async ({ signal }) =>
      lerPaginas<Row>((inicio, fim) =>
        client!
          .from(config.itemsTable)
          .select(
            (config.table === "pedidos"
              ? "*, produto_peso:produtos(peso_kg,categoria)"
              : "*") as string,
          )
          .eq(config.parentKey, selected!)
          .order("created_at")
          .order("id")
          .range(inicio, fim)
          .abortSignal(signal)
          .returns<Row[]>(),
      ),
  });

  const idsPedido = useMemo(
    () => (config.table === "pedidos" ? idsConsulta(itens.data ?? [], "produto_id") : null),
    [config.table, itens.data],
  );
  const produtos = useQuery({
    queryKey: [
      ...["produtos", "options", "documentos"],
      user?.id,
      permissoes.assinatura,
      getModalidade(),
      roles.slice().sort().join(","),
      idsPedido,
    ],
    enabled:
      !!client && !!selected && !permissoes.carregando && (idsPedido === null || itens.isSuccess),
    queryFn: async ({ signal }) => {
      const buscar = (ids?: string[]) =>
        lerPaginas<Row>((inicio, fim) => {
          let consulta = client!
            .from("produtos_consulta_324")
            .select(
              "id, codigo, descricao, preco_venda, custo_medio, preco_custo, ultimo_custo, estoque_atual, peso_kg",
            );
          if (ids) consulta = consulta.in("id", ids);
          return consulta.order("descricao").order("id").range(inicio, fim).abortSignal(signal);
        });
      if (idsPedido === null) return buscar();
      const dados: Row[] = [];
      for (let i = 0; i < idsPedido.length; i += 80) {
        dados.push(...(await buscar(idsPedido.slice(i, i + 80))));
      }
      return dados;
    },
  });

  const produtosPorId = useMemo(
    () => indexarPrimeiro(produtos.data ?? [], (p) => p["id"]),
    [produtos.data],
  );
  const negociacoesPreco = useQuery({
    queryKey: ["pedido-item-precos-381", user?.id, selected],
    retry: false,
    enabled: !!client && !!selected && config.table === "pedidos" && roles.includes("admin"),
    queryFn: () =>
      lerPaginas<Row>((inicio, fim) =>
        client!
          .from("pedido_item_precos_381")
          .select("id,item_id,preco_anterior,preco_novo,motivo,alterado_em")
          .eq("pedido_id", selected!)
          .order("alterado_em", { ascending: false })
          .order("id", { ascending: false })
          .range(inicio, fim),
      ),
  });
  const negociacoesPorItem = useMemo(() => {
    const mapa = new Map<string, Row[]>();
    for (const h of negociacoesPreco.data ?? []) {
      const id = String(h["item_id"]);
      const grupo = mapa.get(id) ?? [];
      grupo.push(h);
      mapa.set(id, grupo);
    }
    return mapa;
  }, [negociacoesPreco.data]);

  /** Representante só vê os próprios pedidos; admin/gestor vê todos. */
  const soMeusPedidos =
    config.table === "pedidos" &&
    !!meuRepresentante &&
    !roles.includes("admin") &&
    !roles.includes("gestor") &&
    !permissoes.pode("representantes_vendas_outros_ver");

  const docsSemFiltroStatus = useMemo(() => {
    let list = docs.data ?? [];
    const f = filtros;
    if (soMeusPedidos)
      list = list.filter((d) => String(d["representante_id"] ?? "") === meuRepresentante);
    if (centro) list = list.filter((d) => d["centro_id"] === centro);

    if (f["tipo"]) list = list.filter((d) => String(d["tipo_documento"] ?? "pedido") === f["tipo"]);
    if (f["rota"]) list = list.filter((d) => String(d["rota_id"] ?? "") === f["rota"]);
    if (f["representante"])
      list = list.filter((d) => String(d["representante_id"] ?? "") === f["representante"]);
    if (f["forma"]) list = list.filter((d) => String(d["forma_pagamento_id"] ?? "") === f["forma"]);
    if (f["parceiro"])
      list = list.filter((d) => String(d[config.partnerKey] ?? "") === f["parceiro"]);
    if (f["de"]) list = list.filter((d) => String(d[config.dateField] ?? "") >= f["de"]!);
    if (f["ate"]) list = list.filter((d) => String(d[config.dateField] ?? "") <= f["ate"]!);
    if (f["min"]) list = list.filter((d) => Number(d["total_liquido"] ?? 0) >= Number(f["min"]));
    if (f["max"]) list = list.filter((d) => Number(d["total_liquido"] ?? 0) <= Number(f["max"]));
    const termo = (f["busca"] ?? "").trim().toLowerCase();
    if (termo) {
      list = list.filter((d) => {
        const parceiro = String(
          parceirosPorId.get(d[config.partnerKey])?.["razao_social"] ?? "",
        ).toLowerCase();
        return (
          String(d["numero"] ?? "").includes(termo) ||
          parceiro.includes(termo) ||
          String(d["observacoes"] ?? "")
            .toLowerCase()
            .includes(termo)
        );
      });
    }
    return list;
  }, [
    docs.data,
    filtros,
    centro,
    parceirosPorId,
    config.partnerKey,
    config.dateField,
    soMeusPedidos,
    meuRepresentante,
  ]);

  const filtroStatus = filtros["status"] ?? "";
  const statusMarcados = useMemo(() => statusSelecionados(filtroStatus), [filtroStatus]);
  const docsFiltrados = useMemo(
    () =>
      statusMarcados.size === 0
        ? docsSemFiltroStatus
        : docsSemFiltroStatus.filter((d) =>
            statusMarcados.has(
              config.table === "pedidos" ? statusVisivelPedido(d, hoje) : String(d["status"]),
            ),
          ),
    [docsSemFiltroStatus, statusMarcados, config.table, hoje],
  );

  const statusOptions = useMemo(() => {
    const set = new Set(
      (docs.data ?? []).map((d) =>
        config.table === "pedidos" ? statusVisivelPedido(d, hoje) : String(d["status"]),
      ),
    );
    return [...set]
      .sort((a, b) =>
        config.table === "pedidos"
          ? ordemStatusPedido(a) - ordemStatusPedido(b) ||
            nomeStatusPedido(a).localeCompare(nomeStatusPedido(b), "pt-BR")
          : a.localeCompare(b),
      )
      .map((s) => ({ value: s, label: config.table === "pedidos" ? nomeStatusPedido(s) : s }));
  }, [docs.data, config.table, hoje]);

  const pagina = useListaPaginada(docsFiltrados, [config.table, centro, getModalidade(), filtros]);
  const totalFiltrado = useMemo(
    () => docsFiltrados.reduce((s, d) => s + Number(d["total_liquido"] ?? 0), 0),
    [docsFiltrados],
  );

  const selectedFromList = docs.data?.find((d) => d["id"] === selected);
  const selectedDoc = useQuery({
    queryKey: [
      config.table,
      "selecionado",
      user?.id,
      roles.slice().sort().join(","),
      selected,
      permissoes.assinatura,
    ],
    refetchInterval: config.table === "pedidos" ? 30_000 : false,
    enabled: !!client && !!selected && !selectedFromList && !docs.isPending,
    queryFn: async () => {
      const { data, error } = await client!
        .from(config.table)
        .select("*")
        .eq("id", selected!)
        .maybeSingle();
      if (error) throw new Error("Não foi possível carregar o documento selecionado.");
      return data as Row | null;
    },
  });
  const documento = selectedFromList ?? selectedDoc.data ?? null;
  const acompanhamento = useAcompanhamentoPedido(
    config.table === "pedidos" && documento ? String(documento["id"]) : "",
  );
  const doc =
    documento &&
    acompanhamento.pode &&
    acompanhamento.data &&
    !acompanhamento.isError &&
    config.table === "pedidos"
      ? {
          ...documento,
          status: acompanhamento.data.status,
          data_entrega: acompanhamento.data.data_entrega,
          tipo_documento: acompanhamento.data.tipo_documento ?? documento["tipo_documento"],
          orcamento_situacao:
            acompanhamento.data.orcamento_situacao ?? documento["orcamento_situacao"],
          orcamento_validade:
            acompanhamento.data.orcamento_validade ?? documento["orcamento_validade"],
          orcamento_data: acompanhamento.data.orcamento_data ?? documento["orcamento_data"],
          orcamento_aceito_em:
            acompanhamento.data.orcamento_aceito_em ?? documento["orcamento_aceito_em"],
        }
      : documento;

  const inter = config.table === "pedidos" && doc?.["modalidade_venda"] === "intermediacao";
  const lojaDocumento = String(doc?.["centro_id"] ?? "");
  /** Quantidades já compradas (NF de entrada pendente de recebimento). */
  const comprados = useQuery({
    queryKey: ["vw_produto_comprado", user?.id, lojaDocumento, getModalidade()],
    enabled: !!client && !!selected && !!lojaDocumento,
    queryFn: async () => {
      const data = await lerPaginas<Row>((inicio, fim) =>
        client!
          .from("vw_produto_comprado")
          .select("produto_id, quantidade_comprada")
          .eq("centro_id", lojaDocumento)
          .order("produto_id")
          .range(inicio, fim),
      );
      const mapa = new Map<string, number>();
      for (const r of (data ?? []) as Row[]) {
        mapa.set(String(r["produto_id"]), Number(r["quantidade_comprada"] ?? 0));
      }
      return mapa;
    },
  });

  useEffect(() => {
    consultaPreco.current++;
    setItem({ ...emptyItem });
    setPromo(null);
    setConsultandoPreco(false);
  }, [lojaDocumento]);
  const catalogoPedido = useQuery({
    queryKey: [...["loja-catalogo", "pedido", user?.id, lojaDocumento], getModalidade()],
    enabled: !!client && config.table === "pedidos" && !!lojaDocumento,
    queryFn: () =>
      lerPaginas<Row>(async (inicio, fim) => {
        const { data, error } = await client!
          .rpc("listar_catalogo_loja_244", { _loja: lojaDocumento, _somente_disponiveis: true })
          .range(inicio, fim);
        return { data: data as Row[] | null, error };
      }),
  });
  const produtosDisponiveis =
    config.table === "pedidos" ? (catalogoPedido.data ?? []) : (produtos.data ?? []);

  const alertasEstoque = useQuery({
    queryKey: [
      "alertas-estoque-pedido-332",
      user?.id,
      selected,
      itens.dataUpdatedAt,
      doc?.["status"],
    ],
    enabled:
      !!client &&
      config.table === "pedidos" &&
      !!selected &&
      itens.isSuccess &&
      !!itens.data?.length,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await client!.rpc("alertas_estoque_pedido_332", {
        _pedido: selected,
      });
      if (error) throw new Error(error.message);
      return (data ?? []) as AlertaEstoquePedido[];
    },
  });
  const representanteSemAdmin = roles.includes("representante") && !roles.includes("admin");
  const conferirEstoqueRepresentante =
    config.table === "pedidos" &&
    doc?.["modalidade_venda"] === "estoque" &&
    doc?.["tipo_documento"] !== "orcamento" &&
    representanteSemAdmin;
  const restringirConfirmacaoEstoque =
    conferirEstoqueRepresentante &&
    (!alertasEstoque.isSuccess ||
      alertasEstoque.isFetching ||
      !!alertasEstoque.data?.some((a) => a.insuficiente));
  const aguardandoCadastro =
    config.table === "pedidos" && clienteCadastroPendente(doc?.["cliente_id"]);
  const restringirConfirmacaoCadastro =
    config.table === "pedidos" &&
    (!cadastrosPendentes.isSuccess || cadastrosPendentes.isFetching || aguardandoCadastro);
  const ehOrcamento = config.table === "pedidos" && doc?.["tipo_documento"] === "orcamento";
  const datasPedido = useQuery({
    queryKey: [
      "datas_pedido_306",
      selected,
      doc?.["status"],
      doc?.["data_pedido"],
      doc?.["ciclo_reabertura_289"],
    ],
    enabled: !!client && config.table === "pedidos" && !!doc && !ehOrcamento,
    queryFn: async () => {
      const r = await client!.rpc("datas_pedido_306", { _pedido: selected });
      if (r.error) throw Error(r.error.message);
      return lerDatasPedido(r.data);
    },
  });
  const reabertoSomenteAdmin =
    config.table === "pedidos" &&
    Number(doc?.["ciclo_reabertura_289"] ?? 0) > 0 &&
    !roles.includes("admin");
  const propostaEditavel =
    !reabertoSomenteAdmin &&
    (!ehOrcamento ||
      (doc != null &&
        statusVisivelPedido(doc) === "orcamento" &&
        permissoes.pode("pedidos_orcamentos")));

  /** Cliente em foco: o do diálogo de novo pedido ou o do documento aberto. */
  const clienteFoco =
    config.partnerTable === "clientes"
      ? String((openNew ? header["partner"] : doc?.["cliente_id"]) ?? "")
      : "";

  const credito = useQuery({
    queryKey: [...["vw_cliente_credito", clienteFoco], getModalidade()],
    enabled: !!client && !!clienteFoco,
    queryFn: async () => {
      const { data, error } = await client!
        .from("vw_cliente_credito")
        .select("*")
        .eq("cliente_id", clienteFoco)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return (data ?? null) as Row | null;
    },
  });

  const creditosDevolucao = useQuery({
    queryKey: [...["creditos_clientes", clienteFoco, doc?.["centro_id"]], getModalidade()],
    enabled: !!client && config.table === "pedidos" && !!clienteFoco,
    queryFn: async () => {
      const query = client!
        .from("creditos_clientes")
        .select("id, valor_original, valor_utilizado, saldo, status, centro_id, devolucao_id")
        .eq("cliente_id", clienteFoco)
        .neq("status", "cancelado")
        .gt("saldo", 0);
      if (doc?.["centro_id"]) query.eq("centro_id", String(doc["centro_id"]));
      const { data, error } = await query.order("created_at", { ascending: false });
      if (error) throw new Error(error.message);
      return (data ?? []) as Row[];
    },
  });

  const titulosAbertos = useQuery({
    queryKey: [...["contas_receber", "abertos", clienteFoco], getModalidade()],
    enabled: !!client && !!clienteFoco,
    queryFn: async () => {
      const { data, error } = await client!
        .from("vw_contas_receber_efetivas_299")
        .select("id, documento, parcela, valor, valor_pago, vencimento, status")
        .eq("cliente_id", clienteFoco)
        .neq("status", "pago")
        .neq("status", "cancelado")
        .order("vencimento")
        .limit(30);
      if (error) throw new Error(error.message);
      return (data ?? []) as Row[];
    },
  });

  const createDoc = useMutation({
    mutationFn: async () => {
      if (config.table === "pedidos" && !permissoes.pode("pedidos_criar"))
        throw new Error("Criar pedidos e orçamentos não está liberado para este usuário.");
      const payload: Record<string, unknown> = {
        [config.partnerKey]: header["partner"] || null,
        [config.dateField]: header["data"] || hojeSaoPaulo(),
        centro_id: header["centro"] || centro || null,
        observacoes: header["observacoes"] || null,
      };
      if (config.table === "compras") {
        payload["nf_numero"] = header["nf"] || null;
        payload["chave_acesso"] = header["chave"] || null;
        payload["valor_impostos"] = Number(header["impostos"] || 0);
      } else {
        payload["rota_id"] = header["rota"] || null;
        payload["previsao_entrega"] = header["previsao"] || null;
        if (header["forma"] && !formas.data?.some((f) => f["id"] === header["forma"]))
          throw new Error("Selecione uma forma de pagamento disponível.");
        payload["forma_pagamento_id"] = header["forma"] || null;
        payload["representante_id"] =
          header["representante"] ||
          representantePadraoDocumento(
            roles,
            parceirosPorId.get(header["partner"])?.["representante_id"],
            meuRepresentante,
          ) ||
          null;
      }
      if (!payload[config.partnerKey]) throw new Error(`Selecione o ${config.partnerLabel}`);
      if (!payload["centro_id"]) {
        throw new Error(
          config.table === "pedidos"
            ? "Informe o centro de custo (cadastre no cliente para vir automático)"
            : "Informe o centro da compra ou selecione um centro no contexto global",
        );
      }
      if (config.table === "pedidos") {
        await conferirRotaRascunhoCliente(
          payload["rota_id"],
          parceirosPorId.get(payload["cliente_id"])?.["pessoa_id"],
          async () => {
            const resultado = await cadastrosPendentes.refetch();
            if (resultado.error || !resultado.data)
              throw new Error("Consulta de cadastro indisponível");
            return resultado.data;
          },
        );
        if (!payload["forma_pagamento_id"])
          throw new Error(
            "Informe a forma de pagamento (defina a condição de pagamento no cliente)",
          );
      }
      if (config.table === "pedidos") {
        const { data, error } = await client!.rpc("criar_documento_modalidade_298", {
          _natureza: header["natureza"] === "orcamento" ? "orcamento" : "pedido",
          _modalidade: header["modalidade"] || "estoque",
          _cliente_id: payload["cliente_id"],
          _centro_id: payload["centro_id"],
          _rota_id: payload["rota_id"],
          _forma_pagamento_id: payload["forma_pagamento_id"],
          _data_pedido: payload["data_pedido"],
          _validade: header["natureza"] === "orcamento" ? header["validade"] : null,
          _observacoes: payload["observacoes"],
          _representante_id: payload["representante_id"] || null,
        });
        if (error) throw new Error(error.message);
        return data as Row;
      }

      const { data, error } = await client!.rpc("criar_compra_rascunho", {
        _fornecedor_id: String(payload["fornecedor_id"]),
        _centro_id: String(payload["centro_id"]),
        _data_entrada: String(payload["data_entrada"]),
        _observacoes: payload["observacoes"] ? String(payload["observacoes"]) : null,
        _nf_numero: payload["nf_numero"] ? String(payload["nf_numero"]) : null,
        _chave_acesso: payload["chave_acesso"] ? String(payload["chave_acesso"]) : null,
        _valor_impostos: Number(payload["valor_impostos"] ?? 0),
      });
      if (error) throw new Error(error.message);
      return data as Row;
    },
    onSuccess: (data) => {
      toast.success("Documento criado — lance os itens e depois a forma de pagamento");
      setOpenNew(false);
      setHeader({});
      setRecemCriado(String(data["id"]));
      setSelected(String(data["id"]));
      atualizarDocumento();
      if (config.table === "pedidos") {
        queryClient.invalidateQueries({ queryKey: ["vw_margem_pedido_209"] });
        queryClient.invalidateQueries({ queryKey: ["margem-produtos"] });
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const [creditoAplicacao, setCreditoAplicacao] = useState("");

  const creditoDisponivelDevolucao = (creditosDevolucao.data ?? []).reduce(
    (sum, c) => sum + Number(c["saldo"] ?? 0),
    0,
  );

  const creditoAplicadoPedido = useQuery({
    queryKey: ["credito_aplicacoes", selected],
    enabled: !!client && config.table === "pedidos" && !!selected,
    queryFn: async () => {
      const { data, error } = await client!
        .from("creditos_clientes_aplicacoes")
        .select("id, credito_id, valor, status")
        .eq("pedido_id", selected!);
      if (error) throw new Error(error.message);
      return (data ?? []) as Row[];
    },
  });

  const cancelarCreditoPedido = useMutation({
    mutationFn: async (aplicacaoId: string) => {
      const { error } = await client!.rpc("cancelar_aplicacao_credito", {
        _aplicacao_id: aplicacaoId,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Aplicação de crédito cancelada");
      queryClient.invalidateQueries({ queryKey: ["creditos_clientes"] });
      queryClient.invalidateQueries({ queryKey: ["credito_aplicacoes", selected] });
      atualizarDocumento();
      if (config.table === "pedidos") {
        queryClient.invalidateQueries({ queryKey: ["vw_margem_pedido_209"] });
        queryClient.invalidateQueries({ queryKey: ["margem-produtos"] });
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const aplicarCreditoPedido = useMutation({
    mutationFn: async () => {
      if (!selected || !doc) throw new Error("Selecione um pedido");
      const valor = Number(creditoAplicacao || 0);
      if (valor <= 0) throw new Error("Informe o valor do crédito");
      const { error } = await client!.rpc("aplicar_creditos_cliente_pedido", {
        _pedido_id: selected,
        _valor: valor,
        _chave_idempotencia: crypto.randomUUID(),
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Crédito reservado no pedido");
      setCreditoAplicacao("");
      queryClient.invalidateQueries({ queryKey: ["creditos_clientes"] });
      queryClient.invalidateQueries({ queryKey: ["credito_aplicacoes", selected] });
      atualizarDocumento();
      if (config.table === "pedidos") {
        queryClient.invalidateQueries({ queryKey: ["vw_margem_pedido_209"] });
        queryClient.invalidateQueries({ queryKey: ["margem-produtos"] });
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const [pagamento, setPagamento] = useState<Record<string, string>>({});
  const versaoDocumento = doc?.["updated_at"];
  const [revisaoPagamento, guardarRevisao] = useState<unknown>(null);
  useEffect(() => {
    setPagamento({});
    guardarRevisao(null);
  }, [selected]);
  useEffect(() => {
    if (!Object.keys(pagamento).length) guardarRevisao(null);
    else if (revisaoPagamento === null && versaoDocumento) guardarRevisao(versaoDocumento);
  }, [pagamento, versaoDocumento, revisaoPagamento]);

  const savePagamento = useMutation({
    mutationFn: async () => {
      if (!doc) throw new Error("Selecione um documento");
      if (pagamentoRestrito || (pagamento["forma"] && !formaSelecionada))
        throw new Error("Condição de pagamento restrita.");
      if (revisaoPagamento) {
        const leitura = await client!
          .from(config.table)
          .select("updated_at")
          .eq("id", String(doc["id"]))
          .maybeSingle();
        if (leitura.error || !leitura.data)
          throw new Error("Não foi possível verificar a versão do documento.");
        if (leitura.data.updated_at !== revisaoPagamento)
          throw new Error(
            "O documento mudou durante a edição. Reabra e confira o pagamento antes de salvar.",
          );
      }
      const patch: Record<string, unknown> = {
        forma_pagamento_id: pagamento["forma"] ?? doc["forma_pagamento_id"] ?? null,
        frete_valor: Number(pagamento["frete"] ?? doc["frete_valor"] ?? 0),
        desconto_valor: Number(pagamento["desconto"] ?? doc["desconto_valor"] ?? 0),
      };
      if (config.table === "pedidos") {
        patch["comissao_percentual"] = Number(
          pagamento["comissao"] ?? doc["comissao_percentual"] ?? 0,
        );
      }
      if (config.table === "pedidos") {
        if (
          comEntrada &&
          (pagamento["entrada"] === "" ||
            (entradaInformada !== null &&
              (!Number.isFinite(entradaInformada) ||
                entradaInformada <= 0 ||
                Number(entradaInformada.toFixed(2)) !== entradaInformada)))
        )
          throw new Error("Informe o valor da entrada ou escolha Dividir igualmente.");
        const { error } = await client!.rpc(
          comEntrada ? "salvar_pagamento_404" : "atualizar_pedido_comercial",
          {
            ...(comEntrada ? { _entrada: entradaInformada } : {}),
            _pedido_id: String(doc["id"]),
            _forma_pagamento_id: String(patch["forma_pagamento_id"]),
            _frete_valor: Number(patch["frete_valor"] ?? 0),
            _desconto_valor: Number(patch["desconto_valor"] ?? 0),
            _comissao_percentual: Number(patch["comissao_percentual"] ?? 0),
          },
        );
        if (error) throw new Error(error.message);
      } else {
        const { error } = await client!.rpc("atualizar_compra_comercial", {
          _compra_id: String(doc["id"]),
          _forma_pagamento_id: patch["forma_pagamento_id"]
            ? String(patch["forma_pagamento_id"])
            : null,
          _frete_valor: Number(patch["frete_valor"] ?? 0),
          _desconto_valor: Number(patch["desconto_valor"] ?? 0),
        });
        if (error) throw new Error(error.message);
      }
    },
    onSuccess: () => {
      toast.success("Forma de pagamento salva");
      setPagamento({});
      atualizarDocumento();
      if (config.table === "pedidos") {
        queryClient.invalidateQueries({ queryKey: ["vw_margem_pedido_209"] });
        queryClient.invalidateQueries({ queryKey: ["margem-produtos"] });
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });

  function pickForma(id: string) {
    setPagamento((s) => {
      const novo: Record<string, string> = { ...s, forma: id };
      delete novo["entrada"];
      return novo;
    });
  }

  const formaSelecionada =
    formas.data?.find(
      (f) => f["id"] === (pagamento["forma"] ?? doc?.["forma_pagamento_id"] ?? ""),
    ) ?? null;

  const mesmaForma =
    pagamento["forma"] === undefined || pagamento["forma"] === doc?.["forma_pagamento_id"];
  const pagamentoRestrito = !!doc?.["com_entrada_404"] && !podeEntrada;
  const comEntrada =
    podeEntrada &&
    config.table === "pedidos" &&
    !!formaSelecionada &&
    (mesmaForma && doc?.["com_entrada_404"] != null
      ? !!doc["com_entrada_404"]
      : !!formaSelecionada["com_entrada_404"]);
  const entradaSalva = mesmaForma ? doc?.["entrada_valor_404"] : null;
  const entradaBloqueada =
    Number(doc?.["ciclo_reabertura_289"] ?? 0) > 0 && !roles.includes("admin");
  const entradaTexto =
    pagamento["entrada"] ?? (entradaSalva == null ? "auto" : String(entradaSalva));
  const entradaInformada = entradaTexto === "auto" ? null : Number(entradaTexto);
  const creditosUsados = (creditoAplicadoPedido.data ?? [])
    .filter((c) => ["reservado", "aplicado"].includes(String(c["status"])))
    .reduce((s, c) => s + Number(c["valor"]), 0);
  const saldoVenda = Number(doc?.["total_liquido"] ?? 0) - creditosUsados;
  const plano = planoEntrada(
    saldoVenda,
    Number(formaSelecionada?.["parcelas_padrao"] ?? 1),
    entradaInformada,
  );

  /** Prévia das parcelas conforme a forma de pagamento escolhida. */
  const previaParcelas = (() => {
    if (
      !doc ||
      !formaSelecionada ||
      (config.table === "pedidos" && !ehOrcamento && !datasPedido.data)
    )
      return [];
    const total = Number(doc["total_liquido"] ?? 0);
    const qtd = Math.max(1, Number(formaSelecionada["parcelas_padrao"] ?? 1));
    const dias1 = Number(formaSelecionada["dias_primeira_parcela"] ?? 0);
    const intervalo = Number(formaSelecionada["intervalo_dias"] ?? 0);
    const base =
      config.table === "pedidos"
        ? ehOrcamento
          ? hojeSaoPaulo()
          : datasPedido.data!.data_base_previa
        : String(doc[config.dateField] ?? hojeSaoPaulo()).slice(0, 10);
    if (comEntrada) return plano.parcelas(base, dias1, intervalo);
    const valor = Math.round((total / qtd) * 100) / 100;
    let saldo = total;
    const list: { parcela: number; valor: number; vencimento: string }[] = [];
    for (let n = 1; n <= qtd; n++) {
      const v = n === qtd ? Math.round(saldo * 100) / 100 : valor;
      saldo = Math.round((saldo - v) * 100) / 100;
      const vencimento = deslocarDataISO(base, dias1 + (n - 1) * intervalo);
      list.push({ parcela: n, valor: v, vencimento });
    }
    return list;
  })();

  const previaCompra =
    config.table === "compras"
      ? calcularItemCompra(item.quantidade, item.preco, item.frete, item.ipi)
      : null;

  const addItem = useMutation({
    mutationFn: async () => {
      if (config.table === "pedidos" && !permissoes.pode("pedidos_itens_editar"))
        throw new Error("Edição de itens bloqueada para sua conta.");
      if (!selected) throw new Error("Selecione um documento");
      if (!item.produto_id) throw new Error("Selecione o produto");
      if (consultandoPreco) throw new Error("Aguarde a consulta do preço da loja");
      const payload: Record<string, unknown> = {
        [config.parentKey]: selected,
        produto_id: item.produto_id,
        quantidade: Number(item.quantidade || 0),
        [config.itemPriceField]: Number(item.preco || 0),
      };
      if (config.itemsTable === "pedido_itens") {
        payload["desconto_percentual"] = Number(item.desconto || 0);
      } else {
        payload["lote"] = item.lote || null;
        payload["validade"] = item.validade || null;
      }
      if (config.table === "pedidos") {
        const { error } = await client!.rpc("adicionar_item_pedido", {
          _pedido_id: selected,
          _produto_id: String(payload["produto_id"]),
          _quantidade: Number(payload["quantidade"]),
          _preco_unitario: Number(payload["preco_unitario"]),
          _desconto_percentual: Number(payload["desconto_percentual"] ?? 0),
        });
        if (error) throw new Error(error.message);
      } else {
        const { error } = await client!.rpc("adicionar_item_compra_375", {
          _compra_id: selected,
          _produto_id: String(payload["produto_id"]),
          _quantidade: Number(payload["quantidade"]),
          _custo_unitario: Number(payload["custo_unitario"]),
          _frete_unitario: Number(item.frete || 0),
          _ipi_percentual: Number(item.ipi || 0),
          _lote: payload["lote"] ? String(payload["lote"]) : null,
          _validade: payload["validade"] ? String(payload["validade"]) : null,
        });
        if (error) throw new Error(error.message);
      }
    },
    onSuccess: () => {
      setItem({ ...emptyItem });
      queryClient.invalidateQueries({
        queryKey: [config.itemsTable, user?.id, roles.slice().sort().join(","), selected],
      });
      if (config.table === "pedidos") {
        queryClient.invalidateQueries({ queryKey: ["desconto_peso_pedido", selected] });
      }
      atualizarDocumento();
      if (config.table === "pedidos") {
        queryClient.invalidateQueries({ queryKey: ["vw_margem_pedido_209"] });
        queryClient.invalidateQueries({ queryKey: ["margem-produtos"] });
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const updateItem = useMutation({
    mutationFn: async (patch: { id: string; values: Record<string, number> }) => {
      if (config.table === "pedidos" && !permissoes.pode("pedidos_itens_editar"))
        throw new Error("Edição de itens bloqueada para sua conta.");
      if (config.table === "pedidos") {
        const { error } = await client!.rpc("atualizar_item_pedido_parcial_381", {
          _item_id: patch.id,
          _quantidade: patch.values["quantidade"] ?? null,
          _preco_unitario: patch.values["preco_unitario"] ?? null,
          _desconto_percentual: patch.values["desconto_percentual"] ?? null,
        });
        if (error) throw new Error(error.message);
      } else {
        const { error } = await client!.rpc("atualizar_item_compra_375", {
          _item_id: patch.id,
          _quantidade: patch.values["quantidade"] ?? null,
          _custo_unitario: patch.values["custo_unitario"] ?? null,
          _frete_unitario: patch.values["frete_unitario"] ?? null,
          _ipi_percentual: patch.values["ipi_percentual"] ?? null,
        });
        if (error) throw new Error(error.message);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [config.itemsTable, user?.id, roles.slice().sort().join(","), selected],
      });
      if (config.table === "pedidos") {
        queryClient.invalidateQueries({ queryKey: ["desconto_peso_pedido", selected] });
      }
      atualizarDocumento();
      if (config.table === "pedidos") {
        queryClient.invalidateQueries({ queryKey: ["vw_margem_pedido_209"] });
        queryClient.invalidateQueries({ queryKey: ["margem-produtos"] });
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const removeItem = useMutation({
    mutationFn: async (id: string) => {
      if (config.table === "pedidos" && !permissoes.pode("pedidos_itens_editar"))
        throw new Error("Edição de itens bloqueada para sua conta.");
      if (config.table === "pedidos") {
        const { error } = await client!.rpc("remover_item_pedido", { _item_id: id });
        if (error) throw new Error(error.message);
      } else {
        const { error } = await client!.rpc("remover_item_compra", { _item_id: id });
        if (error) throw new Error(error.message);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [config.itemsTable, user?.id, roles.slice().sort().join(","), selected],
      });
      if (config.table === "pedidos") {
        queryClient.invalidateQueries({ queryKey: ["desconto_peso_pedido", selected] });
      }
      atualizarDocumento();
      if (config.table === "pedidos") {
        queryClient.invalidateQueries({ queryKey: ["vw_margem_pedido_209"] });
        queryClient.invalidateQueries({ queryKey: ["margem-produtos"] });
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const efetivar = useMutation({
    mutationFn: async (): Promise<string | null> => {
      if (config.table === "pedidos" && !permissoes.pode("pedidos_confirmar"))
        throw new Error("Confirmação bloqueada para sua conta.");
      if (config.table === "compras" && precificacaoPendente)
        throw new Error("Salve os preços planejados antes de receber a compra");

      if (config.table === "pedidos" && doc) {
        if (ehOrcamento)
          throw new Error(
            "Registre o aceite do orçamento antes da aprovação e confirmação da venda",
          );
        if (edicaoPendente || pagamentoAlterado || intermediacaoPendente)
          throw new Error(
            "Aguarde o salvamento dos itens e salve as alterações de pagamento antes de confirmar.",
          );
        if (comEntrada && !creditoAplicadoPedido.isSuccess)
          throw new Error("Aguarde a conferência dos créditos do pedido.");
        if (comEntrada && !plano.valido)
          throw new Error("Revise o valor da entrada e o saldo das parcelas.");
        const pendencias = conferirPedido(doc as PedidoConferencia, itens.data ?? []);
        if (pendencias.length) throw new Error(pendencias.join(" "));
        if (!doc["centro_id"]) throw new Error("Informe o centro de custo do pedido");
        if (!doc["rota_id"]) throw new Error("Informe a rota de entrega do pedido");
        if (!doc["forma_pagamento_id"]) throw new Error("Informe a forma de pagamento do pedido");
        if (conferirEstoqueRepresentante) {
          const { data, error } = await client!.rpc("alertas_estoque_pedido_332", {
            _pedido: selected,
          });
          if (error) throw new Error(error.message);
          if ((data as AlertaEstoquePedido[] | null)?.some((a) => a.insuficiente))
            throw new Error(
              "Estoque insuficiente. Imprima o pedido ou envie para aprovação comercial.",
            );
        }
        // Regras de crédito: bloqueios mandam o pedido direto para aprovação.
        if (String(doc["status"]) !== "aprovado") {
          const { data: val, error: vErr } = await client!.rpc("validar_pedido", {
            _pedido_id: selected,
          });
          if (vErr) throw new Error(vErr.message);
          const bloqueios = ((val ?? []) as { nivel: string; mensagem: string }[]).filter(
            (v) => v.nivel === "bloqueio",
          );
          if (bloqueios.length > 0) {
            const { error: aErr } = await client!.rpc("avancar_pedido", {
              _pedido_id: selected,
              _novo_status: "aguardando_aprovacao",
            });
            if (aErr) throw new Error(aErr.message);
            return bloqueios.map((b) => b.mensagem).join(" | ");
          }
        }
      }
      const args =
        config.rpc === "confirmar_pedido" ? { _pedido_id: selected } : { _compra_id: selected };
      const { error } = await client!.rpc(config.rpc, args);
      if (error) throw new Error(error.message);
      return null;
    },
    onSuccess: (motivo) => {
      if (motivo) toast.warning(`Pedido enviado para aprovação: ${motivo}`, { duration: 8000 });
      else
        toast.success(
          inter
            ? "Intermediação confirmada — financeiro atualizado, sem movimentar estoque da loja"
            : `${config.rpcLabel} concluído — estoque e financeiro atualizados`,
        );
      queryClient.invalidateQueries();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  /** Compra feita, mercadoria ainda não recebida. */
  const marcarComprado = useMutation({
    mutationFn: async () => {
      const { error } = await client!.rpc("marcar_compra_comprada", { _compra_id: selected });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Compra marcada como comprada — aguardando o recebimento");
      queryClient.invalidateQueries();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const cancelar = useMutation({
    mutationFn: async () => {
      if (config.table === "pedidos") {
        throw new Error("Use a ação de cancelamento administrativo com motivo.");
      } else {
        const { error } = await client!.rpc("cancelar_compra", { _compra_id: selected });
        if (error) throw new Error(error.message);
      }
    },
    onSuccess: () => {
      toast.success("Documento cancelado");
      queryClient.invalidateQueries();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  /** Fluxo de status do pedido: próximos passos permitidos. */
  const proximosStatus: Record<string, { status: string; label: string }[]> = {
    rascunho: [{ status: "aguardando_aprovacao", label: "Enviar para aprovação" }],
    digitacao: [{ status: "aguardando_aprovacao", label: "Enviar para aprovação" }],
    aguardando_aprovacao: [
      { status: "aprovado", label: "Aprovar" },
      { status: "recusado", label: "Recusar" },
    ],
  };

  const avancar = useMutation({
    mutationFn: async (novo: string) => {
      const { error } = await client!.rpc("avancar_pedido", {
        _pedido_id: selected,
        _novo_status: novo,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Status do pedido atualizado");
      queryClient.invalidateQueries();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  /** Aprovação comercial automática (crédito, títulos, estoque, margem, desconto). */
  const validacao = useQuery({
    queryKey: ["validar_pedido", selected],
    enabled: !!client && !!selected && config.table === "pedidos",
    queryFn: async () => {
      const { data, error } = await client!.rpc("validar_pedido", { _pedido_id: selected });
      if (error) throw new Error(error.message);
      return (data ?? []) as { nivel: string; mensagem: string }[];
    },
  });

  /** Desconto escalonado por peso (kg) dos itens do pedido. */
  const descontoPeso = useQuery({
    queryKey: ["desconto_peso_pedido", selected],
    enabled: !!client && !!selected && config.table === "pedidos",
    queryFn: async () => {
      const { data, error } = await client!.rpc("desconto_peso_pedido", { _pedido_id: selected });
      if (error) throw new Error(error.message);
      const info = (Array.isArray(data) ? data[0] : data) as
        | {
            peso_total: number;
            faixa_nome: string | null;
            percentual: number;
            desconto_valor: number;
          }
        | undefined;
      return info ?? null;
    },
  });

  const aplicarDescontoPeso = useMutation({
    mutationFn: async () => {
      const { error } = await client!.rpc("aplicar_desconto_peso", { _pedido_id: selected });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Desconto por peso aplicado ao pedido");
      setPagamento((s) => {
        const { desconto: _ignored, ...rest } = s;
        return rest;
      });
      queryClient.invalidateQueries();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  /**
   * Preço do item: em pedidos vale o preço vigente da promoção (tabela de preço
   * dentro do período de vigência para o cliente/UF). Sem promoção vigente,
   * usa o preço-base configurado na loja do documento.
   */
  async function pickProduto(id: string) {
    const p = produtosDisponiveis.find((x) => x["id"] === id);
    const sequencia = ++consultaPreco.current;
    const base = Number(
      (config.table === "pedidos" ? p?.["preco_venda"] : p?.["custo_medio"]) ?? 0,
    );
    setItem((s) => ({ ...s, produto_id: id, preco: String(base) }));
    setPromo(null);
    if (config.table !== "pedidos" || !id || !client) {
      setConsultandoPreco(false);
      return;
    }
    setConsultandoPreco(true);
    const { data, error } = await client.rpc("preco_item_pedido_244", {
      _produto: id,
      _pedido: selected,
    });
    if (sequencia !== consultaPreco.current) return;
    setConsultandoPreco(false);
    if (error) {
      setItem((s) => ({ ...s, produto_id: "", preco: "" }));
      toast.error(error.message);
      return;
    }
    const info = (Array.isArray(data) ? data[0] : data) as
      | {
          preco: number;
          tabela_nome: string | null;
          vigencia_fim: string | null;
          promocao: boolean;
        }
      | undefined;
    const vigente = Number(info?.preco ?? 0);
    if (!info || !Number.isFinite(vigente) || vigente < 0) {
      setItem((s) => ({ ...s, produto_id: "", preco: "" }));
      toast.error("Não foi possível obter o preço desta loja.");
      return;
    }
    setItem((s) => (s.produto_id === id ? { ...s, preco: String(vigente) } : s));
    if (info?.promocao && vigente !== base) {
      setPromo({
        preco: vigente,
        nome: String(info.tabela_nome ?? "Promoção"),
        fim: info.vigencia_fim ?? null,
      });
    }
  }

  /** Ao escolher o cliente, traz rota, centro de custo e forma de pagamento do cadastro dele. */
  function pickPartner(id: string) {
    const p = parceirosPorId.get(id);
    const condicao = String(p?.["condicao_pagamento"] ?? "")
      .trim()
      .toLowerCase();
    const formaCliente = condicao
      ? formas.data?.find((f) => String(f["nome"]).trim().toLowerCase() === condicao)
      : undefined;
    setHeader((h) => ({
      ...h,
      partner: id,
      ...(config.table === "pedidos"
        ? {
            rota: String(p?.["rota_id"] ?? ""),
            centro: String(p?.["centro_id"] ?? h["centro"] ?? ""),
            forma: String(formaCliente?.["id"] ?? ""),
            representante: representantePadraoDocumento(
              roles,
              p?.["representante_id"],
              meuRepresentante,
            ),
          }
        : {}),
    }));
  }

  const creditoPainel = (() => {
    if (config.partnerTable !== "clientes" || !clienteFoco) return null;
    const c = credito.data;
    const limite = Number(c?.["limite_credito"] ?? 0);
    const aberto = Number(c?.["em_aberto"] ?? 0);
    const disponivel = Number(c?.["limite_disponivel"] ?? limite - aberto);
    const vencido = Number(c?.["vencido"] ?? 0);
    return (
      <div className="rounded-lg border border-border bg-card p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Situação de crédito do cliente
        </p>
        <div className="mt-2 grid gap-3 sm:grid-cols-4">
          <div>
            <p className="text-xs text-muted-foreground">Limite</p>
            <p className="text-sm font-semibold">{brl(limite)}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Em aberto</p>
            <p className="text-sm font-semibold">{brl(aberto)}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Disponível</p>
            <p className={`text-sm font-semibold ${disponivel < 0 ? "text-destructive" : ""}`}>
              {brl(disponivel)}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Vencido</p>
            <p className={`text-sm font-semibold ${vencido > 0 ? "text-destructive" : ""}`}>
              {brl(vencido)}
            </p>
          </div>
        </div>
        {(titulosAbertos.data ?? []).length > 0 ? (
          <div className="mt-3 overflow-hidden rounded-md border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Parcela</TableHead>
                  <TableHead>Vencimento</TableHead>
                  <TableHead className="text-right">Saldo</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {titulosAbertos.data!.map((t) => {
                  const saldo = Number(t["valor"] ?? 0) - Number(t["valor_pago"] ?? 0);
                  const venc = String(t["vencimento"] ?? "");
                  const atrasado = venc < hojeSaoPaulo();
                  return (
                    <TableRow key={String(t["id"])}>
                      <TableCell>
                        {String(t["documento"] ?? "—")}/{String(t["parcela"] ?? 1)}
                      </TableCell>
                      <TableCell className={atrasado ? "text-destructive" : ""}>
                        {dataBr(venc)}
                      </TableCell>
                      <TableCell className="text-right">{brl(saldo)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        ) : (
          <p className="mt-3 text-xs text-muted-foreground">
            Nenhuma parcela em aberto para este cliente.
          </p>
        )}
      </div>
    );
  })();

  const partnerName = (id: unknown) => String(parceirosPorId.get(id)?.["razao_social"] ?? "—");
  const produtoCodigo = (id: unknown) =>
    String(produtosPorId.get(id)?.["codigo"] ?? "").trim() || "—";
  const produtoName = (id: unknown) => String(produtosPorId.get(id)?.["descricao"] ?? "—");
  const produtoPeso = (id: unknown) => Number(produtosPorId.get(id)?.["peso_kg"] ?? 0);
  const pesoItem = (it: Row) =>
    Number(
      (it["produto_peso"] as { peso_kg?: number } | null)?.peso_kg ?? produtoPeso(it["produto_id"]),
    ) * Number(it["quantidade"] ?? 0);
  const pesoTotal = (itens.data ?? []).reduce((s, it) => s + pesoItem(it), 0);
  const edicaoPendente =
    intermediacaoPendente ||
    observacoesPendentes ||
    encargosPendentes ||
    addItem.isPending ||
    updateItem.isPending ||
    removeItem.isPending ||
    savePagamento.isPending;
  const pagamentoAlterado =
    !!doc &&
    Object.entries(pagamento).some(([key, value]) => {
      if (key === "entrada")
        return value === "auto"
          ? entradaSalva != null
          : entradaSalva == null || Number(value) !== Number(entradaSalva);
      const column = {
        forma: "forma_pagamento_id",
        frete: "frete_valor",
        desconto: "desconto_valor",
        comissao: "comissao_percentual",
      }[key];
      return column
        ? key === "forma"
          ? value !== String(doc[column] ?? "")
          : Number(value) !== Number(doc[column] ?? 0)
        : false;
    });
  const avisosPedido =
    config.table === "pedidos" && doc && itens.isSuccess
      ? !itens.data?.length && Number(doc["total_itens"] ?? 0) > 0
        ? [
            "O pedido tem valores gravados, mas os itens não foram retornados. Atualize a consulta antes de continuar.",
          ]
        : conferirPedido(doc as PedidoConferencia, itens.data ?? [])
      : [];
  if (intermediacaoPendente)
    avisosPedido.push("Salve ou descarte o item de intermediação antes de confirmar.");
  if (config.table === "pedidos" && pagamentoAlterado)
    avisosPedido.push("Salve as alterações de pagamento antes de confirmar.");
  if (encargosPendentes) avisosPedido.push("Atualize os encargos antes de confirmar.");
  const kg = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} kg`;
  /** Nome da forma com o acréscimo/desconto configurado. */
  const formaLabel = (f: Row) => {
    const acr = Number(f["taxa_percentual"] ?? 0);
    const desc = Number(f["desconto_percentual"] ?? 0);
    const extras = [
      config.table === "pedidos" && f["com_entrada_404"] ? "com entrada" : "",
      acr > 0 ? `+${acr.toLocaleString("pt-BR")}%` : "",
      desc > 0 ? `−${desc.toLocaleString("pt-BR")}%` : "",
    ].filter(Boolean);
    return extras.length ? `${String(f["nome"])} (${extras.join(" ")})` : String(f["nome"]);
  };

  const statusTone = (s: string) => {
    const v = s.toLowerCase();
    if (v.startsWith("cancel")) return "bg-destructive/10 text-destructive";
    if (["faturado", "entregue", "liquidado", "recebido"].includes(v))
      return "bg-primary/15 text-primary";
    if (["aprovado", "confirmado"].includes(v)) return "bg-emerald-500/15 text-emerald-600";
    if (["separacao", "separado", "expedicao", "em_rota"].includes(v))
      return "bg-amber-500/15 text-amber-600";
    return "bg-secondary text-secondary-foreground";
  };
  const fmtDate = dataBr;
  const ticket = docsFiltrados.length ? totalFiltrado / docsFiltrados.length : 0;
  const abertos = docsFiltrados.filter((d) =>
    config.table === "pedidos"
      ? ![
          "entregue",
          "cancelado",
          "recusado",
          "devolvido",
          "orcamento_recusado",
          "orcamento_expirado",
        ].includes(statusVisivelPedido(d, hoje))
      : ["rascunho", "digitacao", "aprovado", "confirmado", "separacao", "separado"].includes(
          String(d["status"]).toLowerCase(),
        ),
  ).length;
  const statusResumo = (() => {
    const m = new Map<string, number>();
    for (const d of config.table === "pedidos" ? docsSemFiltroStatus : docsFiltrados) {
      const k = config.table === "pedidos" ? statusVisivelPedido(d, hoje) : String(d["status"]);
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return [...m.entries()].sort((a, b) =>
      config.table === "pedidos"
        ? ordemStatusPedido(a[0]) - ordemStatusPedido(b[0]) ||
          nomeStatusPedido(a[0]).localeCompare(nomeStatusPedido(b[0]), "pt-BR")
        : b[1] - a[1],
    );
  })();

  const listaVisivel = !selected && !openNew;

  const fechamentoDocumento = doc ? (
    <div
      className="rounded-lg border border-border bg-card p-5"
      aria-label="Finalização do documento"
    >
      {config.table === "pedidos" &&
      podeVerCustosProduto(roles) &&
      (roles.includes("admin") || roles.includes("gestor"))
        ? (() => {
            const custos = (itens.data ?? []).map((it) => {
              const p = produtosPorId.get(it["produto_id"]);
              return {
                ...custoItemPedido(it, p, inter),
                quantidade: Number(it["quantidade"] ?? 0),
              };
            });
            const semCusto = custos.some((c) => c.valor === null);
            const estimado = custos.some((c) => c.estimado);
            const custo = custos.reduce((s, c) => s + c.quantidade * (c.valor ?? 0), 0);
            const venda = Number(doc["total_liquido"] ?? 0);
            const comissao = Number(doc["comissao_valor"] ?? 0);
            const margemItens = (itens.data ?? []).reduce(
              (s, i) => s + Number(i["quantidade"] ?? 0) * Number(i["margem_saca"] ?? 0),
              0,
            );
            const lucro = inter ? margemItens : venda - custo;
            const liquido =
              venda -
              custo -
              comissao -
              Number(doc["custo_frete"] ?? 0) -
              Number(doc["tributos_estimados"] ?? 0) -
              Number(doc["despesas_variaveis"] ?? 0);
            const markup = custo > 0 ? (venda / custo - 1) * 100 : 0;
            const margem = venda > 0 ? (lucro / venda) * 100 : 0;
            const pct = (n: number) =>
              `${n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
            const cards: [string, string, boolean?][] = [
              ["Comissão", brl(comissao)],
              ["Custo", semCusto ? "—" : brl(custo)],
              [
                inter ? "Margem dos itens" : "Lucro bruto",
                semCusto && !inter ? "—" : brl(lucro),
                lucro < 0,
              ],
              [
                inter ? "Resultado após ajustes" : "Lucro líquido estimado",
                semCusto ? "—" : brl(liquido),
                liquido < 0,
              ],
              ["Markup", semCusto ? "—" : pct(markup), markup < 0],
              ["Margem", semCusto && !inter ? "—" : pct(margem), margem < 0],
            ];
            return (
              <div className="mt-4 grid grid-cols-2 gap-2 rounded-lg border border-border bg-muted/30 p-3 sm:grid-cols-3 lg:grid-cols-6">
                {cards.map(([l, v, neg]) => (
                  <div key={l}>
                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{l}</p>
                    <p className={`text-sm font-semibold ${neg ? "text-destructive" : ""}`}>{v}</p>
                  </div>
                ))}
                {estimado && (
                  <p className="col-span-full text-xs text-muted-foreground">
                    {semCusto
                      ? "Custo indisponível para um ou mais itens; resultado dependente do custo não calculado."
                      : "Custo estimado pelo cadastro atual para itens sem custo histórico gravado."}
                  </p>
                )}
              </div>
            );
          })()
        : null}
      {config.table === "pedidos" && (
        <nav
          aria-label="Registros relacionados ao pedido"
          className="no-print mt-4 flex flex-wrap gap-4 text-sm"
        >
          <ReferenciaRegistro tipo="financeiroPedido" id={doc["id"]}>
            Contas a receber deste pedido
          </ReferenciaRegistro>
          <ReferenciaRegistro tipo="boletosPedido" id={doc["id"]}>
            Boletos deste pedido
          </ReferenciaRegistro>
        </nav>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {config.table === "pedidos" ? (
          <ImprimirPedidos
            pedidoIds={[String(doc["id"])]}
            label={ehOrcamento ? "Imprimir orçamento" : "Imprimir pedido"}
          />
        ) : null}
        {config.table === "pedidos" &&
        !ehOrcamento &&
        !["rascunho", "digitacao", "aprovado", "cancelado", "devolvido"].includes(
          String(doc["status"]),
        ) ? (
          <EmitirBoletosPedido
            key={String(doc["id"])}
            pedidoId={String(doc["id"])}
            centroId={String(doc["centro_id"] ?? "")}
          />
        ) : null}
        {config.table === "pedidos" && !ehOrcamento && (
          <ReabrirPedidoDigitacao
            key={`reabrir-${String(doc["id"])}`}
            pedido={String(doc["id"])}
            status={String(doc["status"])}
          />
        )}
        {config.table === "pedidos" && !ehOrcamento && (
          <AcoesCancelamentoPedido
            key={String(doc["id"])}
            pedido={String(doc["id"])}
            criadoPor={
              String(doc["representante_id"] ?? "") === meuRepresentante
                ? String(doc["created_by"] ?? "")
                : ""
            }
            status={String(doc["status"])}
            intermediacao={inter}
          />
        )}
        {!ehOrcamento && !restringirConfirmacaoEstoque && !restringirConfirmacaoCadastro && (
          <Button
            onClick={() => efetivar.mutate()}
            disabled={
              !["rascunho", "digitacao", "aprovado", "comprado"].includes(String(doc["status"])) ||
              efetivar.isPending ||
              (config.table === "pedidos" && !permissoes.pode("pedidos_confirmar")) ||
              (config.table === "compras" && precificacaoPendente) ||
              (config.table === "pedidos" &&
                (edicaoPendente ||
                  itens.isPending ||
                  itens.isError ||
                  itens.isFetching ||
                  avisosPedido.length > 0)) ||
              !canWrite
            }
          >
            {efetivar.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
            {config.rpcLabel}
          </Button>
        )}
        {config.table === "compras" && String(doc["status"]) === "rascunho" ? (
          <Button
            variant="secondary"
            onClick={() => marcarComprado.mutate()}
            disabled={marcarComprado.isPending || !canWrite}
          >
            {marcarComprado.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
            Marcar como comprado
          </Button>
        ) : null}
        {config.table === "pedidos" && doc["status"] === "confirmado" && (
          <SelecionarPedidosLote
            pedidos={[
              {
                id: String(doc["id"]),
                numero: String(doc["numero"]),
                cliente: partnerName(doc["cliente_id"]),
              },
            ]}
          />
        )}
        {config.table === "pedidos" && !ehOrcamento
          ? (proximosStatus[String(doc["status"])] ?? [])
              .filter(
                (s) =>
                  !["aprovado", "recusado"].includes(s.status) ||
                  (cadastrosPendentes.isSuccess &&
                    !aguardandoCadastro &&
                    !representanteSemAdmin &&
                    (roles.includes("admin") || roles.includes("gestor"))),
              )
              .map((s) => (
                <Button
                  key={s.status}
                  variant="secondary"
                  onClick={() => avancar.mutate(s.status)}
                  disabled={
                    avancar.isPending || edicaoPendente || pagamentoAlterado || itens.isFetching
                  }
                >
                  {s.status === "aguardando_aprovacao" && aguardandoCadastro
                    ? "Enviar para aprovação de cadastro"
                    : s.label}
                </Button>
              ))
          : null}
        {config.table !== "pedidos" && !ehOrcamento && (
          <Button
            variant="outline"
            onClick={() => cancelar.mutate()}
            disabled={String(doc["status"]).startsWith("cancel") || cancelar.isPending || !canWrite}
          >
            Cancelar documento
          </Button>
        )}
      </div>

      {aguardandoCadastro && (
        <p
          role="status"
          className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
        >
          {ehOrcamento
            ? "Cadastro do cliente em análise. Você pode preparar e imprimir o orçamento. Ao aceitar, ele será convertido em pedido aguardando aprovação. "
            : "Aguardando aprovação de cadastro. Você pode preencher, imprimir e enviar este pedido para análise. "}{" "}
          Um administrador deve revisar a rota, definir o limite e liberar o cliente em Cadastro
          Unificado antes da aprovação do pedido. A liberação do cadastro não confirma a venda
          automaticamente.
        </p>
      )}
      {config.table === "pedidos" && cadastrosPendentes.isError && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          Não foi possível conferir a aprovação do cadastro.
          <Button variant="outline" onClick={() => void cadastrosPendentes.refetch()}>
            Tentar novamente
          </Button>
        </p>
      )}
      {conferirEstoqueRepresentante && alertasEstoque.data?.some((a) => a.insuficiente) && (
        <p role="status" className="mt-3 text-sm text-amber-800">
          Estoque insuficiente: você pode imprimir e enviar para aprovação comercial. A confirmação
          depende da gestão.
        </p>
      )}
      {config.table === "pedidos" && (validacao.data ?? []).length > 0 ? (
        <div className="mt-4 space-y-1.5 rounded-md border border-border bg-background p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Aprovação comercial
          </p>
          {(validacao.data ?? []).map((v, i) => (
            <p
              key={i}
              className={`text-sm ${
                v.nivel === "bloqueio" ? "text-destructive" : "text-muted-foreground"
              }`}
            >
              {v.nivel === "bloqueio" ? "🔴 BLOQUEIO" : "🟡 Atenção"} — {v.mensagem}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  ) : null;
  return (
    <div className="space-y-6">
      <section className={`space-y-3 ${listaVisivel ? "" : "hidden"}`}>
        <div className="flex min-w-0 flex-wrap justify-end gap-2">
          {config.table === "pedidos" ? (
            <ImprimirPedidos
              pedidoIds={docsFiltrados.map((d) => String(d["id"]))}
              label="Imprimir documentos do filtro"
            />
          ) : null}
          {config.table === "pedidos" && permissoes.pode("pedidos_orcamentos") && (
            <Button
              variant="outline"
              onClick={() => {
                setHeader((h) => ({
                  ...h,
                  natureza: "orcamento",
                  modalidade: "estoque",
                  validade: deslocarDataISO(hoje, 15),
                }));
                setOpenNew(true);
              }}
            >
              Novo orçamento
            </Button>
          )}
          <Button
            onClick={() => {
              setHeader((h) => ({ ...h, natureza: "pedido", modalidade: "estoque" }));
              setOpenNew(true);
            }}
            disabled={!canWrite}
          >
            <Plus className="size-4" /> {config.table === "compras" ? "Nova compra" : "Novo Pedido"}
          </Button>
        </div>

        {config.table === "pedidos" && (
          <FiltroPeriodo
            label="Data do pedido"
            hoje={hoje}
            de={filtros["de"] ?? ""}
            ate={filtros["ate"] ?? ""}
            onChange={setPeriodo}
          />
        )}

        <FilterBar
          periodosRapidos={config.table !== "pedidos"}
          onClear={() => setFiltros(config.table === "pedidos" ? { de: hoje, ate: hoje } : {})}
        >
          <FilterText
            label="Buscar"
            value={filtros["busca"] ?? ""}
            onChange={(v) => setF("busca", v)}
            placeholder={`Nº, ${config.partnerLabel.toLowerCase()} ou observação`}
          />
          {config.table === "pedidos" && (
            <FilterSelect
              label="Tipo de documento"
              value={filtros["tipo"] ?? ""}
              onChange={(v) => setF("tipo", v)}
              options={[
                { value: "pedido", label: "Pedidos" },
                { value: "orcamento", label: "Orçamentos" },
              ]}
            />
          )}
          {config.table === "pedidos" ? (
            <FiltroStatusDocumento
              valor={filtros["status"] ?? ""}
              onChange={(valor) => setF("status", valor)}
              opcoes={statusOptions}
            />
          ) : (
            <FilterSelect
              label="Status"
              value={filtros["status"] ?? ""}
              onChange={(v) => setF("status", v)}
              options={statusOptions}
            />
          )}
          <FilterSelect
            label={config.partnerLabel}
            value={filtros["parceiro"] ?? ""}
            onChange={(v) => setF("parceiro", v)}
            options={(partners.data ?? []).map((p) => ({
              value: String(p["id"]),
              label: String(p["razao_social"]),
              search: [p["codigo"], p["nome_fantasia"], p["cnpj_cpf"]].filter(Boolean).join(" "),
            }))}
          />

          {config.table === "pedidos" ? (
            <>
              <FilterSelect
                label="Rota"
                value={filtros["rota"] ?? ""}
                onChange={(v) => setF("rota", v)}
                options={(rotas.data ?? []).map((r) => ({
                  value: String(r["id"]),
                  label: String(r["nome"]),
                }))}
              />
              <FilterSelect
                label="Representante"
                value={filtros["representante"] ?? ""}
                onChange={(v) => setF("representante", v)}
                options={(representantes.data ?? []).map((r) => ({
                  value: String(r["id"]),
                  label: String(r["nome"]),
                }))}
              />
            </>
          ) : null}
          <FilterSelect
            label="Forma de pagamento"
            value={filtros["forma"] ?? ""}
            onChange={(v) => setF("forma", v)}
            options={(formas.data ?? []).map((f) => ({
              value: String(f["id"]),
              label: String(f["nome"]),
            }))}
          />
          <FilterText
            label={`${config.dateLabel} de`}
            type="date"
            value={filtros["de"] ?? ""}
            onChange={(v) => setF("de", v)}
          />
          <FilterText
            label={`${config.dateLabel} até`}
            type="date"
            value={filtros["ate"] ?? ""}
            onChange={(v) => setF("ate", v)}
          />

          <FilterText
            label="Valor mínimo"
            currency
            type="number"
            value={filtros["min"] ?? ""}
            onChange={(v) => setF("min", v)}
          />
          <FilterText
            label="Valor máximo"
            currency
            type="number"
            value={filtros["max"] ?? ""}
            onChange={(v) => setF("max", v)}
          />
        </FilterBar>

        <div className="grid gap-2 sm:grid-cols-3 sm:max-w-xl">
          {[
            { label: "Documentos", value: String(docsFiltrados.length) },
            {
              label: config.table === "pedidos" ? "Total dos documentos" : "Total",
              value: brl(totalFiltrado),
            },
            { label: "Ticket médio", value: brl(ticket) },
          ].map((k) => (
            <div key={k.label} className="rounded-lg border border-border bg-card px-3 py-2">
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{k.label}</p>
              <p className="break-words text-sm font-semibold">{k.value}</p>
            </div>
          ))}
        </div>

        {statusResumo.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => setF("status", "")}
              className={`rounded-full px-2.5 py-1 text-[11px] transition-colors ${
                !filtros["status"]
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:bg-accent"
              }`}
            >
              Todos (
              {config.table === "pedidos" ? docsSemFiltroStatus.length : docsFiltrados.length})
            </button>
            {statusResumo.map(([s, n]) => (
              <button
                key={s}
                onClick={() =>
                  setF(
                    "status",
                    config.table === "pedidos"
                      ? alternarStatusSelecionado(filtros["status"] ?? "", s)
                      : filtros["status"] === s
                        ? ""
                        : s,
                  )
                }
                aria-pressed={statusMarcados.has(s)}
                className={`rounded-full px-2.5 py-1 text-[11px] capitalize transition-colors ${
                  statusMarcados.has(s)
                    ? "bg-primary text-primary-foreground"
                    : `${statusTone(s)} hover:opacity-80`
                }`}
              >
                {config.table === "pedidos" ? nomeStatusPedido(s) : s.replace(/_/g, " ")} ({n})
              </button>
            ))}
          </div>
        ) : null}

        {config.table === "pedidos" && (
          <div className="flex flex-wrap gap-2">
            <SelecionarPedidosLote
              pedidos={docsFiltrados
                .filter((p) => p["status"] === "confirmado")
                .map((p) => ({
                  id: String(p["id"]),
                  numero: String(p["numero"]),
                  cliente: partnerName(p["cliente_id"]),
                }))}
            />
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          {abertos} em andamento · {docsFiltrados.length} no filtro
        </p>
        {pagina.controles}

        <div className="rounded-lg border border-border bg-card sm:overflow-x-auto">
          {docs.isLoading ? (
            <div className="space-y-2 p-3">
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} className="h-10 animate-pulse rounded-md bg-muted" />
              ))}
            </div>
          ) : docs.isError ? (
            <p className="p-4 text-sm text-destructive">{(docs.error as Error).message}</p>
          ) : docsFiltrados.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm text-muted-foreground">Nenhum documento neste filtro.</p>
              <Button variant="link" onClick={() => setFiltros({})} className="text-xs">
                Limpar filtros
              </Button>
            </div>
          ) : (
            <>
              <Table
                className={`mobile-cards w-full sm:min-w-[720px] text-sm ${config.table === "pedidos" ? "pedidos-list" : ""}`}
              >
                <thead className="border-b border-border bg-muted/40 text-[11px] uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2 text-left font-medium">Nº</th>
                    <th className="px-4 py-2 text-left font-medium">{config.partnerLabel}</th>
                    {config.table === "pedidos" ? (
                      <th className="px-4 py-2 text-left font-medium">Representante</th>
                    ) : null}
                    <th className="px-4 py-2 text-left font-medium">{config.dateLabel}</th>
                    <th className="px-4 py-2 text-left font-medium">Status</th>
                    <th className="px-4 py-2 text-right font-medium">Total</th>
                    {config.table === "pedidos" && (
                      <th className="no-print px-4 py-2 text-right font-medium">Ações</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {pagina.itens.map((d) => {
                    const ativo = selected === d["id"];
                    return (
                      <tr
                        key={String(d["id"])}
                        onClick={() => setSelected(String(d["id"]))}
                        className={`cursor-pointer border-l-2 transition-colors ${
                          ativo
                            ? "border-l-primary bg-accent"
                            : "border-l-transparent hover:border-l-primary/40 hover:bg-accent/50"
                        }`}
                      >
                        <td data-label="Nº" className="px-4 py-2.5 font-semibold">
                          #{String(d["numero"])}
                        </td>
                        <td
                          data-label={config.partnerLabel}
                          className="sm:max-w-[380px] px-4 py-2.5"
                        >
                          <ReferenciaRegistro
                            tipo={config.table === "pedidos" ? "cliente" : "fornecedor"}
                            id={d[config.partnerKey]}
                          >
                            {partnerName(d[config.partnerKey])}
                          </ReferenciaRegistro>
                          {d["modalidade_venda"] === "intermediacao" && (
                            <span className="mt-1 block w-fit rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                              Vendas Intermediação
                            </span>
                          )}
                        </td>
                        {config.table === "pedidos" ? (
                          <td
                            data-label="Representante"
                            className="sm:max-w-[220px] px-4 py-2.5 text-muted-foreground"
                          >
                            {representanteNome(d["representante_id"])}
                          </td>
                        ) : null}
                        <td
                          data-label={config.dateLabel}
                          className="px-4 py-2.5 text-muted-foreground"
                        >
                          {fmtDate(d[config.dateField])}
                        </td>
                        <td data-label="Status" className="px-4 py-2.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-medium capitalize ${statusTone(
                              String(d["status"]),
                            )}`}
                          >
                            {config.table === "pedidos"
                              ? nomeStatusPedido(statusVisivelPedido(d, hoje))
                              : String(d["status"]).replace(/_/g, " ")}
                          </span>
                          {config.table === "pedidos" &&
                            clienteCadastroPendente(d["cliente_id"]) &&
                            ["rascunho", "digitacao", "aguardando_aprovacao"].includes(
                              String(d["status"]),
                            ) && (
                              <span className="mt-1 block text-xs text-amber-800">
                                Aguardando aprovação de cadastro
                              </span>
                            )}
                        </td>
                        <td data-label="Total" className="px-4 py-2.5 text-right font-semibold">
                          {brl(d["total_liquido"])}
                        </td>
                        {config.table === "pedidos" && (
                          <td
                            data-label="Ações"
                            className="no-print px-4 py-2.5 text-right"
                            onClick={(event) => event.stopPropagation()}
                          >
                            <ImprimirPedidos pedidoIds={[String(d["id"])]} compact />
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </>
          )}
        </div>
      </section>

      <section className="space-y-4">
        {!doc ? (
          selected ? (
            <div className="rounded-xl border bg-card p-6 text-sm">
              <p role={selectedDoc.isError ? "alert" : "status"}>
                {docs.isPending || selectedDoc.isPending
                  ? "Carregando documento…"
                  : selectedDoc.isError
                    ? "Não foi possível carregar o documento. Tente atualizar a página."
                    : "Documento não encontrado ou sem acesso."}
              </p>
              <Button className="mt-3" variant="outline" onClick={() => setSelected(null)}>
                Voltar à lista
              </Button>
            </div>
          ) : listaVisivel ? (
            <div className="rounded-lg border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
              Selecione um documento na lista acima ou crie um novo.
            </div>
          ) : null
        ) : (
          <>
            <Button variant="outline" size="sm" onClick={() => setSelected(null)}>
              ← Voltar à lista
            </Button>
            {config.table === "pedidos" &&
              propostaEditavel &&
              recemCriado !== String(doc["id"]) && (
                <RetomarDataPedido
                  key={`retomada-${doc["id"]}`}
                  doc={doc}
                  onChange={() => {
                    atualizarDocumento();
                    void queryClient.invalidateQueries({ queryKey: ["vw_comissoes_detalhe"] });
                    void queryClient.invalidateQueries({ queryKey: ["vw_comissoes_resumo"] });
                  }}
                  onSair={() => setSelected(null)}
                />
              )}

            {config.table === "pedidos" &&
              ["separacao", "separado", "conferido", "faturado", "em_carga", "em_rota"].includes(
                String(doc["status"]),
              ) && (
                <p className="rounded-lg border bg-muted/30 p-3 text-sm">
                  {["separacao", "separado"].includes(String(doc["status"]))
                    ? "Próxima etapa: concluir a separação no menu Separação."
                    : ["conferido", "faturado"].includes(String(doc["status"]))
                      ? "Separação concluída. Próxima etapa: incluir o pedido em Cargas de entrega."
                      : doc["status"] === "em_carga"
                        ? "Pedido incluído na carga. Aguardando o despacho para saída em rota."
                        : "Pedido em rota. O recebimento será formalizado no menu Entregas."}
                </p>
              )}
            {config.table === "pedidos" && <AcompanhamentoPedido acompanhamento={acompanhamento} />}
            {config.table === "pedidos" && !!doc["status_regularizado_em"] && (
              <p className="rounded-lg border bg-muted/30 p-3 text-sm">
                Status regularizado administrativamente. Ocorrência:{" "}
                {dataBr(doc["status_regularizado_data"])}.
                {roles.includes("admin") && (
                  <> Motivo: {String(doc["status_regularizado_motivo"] ?? "—")}</>
                )}
              </p>
            )}
            {config.table === "pedidos" && !ehOrcamento && (
              <div className="rounded-xl border bg-card p-4">
                <h3 className="font-semibold">Datas do pedido</h3>
                {datasPedido.isPending ? (
                  <p className="text-sm text-muted-foreground">Carregando datas...</p>
                ) : datasPedido.error ? (
                  <p role="alert" className="text-sm text-destructive">
                    Não foi possível consultar as datas do pedido. Atualize a tela antes de conferir
                    os prazos.
                  </p>
                ) : (
                  <>
                    <div className="mt-3 grid gap-3 sm:grid-cols-3">
                      <div>
                        <p className="text-xs text-muted-foreground">Data original do pedido</p>
                        <p className="font-medium">{dataBr(datasPedido.data?.data_original)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Data comercial atual</p>
                        <p className="font-medium">{dataBr(datasPedido.data?.data_comercial)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Data da aprovação</p>
                        <p className="font-medium">
                          {datasPedido.data?.data_aprovacao
                            ? dataBr(datasPedido.data.data_aprovacao)
                            : "Aguardando aprovação"}
                        </p>
                      </div>
                    </div>
                    <p className="mt-3 text-xs text-muted-foreground">
                      A aprovação define o mês da comissão e o início dos prazos da condição de
                      pagamento. A data original é preservada ao atualizar a data comercial.
                      Parcelas e boletos já gerados mantêm os vencimentos registrados.
                    </p>
                  </>
                )}
              </div>
            )}
            {config.table === "pedidos" && !ehOrcamento && (
              <RegularizarStatusPedido
                key={String(doc["id"]) + String(doc["status"])}
                pedido={String(doc["id"])}
                status={String(doc["status"])}
                dataPedido={String(doc["data_pedido"] ?? "")}
              />
            )}
            {config.table === "pedidos" && (
              <ModalidadePedido
                key={`modalidade-${String(doc["id"])}`}
                doc={doc}
                editavel={propostaEditavel}
                temItens={(itens.data ?? []).length > 0}
                carregando={itens.isPending}
                pendente={edicaoPendente || pagamentoAlterado}
                onChange={() => {
                  atualizarDocumento();
                  void queryClient.invalidateQueries({ queryKey: ["validar_pedido"] });
                }}
              />
            )}
            {config.table === "pedidos" && (
              <ResumoPedido
                doc={doc}
                peso={pesoTotal}
                avisos={avisosPedido}
                carregando={itens.isPending || itens.isFetching || edicaoPendente}
              />
            )}
            <div className="rounded-lg border border-border bg-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-sm text-muted-foreground">
                    {config.partnerLabel}:{" "}
                    <ReferenciaRegistro
                      tipo={config.table === "pedidos" ? "cliente" : "fornecedor"}
                      id={doc[config.partnerKey]}
                    >
                      {partnerName(doc[config.partnerKey])}
                    </ReferenciaRegistro>
                  </p>
                  <h2 className="text-lg font-semibold">
                    #{String(doc["numero"])} ·{" "}
                    {config.table === "pedidos"
                      ? nomeStatusPedido(statusVisivelPedido(doc))
                      : String(doc["status"])}
                  </h2>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {ehOrcamento ? "Data da proposta" : config.dateLabel}:{" "}
                    {dataBr(doc[config.dateField])} ·{" "}
                    {pagamentoRestrito ? (
                      "Pagamento restrito"
                    ) : (
                      <>
                        {String(doc["parcelas"])}x ·{" "}
                        {String(
                          formas.data?.find((f) => f["id"] === doc["forma_pagamento_id"])?.[
                            "nome"
                          ] ?? "sem forma de pagamento",
                        )}
                      </>
                    )}{" "}
                    ·{" "}
                    {String(
                      centros.data?.find((c) => c["id"] === doc["centro_id"])?.["nome"] ??
                        "sem centro",
                    )}
                    {config.table === "pedidos"
                      ? ` · Representante: ${representanteNome(doc["representante_id"])}`
                      : ""}
                  </p>
                  {config.table === "pedidos" && (
                    <AlterarRepresentantePedido
                      key={String(doc["id"])}
                      doc={doc}
                      representantes={representantes.data ?? []}
                      onChange={atualizarDocumento}
                    />
                  )}
                </div>
                <div className="text-right">
                  <p className="text-xs text-muted-foreground">Itens {brl(doc["total_itens"])}</p>
                  <p className="text-xl font-semibold">{brl(doc["total_liquido"])}</p>
                  {config.table === "pedidos" ? (
                    <>
                      {Number(doc["forma_acrescimo_valor"] ?? 0) > 0 ? (
                        <p className="text-xs text-muted-foreground">
                          Acréscimo da forma {brl(doc["forma_acrescimo_valor"])}
                        </p>
                      ) : null}
                      {Number(doc["forma_desconto_valor"] ?? 0) > 0 ? (
                        <p className="text-xs text-muted-foreground">
                          Desconto da forma −{brl(doc["forma_desconto_valor"])}
                        </p>
                      ) : null}
                      <p className="text-xs text-muted-foreground">Peso total {kg(pesoTotal)}</p>
                      <p className="mt-1 inline-block rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                        {ehOrcamento ||
                        ["rascunho", "digitacao", "aguardando_aprovacao"].includes(
                          String(doc["status"]),
                        )
                          ? "Comissão estimada"
                          : "Sua comissão"}{" "}
                        {brl(doc["comissao_valor"])}
                        {Number(doc["comissao_percentual"] ?? 0) > 0
                          ? ` (${Number(doc["comissao_percentual"]).toLocaleString("pt-BR")}%)`
                          : ""}
                      </p>
                    </>
                  ) : null}
                </div>
              </div>
            </div>

            {config.table === "compras" && fechamentoDocumento}
            {creditoPainel}
            {config.table === "pedidos" &&
            !ehOrcamento &&
            doc["status"] === "rascunho" &&
            clienteFoco ? (
              <div className="rounded-lg border border-border bg-card p-4">
                <h3 className="text-sm font-semibold">Crédito de devoluções</h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Crédito disponível deste cliente no centro do pedido. Ele reduz o valor que será
                  gerado no contas a receber.
                </p>
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <Resumo label="Disponível" value={brl(creditoDisponivelDevolucao)} />
                  <Resumo
                    label="Aplicado neste pedido"
                    value={brl(
                      (creditoAplicadoPedido.data ?? [])
                        .filter((a) => ["reservado", "aplicado"].includes(String(a["status"])))
                        .reduce((sum, a) => sum + Number(a["valor"] ?? 0), 0),
                    )}
                  />
                  <Resumo label="Total do pedido" value={brl(doc["total_liquido"])} />
                </div>
                {(creditoAplicadoPedido.data ?? []).some(
                  (a) => String(a["status"]) === "reservado",
                ) ? (
                  <div className="mt-3 space-y-2">
                    <p className="text-xs font-medium">Reservas deste pedido</p>
                    {(creditoAplicadoPedido.data ?? [])
                      .filter((a) => String(a["status"]) === "reservado")
                      .map((a) => (
                        <div
                          key={String(a["id"])}
                          className="flex items-center justify-between rounded-md border px-3 py-2 text-sm"
                        >
                          <span>{brl(a["valor"])}</span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={cancelarCreditoPedido.isPending}
                            onClick={() => cancelarCreditoPedido.mutate(String(a["id"]))}
                          >
                            Cancelar
                          </Button>
                        </div>
                      ))}
                  </div>
                ) : null}
                {creditoDisponivelDevolucao > 0 ? (
                  <div className="mt-3 flex flex-wrap items-end gap-2">
                    <div className="min-w-0 w-full flex-1 space-y-1.5 sm:min-w-48">
                      <Label>Valor do crédito</Label>
                      <Input
                        currency
                        type="number"
                        min="0.01"
                        step="0.01"
                        max={String(creditoDisponivelDevolucao)}
                        value={creditoAplicacao}
                        onChange={(e) => setCreditoAplicacao(e.target.value)}
                      />
                    </div>
                    <Button
                      variant="secondary"
                      disabled={aplicarCreditoPedido.isPending}
                      onClick={() => aplicarCreditoPedido.mutate()}
                    >
                      {aplicarCreditoPedido.isPending ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : null}
                      Aplicar crédito
                    </Button>
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-muted-foreground">
                    Nenhum crédito de devolução disponível para este cliente neste centro.
                  </p>
                )}
              </div>
            ) : null}

            {inter ? (
              <ItensIntermediacao
                key={`inter-itens-${String(doc["id"])}`}
                doc={doc}
                itens={itens.data ?? []}
                produtos={produtosDisponiveis}
                carregando={itens.isLoading}
                onChange={atualizarDocumento}
                onPendente={setIntermediacaoPendente}
                propostaEditavel={propostaEditavel}
              />
            ) : (
              <>
                {["rascunho", "digitacao"].includes(String(doc["status"])) && propostaEditavel ? (
                  config.table === "compras" ? (
                    <div
                      role="group"
                      aria-label="Inclusão de item da compra"
                      className="@container space-y-3 rounded-lg border bg-muted/30 p-3"
                    >
                      <div className="grid grid-cols-2 items-end gap-2 @min-[600px]:grid-cols-4 @min-[900px]:grid-cols-[minmax(180px,2fr)_minmax(72px,.7fr)_minmax(100px,1fr)_minmax(72px,.7fr)_minmax(100px,1fr)_minmax(110px,1fr)_minmax(120px,1.1fr)_minmax(112px,1fr)]">
                        <div className="col-span-2 min-w-0 space-y-1 @min-[900px]:col-span-1">
                          <Label htmlFor="compra-produto" className="text-xs">
                            Produto
                          </Label>
                          <ProdutoPicker
                            inputId="compra-produto"
                            inputClassName="h-11"
                            produtos={produtosDisponiveis}
                            comprados={comprados.data ?? new Map()}
                            value={item.produto_id}
                            onPick={(id) => pickProduto(id)}
                          />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <Label htmlFor="compra-qtd" className="text-xs">
                            Itens
                          </Label>
                          <Input
                            id="compra-qtd"
                            aria-label="Quantidade de itens"
                            type="number"
                            inputMode="decimal"
                            min="0.001"
                            step="0.001"
                            className="h-11 min-w-0 text-right"
                            value={item.quantidade}
                            onChange={(e) => setItem((s) => ({ ...s, quantidade: e.target.value }))}
                          />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <Label htmlFor="compra-custo" className="text-xs">
                            Compra / item (R$)
                          </Label>
                          <Input
                            id="compra-custo"
                            currency
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="0.0001"
                            className="h-11 min-w-0 text-right"
                            value={item.preco}
                            readOnly={!podeAlterarPreco}
                            onChange={(e) => setItem((s) => ({ ...s, preco: e.target.value }))}
                          />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <Label htmlFor="compra-ipi" className="text-xs">
                            IPI (%)
                          </Label>
                          <Input
                            id="compra-ipi"
                            type="number"
                            min="0"
                            max="100"
                            step="0.0001"
                            inputMode="decimal"
                            className="h-11 min-w-0 text-right"
                            value={item.ipi}
                            onChange={(e) => setItem((s) => ({ ...s, ipi: e.target.value }))}
                          />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <Label htmlFor="compra-frete" className="text-xs">
                            Frete / item (R$)
                          </Label>
                          <Input
                            id="compra-frete"
                            currency
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="0.0001"
                            className="h-11 min-w-0 text-right"
                            value={item.frete}
                            onChange={(e) => setItem((s) => ({ ...s, frete: e.target.value }))}
                          />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <Label htmlFor="compra-final" className="text-xs">
                            Custo final / item
                          </Label>
                          <output
                            id="compra-final"
                            className="flex h-11 items-center justify-end overflow-x-auto whitespace-nowrap rounded-md border bg-primary/5 px-2 text-xs font-semibold tabular-nums text-primary"
                          >
                            {previaCompra ? brl(previaCompra.unitario) : "—"}
                          </output>
                        </div>
                        <div className="min-w-0 space-y-1">
                          <Label htmlFor="compra-total" className="text-xs">
                            Total do item
                          </Label>
                          <output
                            id="compra-total"
                            className="flex h-11 items-center justify-end overflow-x-auto whitespace-nowrap rounded-md border bg-primary/5 px-2 text-xs font-semibold tabular-nums text-primary"
                          >
                            {previaCompra ? brl(previaCompra.total) : "—"}
                          </output>
                        </div>
                        <div className="col-span-2 min-w-0 space-y-1 @min-[900px]:col-span-1">
                          <span className="hidden text-xs font-medium @min-[900px]:block">
                            Ação
                          </span>
                          <Button
                            className="h-11 w-full px-2 text-xs"
                            onClick={() => addItem.mutate()}
                            disabled={addItem.isPending || !previaCompra || !item.produto_id}
                          >
                            Adicionar item
                          </Button>
                        </div>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Custo final = compra + IPI sobre a compra + frete por item. O frete geral da
                        compra é um adicional; não repita nele o frete já informado nos itens.
                      </p>
                      <details className="border-t pt-2 text-sm">
                        <summary className="cursor-pointer text-muted-foreground">
                          Lote e validade (opcional)
                        </summary>
                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                          <div className="space-y-1">
                            <Label htmlFor="compra-lote">Lote</Label>
                            <Input
                              id="compra-lote"
                              value={item.lote}
                              onChange={(e) => setItem((s) => ({ ...s, lote: e.target.value }))}
                            />
                          </div>
                          <div className="space-y-1">
                            <Label htmlFor="compra-validade">Validade</Label>
                            <Input
                              id="compra-validade"
                              type="date"
                              value={item.validade}
                              onChange={(e) => setItem((s) => ({ ...s, validade: e.target.value }))}
                            />
                          </div>
                        </div>
                      </details>
                    </div>
                  ) : (
                    <div className="grid gap-3 rounded-lg border border-border bg-card p-4 sm:grid-cols-2 xl:grid-cols-[minmax(240px,4fr)_1fr_1fr_1fr_auto]">
                      <div className="space-y-1.5">
                        <Label>Produto</Label>
                        {config.table === "pedidos" && catalogoPedido.isError && (
                          <p role="alert" className="text-sm text-destructive">
                            Não foi possível consultar os produtos desta loja:{" "}
                            {catalogoPedido.error.message}
                          </p>
                        )}
                        {config.table === "pedidos" && catalogoPedido.isPending && (
                          <p className="text-sm text-muted-foreground">
                            Carregando produtos da loja…
                          </p>
                        )}
                        <ProdutoPicker
                          produtos={produtosDisponiveis}
                          comprados={comprados.data ?? new Map()}
                          value={item.produto_id}
                          onPick={(id) => pickProduto(id)}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label>Qtd</Label>
                        <Input
                          type="number"
                          step="0.001"
                          value={item.quantidade}
                          onChange={(e) => setItem((s) => ({ ...s, quantidade: e.target.value }))}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label>{config.itemPriceLabel}</Label>
                        <Input
                          currency
                          type="number"
                          step="0.01"
                          value={item.preco}
                          readOnly={!podeAlterarPreco || consultandoPreco}
                          title={
                            podeAlterarPreco ? undefined : "Seu perfil não permite alterar o preço"
                          }
                          onChange={(e) => setItem((s) => ({ ...s, preco: e.target.value }))}
                        />
                        {!podeAlterarPreco ? (
                          <p className="text-[11px] text-muted-foreground">
                            Preço definido pela tabela — seu perfil não permite alterar.
                          </p>
                        ) : null}
                        {promo !== null ? (
                          <p className="text-xs font-medium text-primary">
                            {promo.nome}: {brl(promo.preco)}
                            <br />
                            {promo.fim ? `Válida até ${fmtDate(promo.fim)}` : "Sem data limite"}
                          </p>
                        ) : null}
                      </div>

                      {config.itemsTable === "pedido_itens" ? (
                        <div className="space-y-1.5">
                          <Label>Desc. %</Label>
                          <Input
                            type="number"
                            step="0.01"
                            value={item.desconto}
                            onChange={(e) => setItem((s) => ({ ...s, desconto: e.target.value }))}
                          />
                        </div>
                      ) : (
                        <>
                          <div className="space-y-1.5">
                            <Label>Lote</Label>
                            <Input
                              value={item.lote}
                              onChange={(e) => setItem((s) => ({ ...s, lote: e.target.value }))}
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label>Validade</Label>
                            <Input
                              type="date"
                              value={item.validade}
                              onChange={(e) => setItem((s) => ({ ...s, validade: e.target.value }))}
                            />
                          </div>
                        </>
                      )}
                      <div className="flex items-end">
                        <Button
                          onClick={() => addItem.mutate()}
                          disabled={
                            addItem.isPending ||
                            consultandoPreco ||
                            (config.table === "pedidos" &&
                              (catalogoPedido.isPending || catalogoPedido.isError))
                          }
                        >
                          <Plus className="size-4" /> Item
                        </Button>
                      </div>
                    </div>
                  )
                ) : null}

                {config.table === "pedidos" && alertasEstoque.isError && (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm"
                  >
                    Não foi possível conferir a disponibilidade de estoque. Os itens continuam
                    salvos.
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void alertasEstoque.refetch()}
                    >
                      Atualizar disponibilidade
                    </Button>
                  </div>
                )}
                <div className="overflow-x-auto rounded-lg border border-border bg-card">
                  {itens.isLoading || produtos.isLoading ? (
                    <div className="py-10 text-center text-sm text-muted-foreground">
                      Carregando...
                    </div>
                  ) : itens.isError || produtos.isError ? (
                    <div role="alert" className="space-y-3 p-5 text-sm">
                      <p>
                        Não foi possível carregar os itens ou seus produtos. Isso não significa que
                        foram removidos.
                      </p>
                      <Button
                        variant="outline"
                        onClick={() => void Promise.all([itens.refetch(), produtos.refetch()])}
                      >
                        Tentar carregar itens novamente
                      </Button>
                    </div>
                  ) : (itens.data ?? []).length === 0 ? (
                    <p className="py-10 text-center text-sm text-muted-foreground">
                      {config.table === "pedidos" && Number(doc["total_itens"] ?? 0) > 0
                        ? "Há valores gravados no pedido, mas os itens não foram retornados. Atualize a consulta; não adicione o mesmo item novamente."
                        : "Nenhum item lançado."}
                    </p>
                  ) : (
                    <PrecificacaoCompra
                      key={String(doc["id"])}
                      compra={String(doc["id"])}
                      revisao={JSON.stringify([
                        itens.data,
                        doc["total_itens"],
                        doc["total_liquido"],
                      ])}
                      editavel={
                        config.table === "compras" &&
                        ["rascunho", "comprado"].includes(String(doc["status"]))
                      }
                      onPendencia={setPrecificacaoPendente}
                    >
                      <Table
                        className={`mobile-cards ${config.table === "compras" ? "compras-itens" : ""}`}
                      >
                        <TableHeader>
                          <TableRow>
                            {config.table === "pedidos" && <TableHead>Código</TableHead>}
                            <TableHead>Produto</TableHead>
                            <TableHead className="text-right">
                              {config.table === "compras" ? "Itens" : "Qtd"}
                            </TableHead>
                            <TableHead className="text-right">{config.itemPriceLabel}</TableHead>
                            {config.table === "compras" && (
                              <>
                                <TableHead className="text-right">IPI (%)</TableHead>
                                <TableHead className="text-right">Frete / item</TableHead>
                                <TableHead className="text-right">Custo final / item</TableHead>
                              </>
                            )}
                            <TableHead className="text-right">Peso</TableHead>
                            <TableHead className="text-right">Total</TableHead>
                            <TableHead className="w-12" />
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {itens.data!.map((it) => (
                            <Fragment key={String(it["id"])}>
                              <TableRow>
                                {config.table === "pedidos" && (
                                  <TableCell data-label="Código" className="font-mono">
                                    {produtoCodigo(it["produto_id"])}
                                  </TableCell>
                                )}
                                <TableCell data-label="Produto">
                                  {produtoName(it["produto_id"])}
                                  {config.table === "pedidos" &&
                                    (() => {
                                      const aviso = avisoEstoquePedido(
                                        alertasEstoque.data?.find((a) => a.item_id === it["id"]),
                                        doc["status"],
                                      );
                                      return aviso ? (
                                        <p
                                          role="status"
                                          className="mt-2 max-w-sm whitespace-normal rounded-lg border border-amber-500/30 bg-amber-500/5 p-2 text-xs text-amber-800 dark:text-amber-300"
                                        >
                                          {aviso}
                                        </p>
                                      ) : null;
                                    })()}
                                </TableCell>
                                <TableCell
                                  data-label={config.table === "compras" ? "Itens" : "Quantidade"}
                                  className="text-right"
                                >
                                  {["rascunho", "digitacao"].includes(String(doc["status"])) &&
                                  propostaEditavel ? (
                                    <Input
                                      aria-label={`Quantidade de ${produtoName(it["produto_id"])}`}
                                      type="number"
                                      step="0.001"
                                      min="0"
                                      className="ml-auto h-8 w-24 text-right"
                                      defaultValue={String(it["quantidade"] ?? 0)}
                                      onBlur={(e) => {
                                        const qtd = Number(e.target.value || 0);
                                        if (qtd > 0 && qtd !== Number(it["quantidade"])) {
                                          updateItem.mutate({
                                            id: String(it["id"]),
                                            values: { quantidade: qtd },
                                          });
                                        }
                                      }}
                                    />
                                  ) : (
                                    String(it["quantidade"])
                                  )}
                                </TableCell>
                                <TableCell
                                  data-label={
                                    config.table === "compras" ? "Compra / item" : "Preço"
                                  }
                                  className="text-right"
                                >
                                  {config.table === "pedidos" && roles.includes("admin") ? (
                                    <NegociarPrecoItem
                                      item={it}
                                      produto={produtoName(it["produto_id"])}
                                      historico={negociacoesPorItem.get(String(it["id"])) ?? []}
                                      confirmado={[
                                        "aprovado",
                                        "confirmado",
                                        "separacao",
                                        "separado",
                                        "conferido",
                                      ].includes(String(doc["status"]))}
                                      editavel={
                                        propostaEditavel &&
                                        [
                                          "rascunho",
                                          "digitacao",
                                          "aguardando_aprovacao",
                                          "aprovado",
                                          "confirmado",
                                          "separacao",
                                          "separado",
                                          "conferido",
                                        ].includes(String(doc["status"])) &&
                                        doc["modalidade_venda"] !== "intermediacao"
                                      }
                                      onChange={() => {
                                        void queryClient.invalidateQueries({
                                          queryKey: [config.itemsTable],
                                        });
                                        void queryClient.invalidateQueries({
                                          queryKey: ["pedido-item-precos-381"],
                                        });
                                        void queryClient.invalidateQueries({
                                          queryKey: ["desconto_peso_pedido", selected],
                                        });
                                        void queryClient.invalidateQueries({
                                          queryKey: ["vw_margem_pedido_209"],
                                        });
                                        void queryClient.invalidateQueries({
                                          queryKey: ["margem-produtos"],
                                        });
                                        atualizarDocumento();
                                      }}
                                    />
                                  ) : ["rascunho", "digitacao"].includes(String(doc["status"])) &&
                                    propostaEditavel &&
                                    podeAlterarPreco ? (
                                    <Input
                                      aria-label={`Preço de ${produtoName(it["produto_id"])}`}
                                      currency
                                      type="number"
                                      step="0.01"
                                      min="0"
                                      className="ml-auto h-8 w-28 text-right"
                                      defaultValue={String(it[config.itemPriceField] ?? 0)}
                                      onBlur={(e) => {
                                        const preco = Number(e.target.value || 0);
                                        if (preco !== Number(it[config.itemPriceField])) {
                                          updateItem.mutate({
                                            id: String(it["id"]),
                                            values: { [config.itemPriceField]: preco },
                                          });
                                        }
                                      }}
                                    />
                                  ) : (
                                    brl(it[config.itemPriceField])
                                  )}
                                </TableCell>
                                {config.table === "compras" && (
                                  <>
                                    <TableCell data-label="IPI (%)" className="text-right">
                                      {doc["status"] === "rascunho" && propostaEditavel ? (
                                        <Input
                                          aria-label={`IPI de ${produtoName(it["produto_id"])}`}
                                          type="number"
                                          min="0"
                                          max="100"
                                          step="0.0001"
                                          className="ml-auto h-8 w-24 text-right"
                                          defaultValue={String(it["ipi_percentual"] ?? 0)}
                                          onBlur={(e) => {
                                            const ipi = Number(e.target.value || 0);
                                            if (ipi !== Number(it["ipi_percentual"] ?? 0))
                                              updateItem.mutate({
                                                id: String(it["id"]),
                                                values: { ipi_percentual: ipi },
                                              });
                                          }}
                                        />
                                      ) : (
                                        Number(it["ipi_percentual"] ?? 0).toLocaleString("pt-BR")
                                      )}
                                    </TableCell>
                                    <TableCell data-label="Frete / item" className="text-right">
                                      {doc["status"] === "rascunho" && propostaEditavel ? (
                                        <Input
                                          aria-label={`Frete por item de ${produtoName(it["produto_id"])}`}
                                          currency
                                          type="number"
                                          min="0"
                                          step="0.0001"
                                          className="ml-auto h-8 w-28 text-right"
                                          defaultValue={String(it["frete_unitario"] ?? 0)}
                                          onBlur={(e) => {
                                            const frete = Number(e.target.value || 0);
                                            if (frete !== Number(it["frete_unitario"] ?? 0))
                                              updateItem.mutate({
                                                id: String(it["id"]),
                                                values: { frete_unitario: frete },
                                              });
                                          }}
                                        />
                                      ) : (
                                        brl(it["frete_unitario"] ?? 0)
                                      )}
                                    </TableCell>
                                    <TableCell
                                      data-label="Custo final / item"
                                      className="text-right"
                                    >
                                      {brl(
                                        calcularItemCompra(
                                          String(it["quantidade"]),
                                          String(it["custo_unitario"] ?? 0),
                                          String(it["frete_unitario"] ?? 0),
                                          String(it["ipi_percentual"] ?? 0),
                                        )?.unitario ?? 0,
                                      )}
                                    </TableCell>
                                  </>
                                )}
                                <TableCell
                                  data-label="Peso"
                                  className="text-right text-muted-foreground"
                                >
                                  {kg(pesoItem(it))}
                                </TableCell>
                                <TableCell data-label="Total" className="text-right">
                                  {brl(it["total"])}
                                </TableCell>
                                <TableCell data-label="Ações" className="text-right">
                                  <Button
                                    aria-label={`Remover ${produtoName(it["produto_id"])}`}
                                    variant="ghost"
                                    size="icon"
                                    disabled={doc["status"] !== "rascunho" || !propostaEditavel}
                                    onClick={() => removeItem.mutate(String(it["id"]))}
                                  >
                                    <Trash2 className="size-4 text-destructive" />
                                  </Button>
                                </TableCell>
                              </TableRow>
                              {config.table === "compras" &&
                                ["rascunho", "comprado"].includes(String(doc["status"])) &&
                                (!roles.includes("representante") || roles.includes("admin")) && (
                                  <TableRow
                                    className="bg-primary/[0.03]"
                                    data-precificacao-item={String(it["id"])}
                                  >
                                    <TableCell colSpan={9} className="whitespace-normal px-2 py-2">
                                      <div className="@container w-full min-w-0">
                                        <LinhaPrecificacaoCompra
                                          produto={String(it["produto_id"])}
                                        />
                                      </div>
                                    </TableCell>
                                  </TableRow>
                                )}
                            </Fragment>
                          ))}
                          <TableRow>
                            <TableCell
                              colSpan={config.table === "pedidos" ? 2 : 1}
                              className="font-semibold"
                            >
                              Peso total dos itens
                            </TableCell>
                            <TableCell />
                            <TableCell />
                            {config.table === "compras" && (
                              <>
                                <TableCell />
                                <TableCell />
                                <TableCell />
                              </>
                            )}
                            <TableCell className="text-right font-semibold">
                              {kg(pesoTotal)}
                            </TableCell>
                            <TableCell className="text-right font-semibold">
                              {brl(doc["total_itens"])}
                            </TableCell>
                            <TableCell />
                          </TableRow>
                        </TableBody>
                      </Table>
                    </PrecificacaoCompra>
                  )}
                </div>
                {config.table === "compras" && itens.isSuccess && (
                  <div className="rounded-lg border bg-muted/30 p-3 text-sm">
                    <span>Total de frete dos itens: </span>
                    <strong>
                      {brl(
                        (itens.data ?? []).reduce(
                          (s, it) =>
                            s + Number(it["quantidade"] ?? 0) * Number(it["frete_unitario"] ?? 0),
                          0,
                        ),
                      )}
                    </strong>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Somente conferência; esse frete já está incluído no total dos itens.
                    </p>
                  </div>
                )}
              </>
            )}
            {config.table === "pedidos" && !inter && (
              <ProgressoDescontoPeso
                loja={lojaDocumento}
                carregando={itens.isPending || itens.isFetching}
                erro={itens.isError || (itens.data ?? []).some((it) => !it["produto_peso"])}
                itens={(itens.data ?? []).map((it) => {
                  const produto = it["produto_peso"] as {
                    peso_kg: number | null;
                    categoria: string | null;
                  } | null;
                  return {
                    quantidade: Number(it["quantidade"] ?? 0),
                    peso_kg: Number(produto?.peso_kg ?? 0),
                    categoria: produto?.categoria ?? null,
                  };
                })}
              />
            )}

            {config.table === "pedidos" && !inter && descontoPeso.data ? (
              <div className="rounded-lg border border-border bg-card p-4">
                <h3 className="text-sm font-semibold">Desconto por peso (kg)</h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Somamos o peso dos itens e comparamos com as faixas cadastradas em Descontos por
                  peso (kg).
                </p>
                <div className="mt-3 grid gap-3 sm:grid-cols-4">
                  <Resumo
                    label="Peso total"
                    value={`${Number(descontoPeso.data.peso_total ?? 0).toLocaleString("pt-BR", {
                      maximumFractionDigits: 3,
                    })} kg`}
                  />
                  <Resumo label="Faixa" value={descontoPeso.data.faixa_nome ?? "Nenhuma faixa"} />
                  <Resumo
                    label="Desconto"
                    value={`${Number(descontoPeso.data.percentual ?? 0).toLocaleString("pt-BR")}%`}
                  />
                  <Resumo label="Valor" value={brl(descontoPeso.data.desconto_valor)} />
                </div>
                <Button
                  className="mt-3"
                  variant="secondary"
                  onClick={() => aplicarDescontoPeso.mutate()}
                  disabled={
                    !(
                      ["rascunho", "digitacao"].includes(String(doc["status"])) && propostaEditavel
                    ) ||
                    aplicarDescontoPeso.isPending ||
                    !canWrite
                  }
                >
                  {aplicarDescontoPeso.isPending ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : null}
                  {ehOrcamento ? "Aplicar desconto na proposta" : "Aplicar desconto no pedido"}
                </Button>
              </div>
            ) : null}

            {config.table === "pedidos" && (
              <EncargosPedido
                key={`encargos-${String(doc["id"])}`}
                doc={doc}
                editavel={
                  canWrite &&
                  propostaEditavel &&
                  ["rascunho", "digitacao"].includes(String(doc["status"]))
                }
                onPendente={setEncargosPendentes}
              />
            )}

            {!pagamentoRestrito && (
              <div className="rounded-lg border border-border bg-card p-4">
                <h3 className="text-sm font-semibold">Forma de pagamento</h3>
                {Number(doc["ciclo_reabertura_289"] ?? 0) > 0 && (
                  <p className="mt-2 rounded border p-2 text-sm">
                    Pedido reaberto: somente administrador altera a forma de pagamento. Salve a
                    forma de pagamento e confirme novamente para gerar as novas parcelas; os títulos
                    e boletos antigos permanecem encerrados.
                  </p>
                )}
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Define as parcelas, os vencimentos e o acréscimo ou desconto aplicado no total.
                </p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label>Forma</Label>
                    <SearchSelect
                      value={pagamento["forma"] ?? String(doc["forma_pagamento_id"] ?? "")}
                      onChange={(e) => pickForma(e.target.value)}
                      disabled={doc["status"] !== "rascunho" || !propostaEditavel}
                      className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                    >
                      <option value="">—</option>
                      {formas.data?.map((f) => (
                        <option key={String(f["id"])} value={String(f["id"])}>
                          {formaLabel(f)}
                        </option>
                      ))}
                    </SearchSelect>
                  </div>
                  <div className="space-y-1.5">
                    <Label>
                      {config.table === "pedidos"
                        ? "Frete manual (R$)"
                        : "Frete geral adicional (R$)"}
                    </Label>
                    <Input
                      currency
                      type="number"
                      step="0.01"
                      disabled={doc["status"] !== "rascunho" || !propostaEditavel}
                      value={pagamento["frete"] ?? String(doc["frete_valor"] ?? 0)}
                      onChange={(e) => setPagamento((s) => ({ ...s, frete: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Desconto (R$)</Label>
                    <Input
                      currency
                      type="number"
                      step="0.01"
                      disabled={doc["status"] !== "rascunho" || !propostaEditavel}
                      value={pagamento["desconto"] ?? String(doc["desconto_valor"] ?? 0)}
                      onChange={(e) => setPagamento((s) => ({ ...s, desconto: e.target.value }))}
                    />
                  </div>
                  {config.table === "pedidos" ? (
                    <div className="space-y-1.5">
                      <Label>Comissão (%)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        disabled={doc["status"] !== "rascunho" || !propostaEditavel}
                        value={pagamento["comissao"] ?? String(doc["comissao_percentual"] ?? 0)}
                        onChange={(e) => setPagamento((s) => ({ ...s, comissao: e.target.value }))}
                      />
                      {(() => {
                        const base = Math.max(
                          Number(doc["total_itens"] ?? 0) -
                            Number(pagamento["desconto"] ?? doc["desconto_valor"] ?? 0),
                          0,
                        );
                        const pct =
                          Number(
                            String(
                              pagamento["comissao"] ?? doc["comissao_percentual"] ?? 0,
                            ).replace(",", "."),
                          ) || 0;
                        const apurada = Math.round(base * pct) / 100;
                        return (
                          <p className="text-xs font-medium text-primary">
                            Comissão apurada: {brl(apurada)}{" "}
                            <span className="font-normal text-muted-foreground">
                              (base {brl(base)})
                            </span>
                          </p>
                        );
                      })()}
                    </div>
                  ) : null}
                </div>
                {comEntrada && (
                  <div className="mt-4 rounded-lg border bg-muted/30 p-3">
                    <div className="flex flex-wrap items-end gap-3">
                      <div className="space-y-1">
                        <Label htmlFor="entrada-pedido">Entrada (R$)</Label>
                        <Input
                          id="entrada-pedido"
                          currency
                          type="number"
                          step="0.01"
                          value={entradaInformada === null ? String(plano.entrada) : entradaTexto}
                          disabled={
                            entradaBloqueada ||
                            doc["status"] !== "rascunho" ||
                            !propostaEditavel ||
                            !canWrite ||
                            savePagamento.isPending
                          }
                          onChange={(e) => {
                            const valor = e.target.value;
                            setPagamento((s) => ({ ...s, entrada: valor }));
                          }}
                        />
                      </div>
                      {doc["status"] === "rascunho" && propostaEditavel && (
                        <Button
                          variant="outline"
                          disabled={
                            entradaBloqueada ||
                            !canWrite ||
                            savePagamento.isPending ||
                            entradaInformada === null
                          }
                          onClick={() => setPagamento((s) => ({ ...s, entrada: "auto" }))}
                        >
                          Dividir igualmente
                        </Button>
                      )}
                      {plano.valido && (
                        <p className="pb-2 text-sm font-semibold">
                          Saldo de {brl(plano.saldo)} em{" "}
                          {String(formaSelecionada?.["parcelas_padrao"])} parcela(s)
                        </p>
                      )}
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                      A entrada vence no dia da aprovação e fica em aberto até o recebimento.{" "}
                      {entradaInformada === null
                        ? "Valor sugerido pela divisão do total."
                        : "Entrada fixa."}{" "}
                      Prévia com base no total salvo, descontados os créditos aplicados.
                    </p>
                    {!plano.valido && (
                      <p role="alert" className="mt-1 text-sm text-destructive">
                        Informe uma entrada positiva e deixe pelo menos R$ 0,01 para cada parcela do
                        saldo.
                      </p>
                    )}
                  </div>
                )}
                {(config.table !== "pedidos" || pagamentoAlterado || savePagamento.isPending) && (
                  <Button
                    className="mt-3"
                    onClick={() => savePagamento.mutate()}
                    disabled={
                      doc["status"] !== "rascunho" ||
                      !propostaEditavel ||
                      savePagamento.isPending ||
                      !canWrite
                    }
                  >
                    {savePagamento.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
                    {ehOrcamento ? "Salvar condições da proposta" : "Salvar pagamento"}
                  </Button>
                )}

                {ehOrcamento && (
                  <p className="mt-3 text-xs text-muted-foreground">
                    Simulação dos prazos para aceite hoje. Os vencimentos reais serão definidos após
                    a conversão e confirmação do pedido.
                  </p>
                )}
                {config.table === "pedidos" && !ehOrcamento && (
                  <p className="mt-3 text-xs text-muted-foreground">
                    {datasPedido.error
                      ? "Não foi possível carregar a data base dos vencimentos."
                      : datasPedido.data?.data_aprovacao
                        ? `Prazos contados da aprovação em ${dataBr(datasPedido.data.data_aprovacao)}. Parcelas já emitidas mantêm os vencimentos registrados.`
                        : "Simulação considerando aprovação hoje. Os vencimentos reais contarão da data em que o pedido for aprovado."}
                  </p>
                )}
                {comEntrada && !plano.valido ? null : previaParcelas.length > 0 ? (
                  <div className="mt-4 overflow-hidden rounded-md border border-border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-24">Parcela</TableHead>
                          <TableHead>Vencimento</TableHead>
                          <TableHead className="text-right">Valor</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {previaParcelas.map((p) => (
                          <TableRow key={p.parcela}>
                            <TableCell>
                              {rotuloParcela(String(doc?.["numero"] ?? ""), p.parcela, comEntrada)}
                            </TableCell>

                            <TableCell>{dataBr(p.vencimento)}</TableCell>
                            <TableCell className="text-right">{brl(p.valor)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : (
                  <p className="mt-4 text-xs text-muted-foreground">
                    Escolha a forma de pagamento para ver as parcelas e vencimentos.
                  </p>
                )}
              </div>
            )}
            {config.table === "pedidos" && (
              <MargemPedido key={`margem-${String(doc["id"])}`} pedido={doc} />
            )}
            {config.table === "pedidos" && (
              <ObservacoesPedido
                key={`observacoes-${String(doc["id"])}`}
                doc={doc}
                editavel={
                  propostaEditavel && ["rascunho", "digitacao"].includes(String(doc["status"]))
                }
                onPendente={setObservacoesPendentes}
              />
            )}
            {config.table === "pedidos" && fechamentoDocumento}
            {config.table === "pedidos" && (
              <OrcamentoPedido
                key={`orcamento-${String(doc["id"])}`}
                doc={doc}
                pendente={edicaoPendente || pagamentoAlterado || itens.isFetching}
              />
            )}
          </>
        )}
      </section>

      <Dialog open={openNew} onOpenChange={setOpenNew}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {config.table === "compras"
                ? "Nova compra"
                : header["natureza"] === "orcamento"
                  ? "Novo orçamento"
                  : "Novo pedido"}
            </DialogTitle>
            <DialogDescription>
              1) {config.partnerLabel} e centro · 2) itens · 3) forma de pagamento.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            {config.table === "pedidos" && header["natureza"] === "orcamento" && (
              <label className="text-sm sm:col-span-2">
                Validade do orçamento
                <Input
                  type="date"
                  min={header["data"] || hoje}
                  value={header["validade"] || ""}
                  onChange={(e) => setHeader((h) => ({ ...h, validade: e.target.value }))}
                />
              </label>
            )}
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="documento-parceiro">{config.partnerLabel}</Label>
              <SearchSelect
                id="documento-parceiro"
                aria-label={config.partnerLabel}
                disabled={partners.isPending || partners.isError}
                value={header["partner"] ?? ""}
                onChange={(e) => pickPartner(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">—</option>
                {partners.data?.map((p) => (
                  <option
                    key={String(p["id"])}
                    value={String(p["id"])}
                    data-search={[p["codigo"], p["nome_fantasia"], p["cnpj_cpf"]]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {p["codigo"] ? `${String(p["codigo"])} · ` : ""}
                    {String(p["razao_social"])}
                    {clienteCadastroPendente(p["id"]) ? " · cadastro aguardando aprovação" : ""}
                  </option>
                ))}
              </SearchSelect>
            </div>
            {clienteFoco ? <div className="sm:col-span-2">{creditoPainel}</div> : null}

            <div className="space-y-1.5">
              <Label>Centro{config.table === "pedidos" ? " *" : ""}</Label>
              <SearchSelect
                value={header["centro"] ?? ""}
                onChange={(e) => setHeader((h) => ({ ...h, centro: e.target.value }))}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">—</option>
                {centros.data?.map((c) => (
                  <option key={String(c["id"])} value={String(c["id"])}>
                    {String(c["nome"])}
                  </option>
                ))}
              </SearchSelect>
            </div>
            {config.table === "pedidos" && (
              <div className="sm:col-span-2">
                <ModalidadeInicial
                  loja={header["centro"] || centro || ""}
                  value={header["modalidade"] || "estoque"}
                  onChange={(v) => setHeader((h) => ({ ...h, modalidade: v }))}
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label>
                {config.table === "pedidos" && header["natureza"] === "orcamento"
                  ? "Data da proposta"
                  : config.dateLabel}
              </Label>
              <Input
                type="date"
                value={header["data"] ?? hojeSaoPaulo()}
                onChange={(e) => setHeader((h) => ({ ...h, data: e.target.value }))}
              />
            </div>
            {config.table === "compras" ? (
              <>
                <div className="space-y-1.5">
                  <Label>NF número</Label>
                  <Input
                    value={header["nf"] ?? ""}
                    onChange={(e) => setHeader((h) => ({ ...h, nf: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Chave de acesso da NF-e</Label>
                  <Input
                    value={header["chave"] ?? ""}
                    onChange={(e) => setHeader((h) => ({ ...h, chave: e.target.value }))}
                    placeholder="44 dígitos"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Valor de impostos (R$)</Label>
                  <Input
                    currency
                    type="number"
                    step="0.01"
                    value={header["impostos"] ?? ""}
                    onChange={(e) => setHeader((h) => ({ ...h, impostos: e.target.value }))}
                  />
                </div>
              </>
            ) : (
              <>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Representante / vendedor</Label>
                  <SearchSelect
                    value={header["representante"] ?? meuRepresentante}
                    onChange={(e) => setHeader((h) => ({ ...h, representante: e.target.value }))}
                    disabled={
                      !!meuRepresentante && !roles.includes("admin") && !roles.includes("gestor")
                    }
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="">—</option>
                    {representantes.data?.map((r) => (
                      <option key={String(r["id"])} value={String(r["id"])}>
                        {String(r["nome"])}
                        {r["profile_id"] ? " (com login)" : ""}
                      </option>
                    ))}
                  </SearchSelect>
                  <p className="text-[11px] text-muted-foreground">
                    Vem do login quando o usuário está vinculado a um representante.
                  </p>
                </div>
                {clienteCadastroPendente(header["partner"]) && !header["rota"] ? (
                  <p className="self-center rounded-xl border bg-muted/30 p-3 text-sm">
                    A rota será definida pelo administrador na aprovação do cadastro. Você pode
                    {header["natureza"] === "orcamento"
                      ? "preparar o orçamento; ao aceitar, ele seguirá como pedido aguardando aprovação."
                      : "preparar este pedido e enviá-lo para análise."}
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    <Label>Rota de entrega *</Label>
                    <SearchSelect
                      value={header["rota"] ?? ""}
                      onChange={(e) => setHeader((h) => ({ ...h, rota: e.target.value }))}
                      className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                    >
                      <option value="">—</option>
                      {rotas.data?.map((r) => (
                        <option key={String(r["id"])} value={String(r["id"])}>
                          {String(r["nome"])}
                        </option>
                      ))}
                    </SearchSelect>
                  </div>
                )}
                <div className="space-y-1.5">
                  <Label>Forma de pagamento *</Label>
                  <SearchSelect
                    value={header["forma"] ?? ""}
                    onChange={(e) => setHeader((h) => ({ ...h, forma: e.target.value }))}
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="">—</option>
                    {formas.data?.map((f) => (
                      <option key={String(f["id"])} value={String(f["id"])}>
                        {formaLabel(f)}
                      </option>
                    ))}
                  </SearchSelect>
                </div>
                <div className="space-y-1.5">
                  <Label>Previsão de entrega</Label>
                  <Input
                    type="date"
                    value={header["previsao"] ?? ""}
                    onChange={(e) => setHeader((h) => ({ ...h, previsao: e.target.value }))}
                  />
                </div>
              </>
            )}

            <div className="space-y-1.5 sm:col-span-2">
              <Label>Observações</Label>
              <Textarea
                maxLength={4000}
                value={header["observacoes"] ?? ""}
                onChange={(e) => setHeader((h) => ({ ...h, observacoes: e.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpenNew(false)}>
              Cancelar
            </Button>
            <Button
              onClick={() => createDoc.mutate()}
              disabled={
                createDoc.isPending ||
                (config.table === "pedidos" && !permissoes.pode("pedidos_criar"))
              }
            >
              {createDoc.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
              Criar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Busca de produto por código ou nome, com lista filtrada. */
function ProdutoPicker({
  produtos,
  comprados,
  value,
  onPick,
  inputId,
  inputClassName = "h-9",
}: {
  produtos: Row[];
  comprados: Map<string, number>;
  value: string;
  onPick: (id: string) => void;
  inputId?: string;
  inputClassName?: string;
}) {
  return (
    <SearchSelect
      id={inputId}
      aria-label="Produto"
      className={inputClassName}
      value={value}
      onChange={(e) => onPick(e.target.value)}
    >
      <option value="">Buscar por código ou nome</option>
      {produtos.map((p) => (
        <option
          key={String(p["id"])}
          value={String(p["id"])}
          data-search={[p["codigo"], p["ean"], p["sku"]].filter(Boolean).join(" ")}
          data-detail={`est. ${String(p["estoque_atual"] ?? 0)}${(comprados.get(String(p["id"])) ?? 0) > 0 ? ` · C ${comprados.get(String(p["id"]))}` : ""}`}
        >
          {String(p["codigo"] ?? "—")} · {String(p["descricao"])}
        </option>
      ))}
    </SearchSelect>
  );
}

function Resumo({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-border bg-background p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-sm font-semibold">{value}</p>
    </div>
  );
}
