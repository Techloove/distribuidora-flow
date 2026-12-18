import { idsConsulta } from "@/lib/ids-consulta";
import { avisoCobranca, type Cobranca } from "@/lib/decisao-boleto";
import { consultaBoletos } from "@/lib/consulta-boletos";
import { SustarProtesto } from "./sustar-protesto";
import { PainelAcoesBoleto } from "./painel-acoes-boleto";
import { IndicadoresCartorio } from "@/components/indicadores-cartorio";
import { ConferirValoresSicredi } from "@/components/conferir-valores-sicredi";
import { indexarPrimeiro } from "@/lib/indices-listas";
import { apresentacaoBoleto, avisoPendencia } from "@/lib/boleto-apresentacao";
import { HistoricoBoleto } from "./historico-boleto";
import { resumoTarifasSicoob } from "@/lib/sicoob-tarifas";
import { SicoobAutomatico } from "./sicoob-automatico";
import { AcoesBoletoSicoob } from "./acoes-boleto-sicoob";
import { sicoobConsultarBoleto } from "@/lib/sicoob.functions";
import { getModalidade } from "@/lib/modalidade-store";
import { CondicoesBoletoSicredi } from "@/components/condicoes-boleto-sicredi";
import { ContextoReferencia } from "@/components/contexto-referencia";
import { ReferenciaRegistro } from "@/components/referencia-registro";
import { correspondeReferencia, type BuscaReferencias } from "@/lib/referencias-registros";
import { ReimprimirBoleto } from "@/components/reimprimir-boleto";
import { LiquidacaoSicredi } from "@/components/liquidacao-sicredi";
import { SicrediAutomatico } from "@/components/sicredi-automatico";
import { EmitirBoletosPedido, EmitirBoletoTitulo } from "@/components/emitir-boletos-pedido";
import { ConfirmarNossoNumero } from "@/components/confirmar-nosso-numero";
import { AlterarVencimentoBoleto } from "@/components/alterar-vencimento-boleto";
import { BoletoPix } from "@/components/boleto-pix";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Loader2, Printer } from "lucide-react";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { brl, dataBr, dataHoraBr } from "@/lib/formatacao";
import { ErpLayout } from "@/components/erp-layout";
import { SicrediCnabPanel } from "@/components/sicredi-cnab-panel";
import { FilterBar, FilterSelect, FilterText } from "@/components/filter-bar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  filtrarBoletos,
  opcoesPedidoBoletos,
  valorRecebidoBoleto,
  tarifaLiquiBoleto,
  resumoCartoesBoletos,
  filtrosIniciaisBoletos,
  boletoVencido,
  dataBoleto,
  periodoBoletosInvalido,
  agruparTarifasApi,
  ordenarBoletos,
  cancelamentoBoletoPendente,
} from "@/lib/boletos-lista";
import { filtrarCentro, useCentro } from "@/lib/centro-store";
import {
  sicrediBaixarBoleto,
  sicrediConsultarBoleto,
  sicrediStatus,
} from "@/lib/sicredi.functions";
import { useSupabaseAnalitico as useSupabase } from "@/lib/supabase-provider";

import { hojeSaoPaulo } from "@/lib/painel-trabalho";
import { lerPaginas, erroTempoConsulta } from "@/lib/paginacao";
type Row = Record<string, unknown>;

function normalizarResumo(rows: Row[]) {
  return rows.map((r): Row => ({
    ...r,
    retorno: { situacao: r["situacao"], situacaoBoleto: r["situacaoBoleto"] },
  }));
}
const statusLabel: Record<string, string> = {
  pendente: "Pendente",
  em_processamento: "Em processamento",
  registrado: "Registrado",
  vencido: "Vencido",
  liquidado: "Liquidado",
  baixado: "Baixado",
  cancelado: "Cancelado",
  erro: "Erro",
};

export function BoletosPage({ referencia }: { referencia?: BuscaReferencias }) {
  const { client, roles, session } = useSupabase();
  const { centro } = useCentro();
  const queryClient = useQueryClient();
  const canFinance =
    roles.includes("admin") || roles.includes("gestor") || roles.includes("financeiro");
  const [filtros, setFiltros] = useState<Record<string, string>>({});
  const [situacao, setSituacao] = useState(
    () => filtrosIniciaisBoletos(referencia)["status"] ?? "",
  );
  const [ordem, setOrdem] = useState("");
  const [pagina, setPagina] = useState(0);
  const [imprimindo, setImprimindo] = useState(false);
  const [cancelarBoleto, setCancelarBoleto] = useState<Row | null>(null);
  const [motivoBaixa, setMotivoBaixa] = useState("");
  const [relogio, setRelogio] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setRelogio(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const [expandido, setExpandido] = useState<string | null>(null);
  const navigate = useNavigate();
  function limparFiltros() {
    if (referencia && Object.values(referencia).some(Boolean)) {
      // A rota recria a página sem a referência e restaura os filtros iniciais.
      void navigate({ to: "/boletos", search: {}, replace: true, resetScroll: false });
      return;
    }
    setExpandido(null);
    setPagina(0);
    setSituacao(filtrosIniciaisBoletos()["status"] ?? "");
    setOrdem("");
    setFiltros({});
  }
  const setF = (k: string, v: string) => {
    setPagina(0);
    setExpandido(null);
    if (k === "status") return setSituacao(v);
    if (k === "ordem") return setOrdem(v);
    setFiltros((s) => ({ ...s, [k]: v }));
  };

  const consultarFn = useServerFn(sicrediConsultarBoleto),
    consultarSicoob = useServerFn(sicoobConsultarBoleto);
  const bancoLoja = useQuery({
    queryKey: ["cobranca-status-loja", session?.user.id, centro],
    enabled: !!client && !!session && canFinance && !!centro,
    queryFn: async () => {
      const { data, error } = await client!
        .from("cobranca_centros")
        .select("banco,canal,ativo")
        .eq("centro_id", centro!)
        .maybeSingle();
      if (error) throw Error("Não foi possível consultar o banco da loja.");
      return data as Row | null;
    },
  });
  const bancoSicrediConfirmado = bancoLoja.isSuccess && bancoLoja.data?.["banco"] === "sicredi";
  const baixarFn = useServerFn(sicrediBaixarBoleto);

  const config = useQuery({
    queryKey: [...["sicredi", "status", session?.user.id, centro], getModalidade()],
    enabled:
      !!session &&
      canFinance &&
      !!centro &&
      bancoLoja.isSuccess &&
      bancoLoja.data?.["banco"] !== "sicoob",
    queryFn: () =>
      sicrediStatus({
        data: {
          ...(session?.access_token ? { accessToken: session.access_token } : {}),
          ...(centro ? { centro_id: centro } : {}),
        },
      }),
  });

  const hoje = useMemo(() => hojeSaoPaulo(new Date(relogio)), [relogio]);
  const prioridade = situacao === "vencido";
  const modalidade = getModalidade();
  useEffect(() => {
    setPagina(0);
    setExpandido(null);
  }, [centro, modalidade]);
  // A leitura antecipada do menu continua disponível sem esperar a carteira inteira.
  const vencidos = useQuery({
    ...consultaBoletos(client, session?.user.id, centro, modalidade, hoje, "vencido"),
    enabled: prioridade && !!client && !!session,
  });

  // Os cartões e alertas abrangem outras situações, mesmo com a lista filtrada.
  const resumo = useQuery({
    queryKey: ["boletos", "resumo", session?.user.id, centro, getModalidade()],
    enabled: !!client && !!session,
    staleTime: 60_000,
    queryFn: ({ signal }) =>
      lerPaginas<Row>(
        (inicio, fim) => {
          let q = client!
            .from("boletos")
            .select(
              "id,centro_id,banco,status,cliente_id,conta_receber_id,pedido_id,documento,parcela,nosso_numero,seu_numero,linha_digitavel,valor,valor_liquidado,vencimento,data_emissao,data_liquidacao,situacao:retorno->situacao,situacaoBoleto:retorno->situacaoBoleto,pedidos(status,representante_id,rota_id,forma_pagamento_id,data_pedido,representantes(nome),rotas(nome),formas_pagamento(nome))",
            )
            .or("ambiente.is.null,ambiente.neq.homologacao");
          if (centro) q = q.eq("centro_id", centro);
          return q.order("id").range(inicio, fim).abortSignal(signal);
        },
        200,
        100_000,
        50,
      ),
    select: normalizarResumo,
  });
  const carteira = resumo.data;
  const totaisProntos = !!carteira;
  const clientes = useQuery({
    queryKey: [...["clientes", "options", session?.user.id], getModalidade()],
    enabled: !!client && !!session,
    queryFn: async () => {
      const rows: Row[] = [];
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await client!
          .from("clientes")
          .select("id, razao_social")
          .order("razao_social")
          .order("id")
          .range(offset, offset + 499);
        if (error) throw new Error(error.message);
        rows.push(...(data ?? []));
        if (!data || data.length < 500) break;
      }
      return rows;
    },
  });

  const clientesPorId = useMemo(
    () => indexarPrimeiro(clientes.data ?? [], (c) => c["id"]),
    [clientes.data],
  );
  const cliName = useCallback(
    (id: unknown) => String(clientesPorId.get(id)?.["razao_social"] ?? "—"),
    [clientesPorId],
  );

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["vw_boletos_pendentes"] });
    queryClient.invalidateQueries({ queryKey: ["boletos"] });
    queryClient.invalidateQueries({ queryKey: ["contas_receber"] });
    queryClient.invalidateQueries({ queryKey: ["sicredi-tarifa"] });
  };

  const daLoja = useMemo(() => filtrarCentro(carteira ?? [], centro), [carteira, centro]);
  const pagos = useQuery({
    queryKey: ["boletos", "pagos412", session?.user.id, roles.join(","), centro, modalidade],
    enabled: !!client && !!session && canFinance,
    staleTime: 15_000,
    refetchInterval: 60_000,
    retry: false,
    queryFn: async ({ signal }) => {
      const cobrancas = await lerPaginas<Cobranca>((inicio, fim) => {
        let q = client!.from("cobrancas_412").select("*").eq("pago", true);
        if (centro) q = q.eq("centro_id", centro);
        return q.order("id").range(inicio, fim).abortSignal(signal);
      });
      // Cada boleto referencia uma parcela específica, inclusive em pedidos reemitidos.
      const ids = [...new Set(cobrancas.map((b) => b.conta_receber_id))];
      const datas = new Map<string, string | null>();
      for (let i = 0; i < ids.length; i += 75) {
        const { data, error } = await client!
          .from("contas_receber")
          .select("id,data_pagamento")
          .eq("status", "pago")
          .in("id", ids.slice(i, i + 75))
          .abortSignal(signal);
        // Uma falha na consulta complementar não deve ocultar os alertas de cobrança.
        if (error) continue;
        for (const titulo of data ?? []) datas.set(titulo.id, titulo.data_pagamento);
      }
      return cobrancas.map((b) => ({
        ...b,
        data_pagamento: datas.get(b.conta_receber_id) ?? null,
      }));
    },
  });
  const porPago = useMemo(() => new Map((pagos.data ?? []).map((b) => [b.id, b])), [pagos.data]);
  const alertas = useMemo(
    () =>
      daLoja.filter(
        (b) =>
          porPago.has(String(b["id"])) && ["registrado", "vencido"].includes(String(b["status"])),
      ),
    [daLoja, porPago],
  );
  const opcoesClientes = useMemo(() => {
    const ids = new Set(daLoja.map((b) => String(b["cliente_id"])));
    return (clientes.data ?? [])
      .filter((c) => ids.has(String(c["id"])))
      .map((c) => ({ value: String(c["id"]), label: String(c["razao_social"]) }));
  }, [daLoja, clientes.data]);
  const opcoesRepresentantes = useMemo(
    () => opcoesPedidoBoletos(daLoja, "representante"),
    [daLoja],
  );
  const opcoesRotas = useMemo(() => opcoesPedidoBoletos(daLoja, "rota"), [daLoja]);
  const opcoesFormas = useMemo(() => opcoesPedidoBoletos(daLoja, "forma"), [daLoja]);
  // Trocar a situação não recalcula os totais nem as opções comerciais.
  const aplicarFiltros = useCallback(
    (itens: Row[]) => {
      const f = filtros;
      return filtrarBoletos(
        itens.filter(
          (r) =>
            (!referencia || correspondeReferencia(r, referencia, true)) &&
            (!f["banco"] || r["banco"] === f["banco"]),
        ),
        f,
        cliName,
      );
    },
    [filtros, cliName, referencia],
  );
  const boletosResumo = useMemo(() => aplicarFiltros(daLoja), [aplicarFiltros, daLoja]);
  const usarVencidos = prioridade && !vencidos.isError;
  const lista = useMemo(
    () =>
      usarVencidos ? aplicarFiltros(filtrarCentro(vencidos.data ?? [], centro)) : boletosResumo,
    [usarVencidos, aplicarFiltros, vencidos.data, centro, boletosResumo],
  );
  const boletosFiltrados = useMemo(
    () =>
      ordenarBoletos(
        filtrarBoletos(lista, { status: situacao }, cliName),
        ordem || "vencimento_asc",
      ),
    [lista, situacao, ordem, cliName],
  );
  const periodoInvalido = periodoBoletosInvalido(filtros);
  const tamanho = 40;
  const paginas = Math.max(1, Math.ceil(boletosFiltrados.length / tamanho));
  const atual = Math.min(pagina, paginas - 1);
  const visiveis = useMemo(
    () =>
      imprimindo
        ? boletosFiltrados
        : boletosFiltrados.slice(atual * tamanho, (atual + 1) * tamanho),
    [boletosFiltrados, atual, imprimindo],
  );
  const idsTarifas = useMemo(
    () => (visiveis.length > tamanho ? null : visiveis.map((b) => String(b["id"]))),
    [visiveis],
  );
  const paginaDetalhada = useQuery(
    consultaBoletos(
      client,
      session?.user.id,
      centro,
      modalidade,
      hoje,
      situacao,
      usarVencidos ? [] : (idsTarifas ?? undefined),
    ),
  );
  const boletos = usarVencidos ? vencidos : paginaDetalhada;
  const origem = usarVencidos ? vencidos : resumo;
  const porId = useMemo(
    () => indexarPrimeiro<Row, unknown>(boletos.data ?? [], (b) => b["id"]),
    [boletos.data],
  );
  const listaCompleta = visiveis.length > 0 && visiveis.every((b) => porId.has(b["id"]));
  const temSicredi = visiveis.some((b) => b["banco"] === "sicredi");
  const idsSicredi = idsTarifas ? idsConsulta(visiveis, "id", "sicredi") : null;
  const idsSicoob = idsTarifas ? idsConsulta(visiveis, "id", "sicoob") : null;
  const tarifas = useQuery({
    queryKey: [
      ...["sicredi-tarifa", "lista", session?.user.id, centro],
      getModalidade(),
      idsSicredi,
    ],
    staleTime: 60_000,
    enabled: !!client && !!session && canFinance && temSicredi,
    queryFn: async ({ signal }) => {
      const rows: Row[] = [];
      for (let offset = 0; ; offset += 500) {
        let query = client!
          .from("sicredi_tarifas_279")
          .select("boleto_id,valor,origem,movimentos_financeiros(status)")
          .order("boleto_id");
        if (centro) query = query.eq("centro_id", centro);
        if (idsSicredi) query = query.in("boleto_id", idsSicredi);
        const { data, error } = await query.range(offset, offset + 499).abortSignal(signal);
        if (error)
          throw new Error(
            "Não foi possível conferir as tarifas. Confira o acesso e a instalação da fase279.",
          );
        rows.push(...(data ?? []));
        if (!data || data.length < 500) break;
      }
      return new Map(rows.map((r) => [String(r["boleto_id"]), r]));
    },
  });

  const tarifasApi = useQuery({
    queryKey: [...["sicredi-tarifas-api", session?.user.id, centro], getModalidade(), idsSicredi],
    staleTime: 60_000,
    enabled: !!client && !!session && canFinance && temSicredi,
    refetchInterval: 60_000,
    queryFn: async ({ signal }) => {
      const rows: Row[] = [];
      for (let offset = 0; ; offset += 500) {
        let query = client!
          .from("sicredi_tarifas_api_280")
          .select("boleto_id,data_lancamento,tarifa_total,outros_debitos,debitos")
          .order("boleto_id")
          .order("data_lancamento");
        if (centro) query = query.eq("centro_id", centro);
        if (idsSicredi) query = query.in("boleto_id", idsSicredi);
        const { data, error } = await query.range(offset, offset + 499).abortSignal(signal);
        if (error)
          throw new Error(
            "Tarifas da API indisponíveis. Confira o acesso e a instalação da fase280.",
          );
        rows.push(...(data ?? []));
        if (!data || data.length < 500) break;
      }
      return agruparTarifasApi(rows);
    },
  });
  const statusTarifas = useQuery({
    queryKey: [...["sicredi-tarifas-status", session?.user.id, centro], getModalidade()],
    staleTime: 60_000,
    enabled: !!client && !!session && canFinance && (temSicredi || bancoSicrediConfirmado),
    refetchInterval: 60_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await client!
        .rpc("sicredi_tarifas_status_280", {
          _centro: centro || null,
        })
        .abortSignal(signal);
      if (error) throw new Error("Não foi possível conferir o agendamento das tarifas.");
      return data as {
        ultima_consulta: string | null;
        dias_pendentes: number;
        dias_com_erro: number;
      };
    },
  });

  const financeiroTarifas = useQuery({
    queryKey: [
      ...["sicredi-tarifa-financeiro-lista", session?.user.id, centro],
      getModalidade(),
      idsSicredi,
    ],
    staleTime: 60_000,
    enabled: !!client && !!session && canFinance && temSicredi,
    refetchInterval: 60_000,
    queryFn: async ({ signal }) => {
      const rows: Row[] = [];
      for (let offset = 0; ; offset += 500) {
        let query = client!
          .from("sicredi_tarifas_financeiro_282")
          .select("boleto_id,estado,movimento_id,movimento:movimentos_financeiros(status)")
          .order("boleto_id")
          .order("data_lancamento");
        if (centro) query = query.eq("centro_id", centro);
        if (idsSicredi) query = query.in("boleto_id", idsSicredi);
        const { data, error } = await query.range(offset, offset + 499).abortSignal(signal);
        if (error) throw new Error("Confira o acesso e a instalação financeira da fase282.");
        rows.push(...(data ?? []));
        if (!data || data.length < 500) break;
      }
      const result = new Map<string, Row[]>();
      for (const row of rows) {
        const key = String(row["boleto_id"]);
        result.set(key, [...(result.get(key) ?? []), row]);
      }
      return result;
    },
  });
  const tarifasSicoob = useQuery({
    staleTime: 60_000,
    queryKey: ["sicoob-tarifas-financeiro", session?.user.id, centro, getModalidade(), idsSicoob],
    enabled: !!client && !!session && canFinance && visiveis.some((b) => b["banco"] === "sicoob"),
    refetchInterval: 60_000,
    queryFn: async ({ signal }) => {
      const rows: Row[] = [];
      let incluirDescricao = true;
      for (let offset = 0; ; offset += 500) {
        const campos =
          "boleto_id,transaction_id,fonte_361,natureza_361,motivo_361,valor,data_lancamento,estado,movimento_id,conta_id,categoria_id,movimento:movimentos_financeiros(status,tipo,valor,conta_id,categoria_id,data)";
        const buscar = (descricao: boolean) => {
          let query = client!
            .from("sicoob_tarifas_financeiro_355")
            .select(campos + (descricao ? ",descricao_bancaria_396" : ""))
            .order("boleto_id")
            .order("transaction_id");
          if (centro) query = query.eq("centro_id", centro);
          if (idsSicoob) query = query.in("boleto_id", idsSicoob);
          return query
            .range(offset, offset + 499)
            .abortSignal(signal)
            .returns<Row[]>();
        };
        let { data, error } = await buscar(incluirDescricao);
        // A listagem continua funcionando antes da instalação da fase396.
        if (error && ["42703", "PGRST204"].includes(error.code)) {
          incluirDescricao = false;
          ({ data, error } = await buscar(false));
        }
        if (error)
          throw new Error(
            "Contabilização Sicoob indisponível. Confira o acesso e a instalação da fase361.",
          );
        rows.push(...(data ?? []));
        if (!data || data.length < 500) break;
      }
      const result = new Map<string, Row[]>();
      for (const row of rows) {
        const key = String(row["boleto_id"]);
        result.set(key, [...(result.get(key) ?? []), row]);
      }
      return result;
    },
  });
  const aguardando =
    origem.isFetching ||
    boletos.isFetching ||
    clientes.isFetching ||
    tarifas.isFetching ||
    tarifasApi.isFetching ||
    financeiroTarifas.isFetching ||
    tarifasSicoob.isFetching;
  const falhaImpressao =
    origem.isError ||
    boletos.isError ||
    clientes.isError ||
    tarifas.isError ||
    tarifasApi.isError ||
    financeiroTarifas.isError ||
    tarifasSicoob.isError;
  useEffect(() => {
    if (!imprimindo || aguardando) return;
    if (falhaImpressao || !listaCompleta) {
      toast.error("Não foi possível preparar a lista completa para impressão.");
      setImprimindo(false);
      return;
    }
    const frame = requestAnimationFrame(() => {
      window.print();
      setImprimindo(false);
    });
    return () => cancelAnimationFrame(frame);
  }, [imprimindo, aguardando, falhaImpressao, listaCompleta]);
  const consultar = useMutation({
    mutationFn: async (b: Row) => {
      const res = await (b["banco"] === "sicoob" ? consultarSicoob : consultarFn)({
        data: {
          boletoId: String(b["id"]),
          accessToken: session?.access_token ?? "",
        },
      });
      return (
        res.situacao ||
        ("liquidado" in res && res.liquidado
          ? "liquidado"
          : "baixado" in res && res.baixado
            ? "baixado"
            : "registrado")
      );
    },
    onSuccess: (s, boleto) => {
      if (boleto["banco"] === "sicredi")
        void queryClient.invalidateQueries({ queryKey: ["sicredi-automatico"] });
      toast.success(`Situação bancária: ${s}`);
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const baixar = useMutation({
    mutationFn: async (b: Row) => {
      await baixarFn({
        data: {
          boletoId: String(b["id"]),
          motivo: motivoBaixa,
          ...(session?.access_token ? { accessToken: session.access_token } : {}),
        },
      });
    },
    onSuccess: () => {
      toast.success("Cancelamento solicitado ao Sicredi. A consulta confirmará a baixa.");
      setCancelarBoleto(null);
      setMotivoBaixa("");
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const { emAberto, liquidado, vencido, cancelados, liquidacaoSemValor } = useMemo(
    () => resumoCartoesBoletos(boletosResumo, hoje),
    [boletosResumo, hoje],
  );

  const copiar = (v: unknown) => {
    void navigator.clipboard.writeText(String(v ?? ""));
    toast.success("Copiado");
  };

  return (
    <ErpLayout
      title="Boletos"
      description="Boletos por loja, com cobrança Sicredi e Sicoob via API e acompanhamento das parcelas."
      actions={
        <div className="flex gap-2">
          <Button
            variant="secondary"
            disabled={imprimindo || !boletosFiltrados.length}
            onClick={() => setImprimindo(true)}
          >
            <Printer className="size-4" /> {imprimindo ? "Preparando…" : "Imprimir"}
          </Button>
        </div>
      }
    >
      <ContextoReferencia busca={referencia} to="/boletos" />
      <AlertDialog
        open={!!cancelarBoleto}
        onOpenChange={(v) => {
          if (!v && !baixar.isPending) setCancelarBoleto(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancelar cobrança bancária?</AlertDialogTitle>
            <AlertDialogDescription>
              Cliente: {cliName(cancelarBoleto?.["cliente_id"])} · Nosso número:{" "}
              {String(cancelarBoleto?.["nosso_numero"] ?? "")} · Valor:{" "}
              {brl(cancelarBoleto?.["valor"])}. O pedido de baixa será enviado ao Sicredi e precisa
              de confirmação pela consulta bancária. Isso não cancela o pedido de venda, não
              registra pagamento e não quita a conta a receber. Se o cliente pagou diretamente à
              empresa, registre o valor em Contas a Receber → Receber pagamento.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Label htmlFor="motivo-baixa-boleto">Motivo obrigatório · administrador</Label>
          <Textarea
            id="motivo-baixa-boleto"
            minLength={10}
            maxLength={2000}
            value={motivoBaixa}
            disabled={baixar.isPending}
            onChange={(e) => setMotivoBaixa(e.target.value)}
            placeholder="Descreva o motivo da solicitação de baixa"
          />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={baixar.isPending}>Voltar</AlertDialogCancel>
            <Button
              variant="destructive"
              disabled={
                baixar.isPending ||
                !cancelarBoleto ||
                !roles.includes("admin") ||
                motivoBaixa.trim().length < 10
              }
              onClick={() => {
                if (cancelarBoleto) baixar.mutate(cancelarBoleto);
              }}
            >
              {baixar.isPending ? "Enviando…" : "Sim, cancelar cobrança bancária"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <div className="space-y-6">
        {canFinance && pagos.isError && (
          <p role="alert" className="rounded-lg border p-3 text-destructive">
            Não foi possível conferir boletos com título pago. Confira a fase 412.{" "}
            <Button variant="link" onClick={() => void pagos.refetch()}>
              Tentar novamente
            </Button>
          </p>
        )}
        {canFinance && alertas.length > 0 && (
          <section
            role="alert"
            className="no-print rounded-xl border-2 border-red-600 bg-red-50 p-4 text-red-950"
          >
            <h2 className="text-base font-bold">
              ⚠ Financeiro pago · {alertas.length} cobrança(s) ainda registrada(s)
            </h2>
            <p className="text-sm">
              Todas as situações da loja e modalidade selecionadas. Confira o recebimento antes de
              solicitar a baixa bancária.
            </p>
            <ul className="mt-2 max-h-60 divide-y divide-red-200 overflow-auto">
              {alertas.map((b) => {
                const id = String(b["id"]),
                  c = porPago.get(id)!;
                return (
                  <li key={id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                    <strong>
                      {c.banco.toUpperCase()} · {c.nosso_numero || "Sem número"}
                    </strong>{" "}
                    {cliName(b["cliente_id"])} · {String(b["documento"] ?? "")}/
                    {String(b["parcela"] ?? "")} · {brl(b["valor"])}
                    <strong>{avisoCobranca(c)}</strong>
                    <Link className="font-bold underline" to="/boletos" search={{ boleto: id }}>
                      Ver boleto
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {(resumo.isFetched || origem.isFetched) &&
          (!centro || bancoLoja.isFetched) &&
          bancoLoja.data?.["banco"] !== "sicoob" && (
            <SicrediAutomatico
              carteira={{ boletos: carteira ? daLoja : undefined, cliente: cliName }}
            />
          )}
        <p className="text-sm text-muted-foreground">
          Emita boletos em{" "}
          <Link to="/pedidos" search={{ pedido: undefined }} className="font-medium underline">
            Pedidos
          </Link>{" "}
          ou em{" "}
          <Link to="/receber" className="font-medium underline">
            Contas a receber
          </Link>
          . Configure banco e regras em Lojas.
        </p>
        {(bancoSicrediConfirmado || temSicredi) && <SicrediCnabPanel />}
        {bancoLoja.data?.["banco"] === "sicoob" ? (
          <p className="rounded-lg border p-3 text-sm">
            Sicoob · produção {bancoLoja.data["ativo"] === true ? "habilitada" : "desativada"}.
            Emissões reais usam a configuração de produção da loja. Configure banco e condições em
            Lojas → Cobrança por loja.
          </p>
        ) : config.data && !config.data.configurado ? (
          <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm">
            <p className="font-medium text-destructive">Registro direto pela API não configurado</p>
            <p className="mt-1 text-muted-foreground">{config.data.erro}</p>
          </div>
        ) : config.data ? (
          <p className="text-xs text-muted-foreground">
            Sicredi · ambiente <strong>{config.data.ambiente}</strong> · cooperativa{" "}
            {config.data.cooperativa} · posto {config.data.posto} · beneficiário{" "}
            {config.data.beneficiario}
          </p>
        ) : null}

        <FilterBar onClear={limparFiltros}>
          <FilterSelect
            label="Banco"
            value={filtros["banco"] ?? ""}
            onChange={(v) => setF("banco", v)}
            options={[
              { value: "sicredi", label: "Sicredi" },
              { value: "sicoob", label: "Sicoob" },
            ]}
            allLabel="Todos os bancos da loja"
          />
          <FilterText
            label="Busca (cliente/nº)"
            value={filtros["busca"] ?? ""}
            onChange={(v) => setF("busca", v)}
          />
          <FilterSelect
            label="Ordenar por"
            value={ordem}
            onChange={(v) => setF("ordem", v)}
            allLabel="Padrão: primeiro vencimento"
            options={[
              { value: "emissao_asc", label: "Emissão: mais antiga primeiro" },
              { value: "emissao_desc", label: "Emissão: mais recente primeiro" },
              { value: "vencimento_asc", label: "Vencimento: primeiro vencimento" },
              { value: "vencimento_desc", label: "Vencimento: mais recente primeiro" },
            ]}
          />
          <FilterSelect
            label="Cliente"
            value={filtros["cliente"] ?? ""}
            onChange={(v) => setF("cliente", v)}
            options={opcoesClientes}
            allLabel="Todos os clientes da loja"
          />
          <FilterSelect
            label="Representante"
            value={filtros["representante"] ?? ""}
            onChange={(v) => setF("representante", v)}
            options={opcoesRepresentantes}
            allLabel="Todos os representantes"
          />
          <FilterSelect
            label="Rota do pedido"
            value={filtros["rota"] ?? ""}
            onChange={(v) => setF("rota", v)}
            options={opcoesRotas}
          />
          <FilterSelect
            label="Forma de pagamento do pedido"
            value={filtros["forma"] ?? ""}
            onChange={(v) => setF("forma", v)}
            options={opcoesFormas}
          />
          <FilterSelect
            label="Situação do boleto"
            value={situacao}
            onChange={(v) => setF("status", v)}
            options={[
              { value: "em_aberto", label: "Em aberto (inclui vencidos)" },
              ...Object.entries(statusLabel).map(([value, label]) => ({ value, label })),
              { value: "cancelados", label: "Cancelados (baixados/cancelados)" },
            ]}
          />
          <FilterText
            label="Vencimento de"
            type="date"
            value={filtros["de"] ?? ""}
            onChange={(v) => setF("de", v)}
          />
          <FilterText
            label="Vencimento até"
            type="date"
            value={filtros["ate"] ?? ""}
            onChange={(v) => setF("ate", v)}
          />
          <FilterText
            label="Emissão de"
            type="date"
            value={filtros["emissao_de"] ?? ""}
            onChange={(v) => setF("emissao_de", v)}
          />
          <FilterText
            label="Emissão até"
            type="date"
            value={filtros["emissao_ate"] ?? ""}
            onChange={(v) => setF("emissao_ate", v)}
          />
          <FilterText
            label="Liquidação de"
            type="date"
            value={filtros["liquidacao_de"] ?? ""}
            onChange={(v) => setF("liquidacao_de", v)}
          />
          <FilterText
            label="Liquidação até"
            type="date"
            value={filtros["liquidacao_ate"] ?? ""}
            onChange={(v) => setF("liquidacao_ate", v)}
          />
          <FilterText
            label="Data do pedido de"
            type="date"
            value={filtros["pedido_de"] ?? ""}
            onChange={(v) => setF("pedido_de", v)}
          />
          <FilterText
            label="Data do pedido até"
            type="date"
            value={filtros["pedido_ate"] ?? ""}
            onChange={(v) => setF("pedido_ate", v)}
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
        {periodoInvalido && (
          <p role="alert" className="text-sm text-destructive">
            A data inicial deve ser anterior ou igual à data final de cada período.
          </p>
        )}
        {clientes.isError && (
          <p role="alert" className="text-sm text-destructive">
            Não foi possível carregar os clientes. Atualize a página para conferir os nomes e o
            filtro.
          </p>
        )}
        {bancoLoja.data?.["banco"] !== "sicoob" && canFinance && tarifas.isError && (
          <p role="alert" className="text-sm text-destructive">
            {tarifas.error.message}
          </p>
        )}

        {usarVencidos && vencidos.isSuccess && !totaisProntos && (
          <div role="status" className="text-sm text-muted-foreground">
            {resumo.isError ? (
              <Button variant="outline" onClick={() => void resumo.refetch()}>
                Recarregar totais e filtros
              </Button>
            ) : (
              "Carregando os demais totais e filtros…"
            )}
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => setF("status", "em_aberto")}
            aria-pressed={situacao === "em_aberto"}
            className="rounded-lg border border-border bg-card p-5 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary aria-pressed:border-primary aria-pressed:ring-2 aria-pressed:ring-primary"
          >
            <p className="text-sm text-muted-foreground">
              Boletos em aberto
              {totaisProntos && <span className="whitespace-nowrap"> · {emAberto.quantidade}</span>}
            </p>
            <p className="mt-2 text-2xl font-semibold">
              {totaisProntos ? brl(emAberto.valor) : "—"}
            </p>
          </button>
          <button
            type="button"
            onClick={() => setF("status", "vencido")}
            aria-pressed={situacao === "vencido"}
            className="rounded-lg border border-destructive/20 bg-card p-5 text-left transition-colors hover:bg-destructive/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive aria-pressed:border-destructive aria-pressed:ring-2 aria-pressed:ring-destructive"
          >
            <p className="text-sm text-destructive">
              Boletos vencidos
              {totaisProntos && <span className="whitespace-nowrap"> · {vencido.quantidade}</span>}
            </p>
            <p className="mt-2 text-2xl font-semibold text-destructive">
              {totaisProntos ? brl(vencido.valor) : "—"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Incluídos no total em aberto.</p>
          </button>
          <button
            type="button"
            onClick={() => setF("status", "liquidado")}
            aria-pressed={situacao === "liquidado"}
            className="rounded-lg border border-border bg-card p-5 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary aria-pressed:border-primary aria-pressed:ring-2 aria-pressed:ring-primary"
          >
            <p className="text-sm text-muted-foreground">
              Boletos liquidados
              {totaisProntos && (
                <span className="whitespace-nowrap"> · {liquidado.quantidade}</span>
              )}
            </p>
            <p className="mt-2 text-2xl font-semibold">
              {totaisProntos ? brl(liquidado.valor) : "—"}
            </p>
            {totaisProntos && liquidacaoSemValor && (
              <p className="mt-1 text-xs text-muted-foreground">
                Inclui valor nominal quando o recebido não foi informado pelo banco.
              </p>
            )}
          </button>
          <button
            type="button"
            onClick={() => setF("status", "cancelados")}
            aria-pressed={situacao === "cancelados"}
            className="rounded-lg border border-destructive/20 bg-card p-5 text-left transition-colors hover:bg-destructive/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive aria-pressed:border-destructive aria-pressed:ring-2 aria-pressed:ring-destructive"
          >
            <p className="text-sm text-destructive">
              Boletos cancelados
              {totaisProntos && (
                <span className="whitespace-nowrap"> · {cancelados.quantidade}</span>
              )}
            </p>
            <p className="mt-2 text-2xl font-semibold text-destructive">
              {totaisProntos ? brl(cancelados.valor) : "—"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Baixados ou cancelados.</p>
          </button>
        </div>

        <section className="print-area space-y-2">
          <h2 className="text-sm font-semibold">Boletos emitidos · {boletosFiltrados.length}</h2>
          {paginas > 1 && !imprimindo && (
            <nav
              aria-label="Páginas de boletos"
              className="no-print flex items-center gap-3 text-sm"
            >
              <Button
                size="sm"
                variant="outline"
                disabled={!atual}
                onClick={() => {
                  setExpandido(null);
                  setPagina(atual - 1);
                }}
              >
                Anterior
              </Button>
              <span>
                Página {atual + 1} de {paginas} · {atual * tamanho + 1}–
                {atual * tamanho + visiveis.length} de {boletosFiltrados.length}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={atual + 1 >= paginas}
                onClick={() => {
                  setExpandido(null);
                  setPagina(atual + 1);
                }}
              >
                Próxima
              </Button>
            </nav>
          )}
          {bancoLoja.data?.["banco"] === "sicoob" ? (
            <p className="text-xs text-muted-foreground">
              Os cartões consideram loja, cliente, banco, representante, rota, forma de pagamento e
              períodos selecionados; a situação selecionada filtra a listagem. Clique em um cartão
              para listar o grupo correspondente. A consulta confirma a situação bancária do boleto
              Sicoob; confira recebimentos e tarifas no financeiro antes de registrar a baixa
              financeira.
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">
              Os cartões consideram loja, cliente, banco, representante, rota, forma de pagamento e
              períodos selecionados; a situação selecionada filtra a listagem. Clique em um cartão
              para listar o grupo correspondente. Tarifas de emissão, alterações, desconto,
              abatimento, baixa/cancelamento e liquidação informadas pelo banco chegam pela coleta
              automática, inclusive para boletos encerrados. Configure conta e categoria por loja em
              Liquidação e tarifa para contabilizar as despesas. Débitos sem identificação de tarifa
              ficam para conferência; a ausência de informação não significa tarifa zero.
            </p>
          )}

          {bancoLoja.data?.["banco"] !== "sicoob" &&
            canFinance &&
            (tarifasApi.isError || statusTarifas.isError) && (
              <p role="alert" className="text-sm text-destructive">
                {tarifasApi.error?.message ?? statusTarifas.error?.message}
              </p>
            )}
          {bancoLoja.data?.["banco"] !== "sicoob" && financeiroTarifas.error && (
            <p role="alert" className="text-sm text-destructive">
              {financeiroTarifas.error.message}
            </p>
          )}
          {canFinance && pagos.isError && (
            <p role="alert" className="rounded-lg border p-3 text-destructive">
              Não foi possível conferir boletos com título pago. Confira a fase 412.{" "}
              <Button variant="link" onClick={() => void pagos.refetch()}>
                Tentar novamente
              </Button>
            </p>
          )}
          {canFinance && alertas.length > 0 && (
            <section
              role="alert"
              className="no-print rounded-xl border-2 border-red-600 bg-red-50 p-4 text-red-950"
            >
              <h2 className="text-base font-bold">
                ⚠ Financeiro pago · {alertas.length} cobrança(s) ainda registrada(s)
              </h2>
              <p className="text-sm">
                Todas as situações da loja e modalidade selecionadas. Confira o recebimento antes de
                solicitar a baixa bancária.
              </p>
              <ul className="mt-2 max-h-60 divide-y divide-red-200 overflow-auto">
                {alertas.map((b) => {
                  const id = String(b["id"]),
                    c = porPago.get(id)!;
                  return (
                    <li key={id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                      <strong>
                        {c.banco.toUpperCase()} · {c.nosso_numero || "Sem número"}
                      </strong>{" "}
                      {cliName(b["cliente_id"])} · {String(b["documento"] ?? "")}/
                      {String(b["parcela"] ?? "")} · {brl(b["valor"])}
                      <strong>{avisoCobranca(c)}</strong>
                      <Link className="font-bold underline" to="/boletos" search={{ boleto: id }}>
                        Ver boleto
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          {(resumo.isFetched || origem.isFetched) &&
            bancoLoja.data?.["banco"] === "sicoob" &&
            centro && (
              <SicoobAutomatico
                centroId={centro}
                carteira={{ boletos: carteira ? daLoja : undefined, cliente: cliName }}
              />
            )}
          {bancoLoja.data?.["banco"] !== "sicoob" && statusTarifas.data && (
            <p className="text-xs text-muted-foreground">
              Tarifas API ·{" "}
              {statusTarifas.data.ultima_consulta
                ? `Última consulta: ${new Date(statusTarifas.data.ultima_consulta).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`
                : "Aguardando primeira consulta agendada"}{" "}
              · {statusTarifas.data.dias_pendentes} dia(s) aguardando consulta
              {statusTarifas.data.dias_com_erro > 0
                ? ` · ${statusTarifas.data.dias_com_erro} dia(s) com falha; nova tentativa automática`
                : ""}
            </p>
          )}
          <div className="rounded-lg border border-border bg-card">
            {origem.isLoading ? (
              <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Carregando...
              </div>
            ) : origem.isError || boletos.isError ? (
              <div
                role="alert"
                className="flex flex-wrap items-center gap-3 p-6 text-sm text-destructive"
              >
                {erroTempoConsulta(origem.error ?? boletos.error)
                  ? "A consulta demorou demais. Tente novamente ou selecione uma loja."
                  : (origem.error ?? boletos.error)?.message}
                <Button
                  variant="outline"
                  disabled={boletos.isFetching}
                  onClick={() => void (origem.isError ? origem : boletos).refetch()}
                >
                  Tentar novamente
                </Button>
              </div>
            ) : boletosFiltrados.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                {prioridade ? (
                  <>
                    Nenhum boleto vencido neste filtro.{" "}
                    <Button variant="link" onClick={() => setF("status", "em_aberto")}>
                      Ver boletos em aberto
                    </Button>
                  </>
                ) : (
                  "Nenhum boleto encontrado para os filtros selecionados."
                )}
              </p>
            ) : (
              <Table className="mobile-cards boletos-list">
                <TableHeader>
                  <TableRow>
                    <TableHead>Boleto / parcela</TableHead>
                    <TableHead>Cliente</TableHead>
                    <TableHead>Datas</TableHead>
                    <TableHead className="text-right">Valores</TableHead>
                    <TableHead className="text-right">Tarifas / despesas</TableHead>
                    <TableHead>Situação</TableHead>
                    <TableHead className="no-print text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visiveis.map((res) => {
                    const b = porId.get(res["id"]);
                    if (!b)
                      return (
                        <TableRow key={String(res["id"])}>
                          <TableCell>{String(res["nosso_numero"] ?? "—")}</TableCell>
                          <TableCell>{cliName(res["cliente_id"])}</TableCell>
                          <TableCell>Vencimento: {dataBr(res["vencimento"])}</TableCell>
                          <TableCell className="text-right">{brl(res["valor"])}</TableCell>
                          <TableCell colSpan={3}>
                            {boletos.isFetching ? (
                              "Carregando detalhes…"
                            ) : (
                              <Button
                                variant="link"
                                onClick={() =>
                                  void queryClient.invalidateQueries({ queryKey: ["boletos"] })
                                }
                              >
                                Atualizar lista
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    const st = String(b["status"]);
                    const alertaPago =
                      canFinance && ["registrado", "vencido"].includes(st)
                        ? porPago.get(String(b["id"]))
                        : undefined;
                    const boletoCancelado = ["baixado", "cancelado"].includes(st);
                    const id = String(b["id"]);
                    const apresentacao = apresentacaoBoleto(b, {
                      sicredi: tarifasApi.data?.get(id)?.itens ?? [],
                      sicoob: tarifasSicoob.data?.get(id) ?? [],
                    });
                    const pendencia = avisoPendencia(b, apresentacao, relogio);
                    const alteracoes = apresentacao.alteracoes;
                    const alteracao = alteracoes[0];
                    const valorAbatimento = apresentacao.abatimento;
                    const temAbatimento = valorAbatimento > 0;
                    const historicoAbatimento = apresentacao.historicoAbatimento;
                    const dataAbatimento = dataHoraBr(historicoAbatimento?.atualizadoEm);
                    const tarifa = tarifas.data?.get(id);
                    const tarifaApi = tarifasApi.data?.get(id);
                    const tarifaLiqui = tarifaLiquiBoleto(b);
                    const despesasSicoob = tarifasSicoob.data?.get(id) ?? [];
                    const resumoSicoob = resumoTarifasSicoob(despesasSicoob, tarifaLiqui);
                    const financeiro = financeiroTarifas.data?.get(id);
                    const tarifaStatus = (
                      tarifa?.["movimentos_financeiros"] as { status?: string } | null
                    )?.status;
                    const painelSicredi =
                      canFinance && b["banco"] === "sicredi" && b["canal"] === "api";
                    const documentosBoleto = (
                      <>
                        {apresentacao.podeSustar && roles.includes("admin") && (
                          <SustarProtesto boleto={b} cliente={cliName(b["cliente_id"])} />
                        )}
                        {(st === "liquidado" || !!tarifaApi || !!financeiro) &&
                          b["banco"] === "sicredi" &&
                          b["canal"] === "api" &&
                          canFinance && <LiquidacaoSicredi key={String(b["id"])} boleto={b} />}
                        {b["banco"] === "sicoob" &&
                        ["erro", "pendente", "em_processamento"].includes(
                          String(b["status"]),
                        ) ? null : b["pedido_id"] ? (
                          <EmitirBoletosPedido
                            pedidoId={String(b["pedido_id"])}
                            centroId={String(b["centro_id"] ?? "")}
                            compact
                          />
                        ) : b["conta_receber_id"] ? (
                          <EmitirBoletoTitulo
                            statusBoleto={String(b["status"] ?? "")}
                            contaId={String(b["conta_receber_id"])}
                            centroId={String(b["centro_id"] ?? "")}
                          />
                        ) : null}
                        {b["linha_digitavel"] ? (
                          <Button
                            size="sm"
                            variant="outline"
                            title="Copiar linha digitável"
                            onClick={() => copiar(b["linha_digitavel"])}
                          >
                            <Copy className="size-4" />
                            Copiar linha digitável
                          </Button>
                        ) : null}
                        {b["canal"] === "api" &&
                        st === "registrado" &&
                        b["qrcode_pix"] &&
                        b["txid"] ? (
                          <BoletoPix payload={String(b["qrcode_pix"])} txid={String(b["txid"])} />
                        ) : null}
                        {b["canal"] === "cnab240" ? (
                          <div className="space-y-2">
                            <span className="text-xs text-muted-foreground">
                              CNAB 240 · acompanhe pelo retorno
                            </span>
                            {st === "registrado" && b["qrcode_pix"] && b["txid"] ? (
                              <BoletoPix
                                payload={String(b["qrcode_pix"])}
                                txid={String(b["txid"])}
                              />
                            ) : null}
                          </div>
                        ) : b["nosso_numero"] || b["linha_digitavel"] ? (
                          <>
                            <ConfirmarNossoNumero boleto={b} />
                            {!b["nosso_numero"] && (
                              <span className="block text-xs text-muted-foreground">
                                Registro recuperado. Confirme o nosso número com o Sicredi para
                                consultar ou alterar.
                              </span>
                            )}
                          </>
                        ) : null}
                      </>
                    );
                    return (
                      <Fragment key={id}>
                        <TableRow className={alertaPago ? "bg-red-50/80" : undefined}>
                          <TableCell
                            data-label="Boleto / parcela"
                            className="whitespace-nowrap font-medium"
                          >
                            <ReferenciaRegistro tipo="receber" id={b["conta_receber_id"]}>
                              {String(b["nosso_numero"] ?? "—")}
                            </ReferenciaRegistro>
                            <span className="block text-xs font-normal text-muted-foreground">
                              <ReferenciaRegistro tipo="pedido" id={b["pedido_id"]}>
                                {String(b["documento"] ?? "—")}
                              </ReferenciaRegistro>
                              /{String(b["parcela"] ?? 1)}
                            </span>
                          </TableCell>
                          <TableCell data-label="Cliente" className="min-w-40 max-w-64 break-words">
                            <ReferenciaRegistro tipo="cliente" id={b["cliente_id"]}>
                              {cliName(b["cliente_id"])}
                            </ReferenciaRegistro>
                          </TableCell>
                          <TableCell data-label="Datas" className="whitespace-nowrap text-xs">
                            <p>
                              <span className="text-muted-foreground">Emissão:</span>{" "}
                              {dataBr(b["data_emissao"])}
                            </p>
                            <p
                              className={
                                boletoCancelado
                                  ? "my-1 rounded-md border border-destructive/20 bg-destructive/10 px-2 py-1 font-semibold text-destructive"
                                  : alteracao
                                    ? "my-1 rounded-md border border-primary/20 bg-primary/10 px-2 py-1 font-semibold text-primary"
                                    : undefined
                              }
                              title={
                                boletoCancelado
                                  ? "Baixa/cancelamento confirmado. Veja detalhes em Opções."
                                  : alteracao
                                    ? `Alterado de ${dataBr(alteracao.anterior)} para ${dataBr(alteracao.novo)}`
                                    : undefined
                              }
                            >
                              <span
                                className={
                                  boletoCancelado || alteracao ? undefined : "text-muted-foreground"
                                }
                              >
                                Vencimento:
                              </span>{" "}
                              {dataBr(b["vencimento"])}
                              {(boletoCancelado || alteracao) && (
                                <span className="block text-[11px] font-medium">
                                  {boletoCancelado
                                    ? "Boleto cancelado · ver Opções"
                                    : "Vencimento alterado · ver Opções"}
                                </span>
                              )}
                            </p>
                            {temAbatimento && (
                              <div
                                className="my-1 whitespace-normal rounded-md border border-amber-300 bg-amber-50 px-2 py-1 font-semibold text-amber-950"
                                aria-label="Abatimento confirmado"
                              >
                                Abatimento:{" "}
                                <span className="whitespace-nowrap">{brl(valorAbatimento)}</span>
                                <span className="block text-[11px] font-medium">
                                  Confirmado · ver Opções
                                </span>
                              </div>
                            )}
                            {apresentacao.descontos.length > 0 && (
                              <div
                                className="my-1 whitespace-normal rounded-md border border-primary/20 bg-primary/10 px-2 py-1 text-primary"
                                aria-label="Descontos bancários confirmados"
                              >
                                <p className="font-semibold">Desconto bancário · ver Opções</p>
                                {apresentacao.descontos.map((d, i) => (
                                  <p key={i} className="text-[11px]">
                                    {apresentacao.unidadeDesconto === "percentual"
                                      ? `${Number(d["valor"]).toLocaleString("pt-BR")}%`
                                      : apresentacao.unidadeDesconto === "valor"
                                        ? brl(d["valor"])
                                        : "Regra bancária de desconto"}{" "}
                                    até {dataBr(d["data"])}
                                  </p>
                                ))}
                              </div>
                            )}
                            <p>
                              <span className="text-muted-foreground">Liquidação:</span>{" "}
                              {dataBr(b["data_liquidacao"])}
                            </p>
                          </TableCell>
                          <TableCell
                            data-label="Valores"
                            className="whitespace-nowrap text-right tabular-nums"
                          >
                            <p>{brl(b["valor"])}</p>
                            {st === "liquidado" && (
                              <p className="text-xs text-muted-foreground">
                                {valorRecebidoBoleto(b) === null
                                  ? "Valor recebido não informado pelo banco"
                                  : `Recebido ${brl(valorRecebidoBoleto(b))}`}
                              </p>
                            )}
                          </TableCell>
                          <TableCell data-label="Tarifas / despesas" className="text-right text-xs">
                            {!canFinance ? (
                              "Acesso financeiro necessário"
                            ) : b["banco"] === "sicoob" ? (
                              <>
                                {resumoSicoob.valor !== null ? (
                                  <>
                                    <strong className="whitespace-nowrap">
                                      {brl(resumoSicoob.valor)}
                                    </strong>
                                    <span className="block text-muted-foreground">
                                      API Sicoob · {resumoSicoob.origem}
                                    </span>
                                    <span className="block text-muted-foreground">
                                      {tarifasSicoob.isError
                                        ? "Contabilização indisponível: conferir acesso/fase361"
                                        : resumoSicoob.valor === 0
                                          ? "Tarifa de liquidação zerada no retorno"
                                          : resumoSicoob.contabilizada
                                            ? "Contabilizada no financeiro"
                                            : resumoSicoob.conferir
                                              ? "Conferir contabilização"
                                              : "Informada pelo banco; contabilização pendente"}
                                    </span>
                                  </>
                                ) : (
                                  <span className="text-muted-foreground">
                                    {tarifasSicoob.isError
                                      ? "Contabilização indisponível: conferir acesso/fase361"
                                      : tarifasSicoob.isPending
                                        ? "Conferindo…"
                                        : "Sem tarifa confirmada"}
                                  </span>
                                )}
                                {resumoSicoob.contabilizada && resumoSicoob.conferir && (
                                  <span className="block text-muted-foreground">
                                    Outros débitos a conferir
                                  </span>
                                )}
                              </>
                            ) : tarifaApi && tarifaApi.valor > 0 ? (
                              <>
                                <strong className="whitespace-nowrap">
                                  {brl(tarifaApi.valor)}
                                </strong>
                                <span className="block text-muted-foreground">
                                  API {b["banco"] === "sicoob" ? "Sicoob" : "Sicredi"}
                                </span>
                                {financeiro && (
                                  <span className="block text-muted-foreground">
                                    {financeiro.every(
                                      (f) =>
                                        ["lancado", "vinculado_manual"].includes(
                                          String(f["estado"]),
                                        ) && (f["movimento"] as Row | null)?.["status"] === "ativo",
                                    )
                                      ? "Contabilizada no financeiro"
                                      : "Conferir contabilização"}
                                  </span>
                                )}
                                {tarifa && (
                                  <span className="block text-muted-foreground">
                                    Despesa{" "}
                                    {tarifaStatus === "estornado" ? "estornada" : "registrada"}:{" "}
                                    {brl(tarifa["valor"])}
                                  </span>
                                )}
                                {tarifaApi.outros > 0 && (
                                  <span className="block text-muted-foreground">
                                    Há outros débitos a conferir
                                  </span>
                                )}
                              </>
                            ) : tarifas.isPending || tarifasApi.isPending ? (
                              "Conferindo…"
                            ) : tarifas.isError || tarifasApi.isError ? (
                              "Indisponível"
                            ) : tarifa ? (
                              <>
                                <strong className="whitespace-nowrap">
                                  {brl(tarifa["valor"])}
                                </strong>
                                <span className="block text-muted-foreground">
                                  {tarifaStatus === "estornado"
                                    ? "Estornada"
                                    : tarifaStatus === "ativo"
                                      ? "Conferida no extrato"
                                      : "Conferir movimento"}
                                </span>
                              </>
                            ) : (
                              <span className="text-muted-foreground">
                                {tarifaApi?.outros
                                  ? "Débito a conferir"
                                  : financeiro?.some((f) => !!f["movimento_id"])
                                    ? "Há despesa vinculada: conferir retorno"
                                    : "Sem tarifa confirmada"}
                              </span>
                            )}
                          </TableCell>
                          <TableCell data-label="Situação">
                            {alertaPago && (
                              <strong className="mb-1 block whitespace-normal rounded-md bg-red-700 px-2 py-1 text-center text-xs font-bold uppercase text-white">
                                {avisoCobranca(alertaPago)}
                              </strong>
                            )}
                            {!!b["pagamento_apos_ajuste_285"] && (
                              <p
                                role="alert"
                                className="mb-2 rounded-md bg-destructive/10 p-2 text-xs text-destructive"
                              >
                                Pagamento recebido após o ajuste do pedido. Confira a conciliação
                                financeira; o título cancelado não foi reaberto automaticamente.
                              </p>
                            )}
                            <div className="inline-flex flex-col items-end gap-1">
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="inline-block rounded-full bg-muted px-2 py-1 text-xs font-medium">
                                  {cancelamentoBoletoPendente(b)
                                    ? "Solicitado"
                                    : (statusLabel[st] ?? st)}
                                </span>
                                {st !== "vencido" && boletoVencido(b, hoje) && (
                                  <span className="inline-block rounded-full bg-destructive/10 px-2 py-1 text-xs font-semibold text-destructive">
                                    Vencido
                                  </span>
                                )}
                              </div>
                              {apresentacao.baixaSolicitadaEm && (
                                <span
                                  className="text-xs text-muted-foreground"
                                  title="Solicitação de baixa registrada; aguarda confirmação bancária."
                                >
                                  {dataHoraBr(apresentacao.baixaSolicitadaEm)}
                                </span>
                              )}
                              {apresentacao.dataReferenciaBaixa && (
                                <span
                                  className="text-xs text-muted-foreground"
                                  title={
                                    apresentacao.origemDataBaixa === "tarifa"
                                      ? "Data de referência pela tarifa de baixa/cancelamento importada do banco."
                                      : "Data da confirmação de baixa registrada no sistema."
                                  }
                                >
                                  {dataBr(apresentacao.dataReferenciaBaixa)}
                                </span>
                              )}
                              <IndicadoresCartorio apresentacao={apresentacao} />
                            </div>
                            {pendencia && (
                              <span className="block text-xs text-amber-700">
                                {pendencia} · ver histórico
                              </span>
                            )}
                            {["erro", "em_processamento"].includes(st) && b["erro"] ? (
                              <span className="block text-xs text-destructive">
                                {String(b["erro"]).slice(0, 90)}
                              </span>
                            ) : null}
                          </TableCell>
                          <TableCell data-label="Ações" className="no-print text-right">
                            <div className="flex flex-wrap justify-end gap-2">
                              <ReimprimirBoleto boleto={b} />
                              <Button
                                size="sm"
                                variant="outline"
                                aria-expanded={expandido === id}
                                aria-controls={`boleto-opcoes-${id}`}
                                onClick={() => setExpandido(expandido === id ? null : id)}
                              >
                                {expandido === id ? "Fechar" : "Opções"}
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                        {expandido === id && (
                          <TableRow className="no-print bg-muted/20" id={`boleto-opcoes-${id}`}>
                            <TableCell colSpan={7}>
                              {temAbatimento && (
                                <div
                                  className="mb-3 space-y-1 whitespace-normal break-words rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"
                                  aria-label="Detalhes do abatimento confirmado"
                                >
                                  <p className="font-semibold">
                                    Abatimento confirmado no {apresentacao.nome}:{" "}
                                    {brl(valorAbatimento)}
                                  </p>
                                  <p>
                                    Valor nominal: {brl(b["valor"])} · Após abatimento:{" "}
                                    {brl(Number(b["valor"]) - valorAbatimento)}, antes de outros
                                    descontos ou encargos.
                                  </p>
                                  {historicoAbatimento ? (
                                    <>
                                      <p>Motivo: {historicoAbatimento.motivo}</p>
                                      <p className="text-xs">Confirmado em {dataAbatimento}</p>
                                    </>
                                  ) : (
                                    <p className="text-xs">
                                      O motivo da solicitação fica disponível para o administrador
                                      no histórico de Desconto e abatimento.
                                    </p>
                                  )}
                                  <p className="text-xs">
                                    O valor nominal foi preservado. Desconto e abatimento
                                    efetivamente recebidos são contabilizados na liquidação
                                    bancária.
                                  </p>
                                </div>
                              )}
                              {(b["ajuste_pedido_motivo_285"] ||
                                (b["pedidos"] as Row | null)?.["status"] === "cancelado") && (
                                <p className="mb-3 whitespace-normal break-words rounded-md bg-amber-50 p-2 text-xs text-amber-950">
                                  {b["ajuste_pedido_tipo_285"] === "cancelamento_pedido" ||
                                  (b["pedidos"] as Row | null)?.["status"] === "cancelado"
                                    ? "Pedido cancelado."
                                    : "Pedido com devolução e título ajustado."}{" "}
                                  {String(
                                    b["ajuste_pedido_motivo_285"] ??
                                      "Confira o histórico do pedido.",
                                  )}{" "}
                                  {st === "registrado"
                                    ? "Administrador: solicitar baixa com motivo e aguardar confirmação bancária."
                                    : "Confira a situação bancária abaixo."}
                                </p>
                              )}
                              {alteracoes.length > 0 && (
                                <div
                                  className="mb-3 space-y-2"
                                  aria-label="Histórico de alterações de vencimento confirmadas"
                                >
                                  <p className="text-xs font-medium text-muted-foreground">
                                    Alterações confirmadas pelo {apresentacao.nome} · mais recente
                                    primeiro
                                  </p>
                                  <div className="flex flex-wrap gap-2">
                                    {alteracoes.map((a) => (
                                      <Badge
                                        key={a.id}
                                        variant="outline"
                                        className="max-w-full whitespace-normal border-primary/20 bg-primary/10 text-primary"
                                      >
                                        Vencimento alterado: {dataBr(a.anterior)} → {dataBr(a.novo)}
                                      </Badge>
                                    ))}
                                  </div>
                                </div>
                              )}
                              <HistoricoBoleto
                                boletoId={id}
                                api={b["canal"] === "api" && b["ambiente"] === "producao"}
                                eventos={apresentacao.eventos}
                                banco={apresentacao.nome}
                              />
                              <p className="mb-3 break-all text-xs">
                                <span className="font-medium">Linha digitável:</span>{" "}
                                {String(b["linha_digitavel"] ?? "Não disponível")}
                              </p>
                              {canFinance &&
                                b["banco"] === "sicoob" &&
                                despesasSicoob.length > 0 && (
                                  <div className="mb-3 space-y-1 text-xs">
                                    <p className="font-medium">Tarifas Sicoob e contabilização</p>
                                    {despesasSicoob.map((t) => (
                                      <p key={String(t["transaction_id"])}>
                                        {dataBr(t["data_lancamento"])} · {brl(t["valor"])} ·{" "}
                                        {t["fonte_361"] === "liqui"
                                          ? "Liquidação LIQUI"
                                          : "Extrato"}{" "}
                                        ·{" "}
                                        {t["estado"] === "lancado" &&
                                        (t["movimento"] as Row | null)?.["status"] === "ativo"
                                          ? "Contabilizada"
                                          : "Conferência necessária"}
                                        {t["motivo_361"] ? ` · ${String(t["motivo_361"])}` : ""}
                                      </p>
                                    ))}
                                  </div>
                                )}
                              {tarifaApi && (
                                <div className="mb-3 space-y-1 text-xs">
                                  <p className="font-medium">
                                    Débitos retornados pela API Sicredi (confira a contabilização em
                                    Tarifas e financeiro)
                                  </p>
                                  {tarifaApi.itens.map((item, i) => (
                                    <p key={`${item.dia}-${i}`}>
                                      {dataBr(item.dia)} · {item.descricao} · {brl(item.valor)}
                                    </p>
                                  ))}
                                </div>
                              )}
                              {canFinance && b["banco"] === "sicredi" && b["canal"] === "api" && (
                                <PainelAcoesBoleto
                                  banco="Sicredi"
                                  documentos={documentosBoleto}
                                  consulta={
                                    <>
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        title="Consultar situação no Sicredi"
                                        disabled={consultar.isPending || !b["nosso_numero"]}
                                        onClick={() => consultar.mutate(b)}
                                      >
                                        {consultar.isPending ? "Consultando…" : "Consultar boleto"}
                                      </Button>
                                      <ConferirValoresSicredi boletoId={id} />
                                      {st !== "registrado" && <CondicoesBoletoSicredi boleto={b} />}
                                    </>
                                  }
                                  alteracoes={
                                    st === "registrado" && (
                                      <>
                                        <AlterarVencimentoBoleto boleto={b} />
                                        <CondicoesBoletoSicredi boleto={b} />
                                      </>
                                    )
                                  }
                                  cancelamento={
                                    canFinance &&
                                    b["banco"] === "sicredi" &&
                                    b["canal"] === "api" &&
                                    st === "registrado" &&
                                    roles.includes("admin") && (
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        className="text-destructive"
                                        disabled={
                                          !b["nosso_numero"] ||
                                          baixar.isPending ||
                                          cancelamentoBoletoPendente(b)
                                        }
                                        onClick={() => {
                                          setMotivoBaixa(
                                            String(b["ajuste_pedido_motivo_285"] ?? ""),
                                          );
                                          setCancelarBoleto(b);
                                        }}
                                      >
                                        Cancelar cobrança bancária
                                      </Button>
                                    )
                                  }
                                />
                              )}
                              <AcoesBoletoSicoob boleto={b} documentos={documentosBoleto} />
                              {b["banco"] !== "sicoob" && !painelSicredi && (
                                <div className="flex flex-wrap gap-2">{documentosBoleto}</div>
                              )}
                            </TableCell>
                          </TableRow>
                        )}
                      </Fragment>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </div>
        </section>
      </div>
    </ErpLayout>
  );
}
