import { tipoTarifaCartorio, tarifaBaixaIdentificada } from "./ocorrencias-cartorio";
import {
  alteracoesVencimentoConfirmadas,
  dataBoleto,
  cancelamentoBoletoPendente,
} from "./boletos-lista";
type Row = Record<string, unknown>;
export type EventoBoleto = {
  id: string;
  tipo: string;
  titulo: string;
  estado: string;
  motivo: string;
  nota: string;
  criadoEm: string;
  atualizadoEm: string;
  anterior: Row;
  esperado: Row;
};
const obj = (v: unknown): Row =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : {};
const lista = (v: unknown): Row[] =>
  Array.isArray(v)
    ? (v.filter((x) => x && typeof x === "object" && !Array.isArray(x)) as Row[])
    : [];
function evento(r: Row, tipo = String(r["tipo"] ?? "")): EventoBoleto {
  const esperado = obj(r["esperado"]);
  const cancelar =
    tipo === "cancelar_abatimento" ||
    (tipo === "abatimento" && Number(esperado["abatimento"]) === 0);
  return {
    id: String(r["id"] ?? ""),
    tipo: cancelar ? "abatimento" : tipo,
    titulo: cancelar
      ? "Cancelar abatimento"
      : ((
          {
            emissao: "Emissão",
            vencimento: "Alterar vencimento",
            abatimento: "Conceder abatimento",
            desconto: "Alterar desconto",
            data_desconto: "Alterar prazo do desconto",
            baixar: "Cancelamento da cobrança bancária",
          } as Record<string, string>
        )[tipo] ?? "Operação bancária"),
    estado:
      ({ reservado: "solicitado", recusado: "rejeitado" } as Record<string, string>)[
        String(r["estado"])
      ] ?? String(r["estado"] ?? ""),
    motivo: String(r["motivo"] ?? ""),
    nota: String(r["nota"] ?? ""),
    criadoEm: String(r["created_at"] ?? ""),
    atualizadoEm: String(r["updated_at"] ?? r["created_at"] ?? ""),
    anterior: obj(r["anterior"]),
    esperado,
  };
}
type Custas = { dia: string; descricao: string; valor: number };
type TarifasApresentacao = { sicredi?: Custas[]; sicoob?: Row[] };
function dataTarifaIdentificada(
  itens: Custas[],
  emissao: unknown,
  tipo: "cartorio" | "sustacao" | "baixa" = "cartorio",
) {
  const inicio = dataBoleto(emissao);
  return (
    itens
      .filter((item) => {
        const dia = dataBoleto(item.dia);
        return (
          dia &&
          (!inicio || dia >= inicio) &&
          Number.isFinite(item.valor) &&
          item.valor > 0 &&
          (tipo === "baixa"
            ? tarifaBaixaIdentificada(item.descricao)
            : tipoTarifaCartorio(item.descricao) === tipo)
        );
      })
      .map((item) => item.dia)
      .sort()
      .at(tipo === "cartorio" ? 0 : -1) ?? ""
  );
}
function diaConfirmacao(valor: unknown): string {
  const s = typeof valor === "string" ? valor : "";
  if (
    !dataBoleto(s.slice(0, 10)) ||
    !/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(s)
  )
    return "";
  const d = new Date(s);
  if (!Number.isFinite(d.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const p = (tipo: string) => parts.find((p) => p.type === tipo)?.value ?? "";
  return dataBoleto(`${p("year")}-${p("month")}-${p("day")}`);
}
function cartorioEncerrado(valor: unknown) {
  const estado = String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[_-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return (
    (!/\b(PARCIAL|PENDENTE|SOLICITAD[OA])\b/.test(estado) &&
      /^(LIQUIDAD[OA]|BAIXAD[OA]|CANCELAD[OA]|PAGO)(?: |$)/.test(estado)) ||
    [
      "RETIRADO DE CARTORIO",
      "RETIRADO DO CARTORIO",
      "RETIRADA DE CARTORIO",
      "PROTESTO SUSTADO",
      "PROTESTO CANCELADO",
      "SUSTADO",
    ].includes(estado)
  );
}
function situacaoCartorio(valor: unknown) {
  if (typeof valor !== "string") return false;
  const estado = valor
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[_-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
  return [
    "EM CARTORIO",
    "ENVIADO A CARTORIO",
    "ENVIADO AO CARTORIO",
    "ENCAMINHADO A CARTORIO",
    "ENCAMINHADO AO CARTORIO",
    "EM PROTESTO",
    "PROTESTADO",
  ].includes(estado);
}
/** Adaptadores só interpretam o retorno de cada banco. Regras visuais e histórico são compartilhados. */
const adaptadores = {
  sicredi(b: Row, tarifas: TarifasApresentacao) {
    return {
      nome: "Sicredi",
      cartorioEncerrado: cartorioEncerrado(
        obj(b["retorno"])["situacao"] ?? obj(b["retorno"])["situacaoBoleto"],
      ),
      dataCustasCartorio: dataTarifaIdentificada(tarifas.sicredi ?? [], b["data_emissao"]),
      dataTarifaSustacao: dataTarifaIdentificada(
        tarifas.sicredi ?? [],
        b["data_emissao"],
        "sustacao",
      ),
      dataTarifaBaixa: dataTarifaIdentificada(tarifas.sicredi ?? [], b["data_emissao"], "baixa"),
      emCartorio: situacaoCartorio(
        obj(b["retorno"])["situacao"] ?? obj(b["retorno"])["situacaoBoleto"],
      ),
      condicoes: obj(b["condicoes_sicredi_292"]),
      alteracoes: alteracoesVencimentoConfirmadas(b),
      eventos: [
        ...lista(b["historico_condicoes"] ?? b["abatimentos_confirmados"]).map((r) => evento(r)),
        ...lista(b["alteracoes_vencimento"]).map((r) =>
          evento(
            {
              ...r,
              anterior: { vencimento: r["vencimento_anterior"] },
              esperado: { vencimento: r["vencimento_novo"] },
            },
            "vencimento",
          ),
        ),
      ],
    };
  },
  sicoob(b: Row, tarifas: TarifasApresentacao) {
    const eventos = lista(b["operacoes_sicoob"]).map((r) => evento(r));
    const itens = (tarifas.sicoob ?? [])
      .filter(
        (t) =>
          !["estornado", "retorno_divergente", "movimento_divergente"].includes(
            String(t["estado"]),
          ),
      )
      .map((t) => ({
        dia: String(t["data_lancamento"] ?? ""),
        descricao: String(t["descricao_bancaria_396"] ?? ""),
        valor: Number(t["valor"]),
      }));
    return {
      nome: "Sicoob",
      cartorioEncerrado: cartorioEncerrado(
        obj(b["retorno"])["situacaoBoleto"] ?? obj(b["retorno"])["situacao"],
      ),
      dataCustasCartorio: dataTarifaIdentificada(itens, b["data_emissao"]),
      dataTarifaSustacao: dataTarifaIdentificada(itens, b["data_emissao"], "sustacao"),
      dataTarifaBaixa: dataTarifaIdentificada(itens, b["data_emissao"], "baixa"),
      emCartorio: situacaoCartorio(
        obj(b["retorno"])["situacaoBoleto"] ?? obj(b["retorno"])["situacao"],
      ),
      condicoes: obj(b["retorno"]),
      eventos,
      alteracoes: eventos
        .filter((e) => e.tipo === "vencimento" && e.estado === "confirmado")
        .map((e) => ({
          id: e.id,
          anterior: dataBoleto(e.anterior["vencimento"]),
          novo: dataBoleto(e.esperado["vencimento"]),
          confirmadoEm: e.atualizadoEm,
        }))
        .filter((e) => e.anterior && e.novo && e.anterior !== e.novo)
        .sort(
          (a, b) =>
            (Date.parse(b.confirmadoEm) || 0) - (Date.parse(a.confirmadoEm) || 0) ||
            b.id.localeCompare(a.id),
        ),
    };
  },
};
export function apresentacaoBoleto(b: Row, tarifas: TarifasApresentacao = {}) {
  const banco = String(b["banco"]);
  const a = adaptadores[banco as keyof typeof adaptadores]?.(b, tarifas) ?? {
    nome: "Banco",
    cartorioEncerrado: true,
    dataCustasCartorio: "",
    dataTarifaSustacao: "",
    dataTarifaBaixa: "",
    emCartorio: false,
    condicoes: {},
    eventos: [],
    alteracoes: [],
  };
  const pendenteBaixa = cancelamentoBoletoPendente(b);
  const solicitacao =
    banco === "sicoob"
      ? lista(b["operacoes_sicoob"]).find(
          (e) => e["id"] === b["sicoob_pendente_316"] && e["tipo"] === "baixar",
        )?.["created_at"]
      : obj(obj(b["retorno"])["resposta_baixa"])["_solicitado_em_sistema"];
  const baixaSolicitadaEm = pendenteBaixa && diaConfirmacao(solicitacao) ? String(solicitacao) : "";
  const datasConfirmadas = lista(b["operacoes_sicoob"])
    .filter((e) => banco === "sicoob" && e["tipo"] === "baixar" && e["estado"] === "confirmado")
    .map((e) => diaConfirmacao(e["updated_at"]))
    .filter((d) => d && (!dataBoleto(b["data_emissao"]) || d >= String(b["data_emissao"])))
    .sort();
  const dataConfirmacaoBaixa = datasConfirmadas.at(-1) ?? "";
  const encerrado = ["baixado", "cancelado"].includes(String(b["status"]));
  const dataReferenciaBaixa = encerrado ? a.dataTarifaBaixa || dataConfirmacaoBaixa : "";
  const abatimento = Number(a.condicoes["abatimento"] ?? 0);
  const eventos = a.eventos.sort(
    (a, b) =>
      (Date.parse(b.criadoEm) || 0) - (Date.parse(a.criadoEm) || 0) || b.id.localeCompare(a.id),
  );
  const historicoAbatimento = eventos.find(
    (e) =>
      e.tipo === "abatimento" &&
      e.estado === "confirmado" &&
      Number(e.esperado["abatimento"]) === abatimento,
  );
  const descontos = lista(a.condicoes["descontos"]).filter(
    (d) => Number.isFinite(Number(d["valor"])) && Number(d["valor"]) > 0 && !!dataBoleto(d["data"]),
  );
  const tipoDesconto = a.condicoes["tipoDesconto"];
  const unidadeDesconto =
    tipoDesconto === "PERCENTUAL" || tipoDesconto === 2
      ? "percentual"
      : tipoDesconto === "VALOR" || tipoDesconto === 1
        ? "valor"
        : "regra";
  const emCartorio =
    ["registrado", "vencido"].includes(String(b["status"])) &&
    !a.cartorioEncerrado &&
    (a.emCartorio || !!a.dataCustasCartorio);
  const situacaoFinanceira = String(
    banco === "sicredi"
      ? (obj(b["retorno"])["situacao"] ?? obj(b["retorno"])["situacaoBoleto"] ?? "")
      : (obj(b["retorno"])["situacaoBoleto"] ?? obj(b["retorno"])["situacao"] ?? ""),
  )
    .trim()
    .toUpperCase();
  const financeiroEncerrado =
    !/\b(PARCIAL|PENDENTE|SOLICITAD[OA])\b/.test(situacaoFinanceira) &&
    /^(LIQUIDAD[OA]|BAIXAD[OA]|CANCELAD[OA]|PAGO)(?: |$)/.test(situacaoFinanceira);
  const exibirReferencias =
    ["registrado", "vencido"].includes(String(b["status"])) && !financeiroEncerrado;
  return {
    ...a,
    emCartorio,
    podeSustar:
      emCartorio &&
      exibirReferencias &&
      b["status"] === "registrado" &&
      b["ambiente"] === "producao" &&
      b["canal"] === "api" &&
      !!b["nosso_numero"] &&
      (banco === "sicredi" || (banco === "sicoob" && !!a.dataCustasCartorio)) &&
      !pendenteBaixa &&
      !b["sicoob_pendente_316"] &&
      !b["vencimento_solicitacao_id"] &&
      !b["condicoes_pendente_292"] &&
      !b["data_liquidacao"] &&
      !Number(b["valor_liquidado"]) &&
      !/PROTESTAD|SUSTA/.test(situacaoFinanceira) &&
      (!a.dataTarifaSustacao || a.dataTarifaSustacao < a.dataCustasCartorio),
    baixaSolicitadaEm,
    baixaPendente: pendenteBaixa,
    dataReferenciaBaixa,
    origemDataBaixa: dataReferenciaBaixa ? (a.dataTarifaBaixa ? "tarifa" : "confirmacao") : null,
    origemCartorio: emCartorio ? (a.emCartorio ? "banco" : "custas") : null,
    mostrarCartorio: exibirReferencias && (emCartorio || !!a.dataCustasCartorio),
    dataCustasCartorio: exibirReferencias ? a.dataCustasCartorio : "",
    dataTarifaSustacao: exibirReferencias ? a.dataTarifaSustacao : "",
    eventos,
    descontos,
    unidadeDesconto,
    abatimento: Number.isFinite(abatimento) && abatimento > 0 ? abatimento : 0,
    historicoAbatimento,
  };
}
export const estadosEventoBoleto: Record<string, string> = {
  solicitado: "Solicitada",
  enviado: "Enviada",
  incerto: "Aguardando confirmação",
  confirmado: "Confirmada",
  rejeitado: "Recusada",
  encerrado: "Encerrada",
};

export function avisoPendencia(b: Row, a: ReturnType<typeof apresentacaoBoleto>, agora: number) {
  if (!["registrado", "em_processamento"].includes(String(b["status"]))) return "";
  const ids = [
    b["sicoob_pendente_316"],
    b["vencimento_solicitacao_id"],
    b["condicoes_pendente_292"],
  ].filter(Boolean);
  const e = a.eventos.find(
    (item) =>
      ids.includes(item.id) &&
      ["pendente", "solicitado", "enviado", "incerto"].includes(item.estado),
  );
  if (!a.baixaPendente && !e && !ids.length) return "";
  const inicio = Date.parse(a.baixaSolicitadaEm || e?.criadoEm || "");
  return agora - inicio >= 30 * 60_000
    ? "Sem confirmação há 30 min ou mais. Consulte o banco antes de repetir"
    : "Há solicitação aguardando confirmação";
}
