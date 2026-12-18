import { brl, dataBr } from "./formatacao";

type Row = Record<string, unknown>;
export function eventoFinanceiro(r: Row, nomes: ReadonlyMap<string, string>) {
  const usuario = String(r["created_by"] ?? "");
  const nome = nomes.get(usuario)?.trim();
  const estorno = r["origem"] === "estorno" || !!r["estorno_de"];
  const baixa = !estorno && r["tipo"] === "entrada" && r["origem"] === "recebimento";
  const titulo = estorno
    ? "Estorno financeiro"
    : baixa
      ? "Baixa financeira"
      : r["tipo"] === "entrada"
        ? "Recebimento lançado"
        : "Movimentação financeira";
  return {
    id: "mov:" + String(r["id"]),
    data: String(r["created_at"] ?? ""),
    titulo: titulo + (r["status"] === "estornado" ? " · Estornado" : ""),
    detalhe: [brl(r["valor"]), "Data financeira " + dataBr(r["data"]), r["descricao"]]
      .filter(Boolean)
      .join(" · "),
    usuario: nome || (usuario ? "Perfil indisponível · " + usuario : "Sem usuário registrado"),
  };
}
export function cobrancasParaConferir(titulo: Row, boletos: Row[]) {
  if (titulo["status"] !== "pago") return [];
  return boletos
    .filter((b) => b["status"] === "registrado" && b["conta_receber_id"] === titulo["id"])
    .map((b) => String(b["nosso_numero"] || "sem número"));
}
