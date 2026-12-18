import { dataBr } from "./formatacao";
export type Cobranca = {
  id: string;
  conta_receber_id: string;
  data_pagamento?: string | null;
  banco: string;
  canal: string;
  ambiente: string;
  nosso_numero: string | null;
  valor: number;
  pendente: boolean;
  decisao: string | null;
};
export type Escolhas = Record<string, { decisao: "manter" | "cancelar"; justificativa: string }>;
export function montarDecisoes(cobrancas: Cobranca[], escolhas: Escolhas) {
  return cobrancas.map((b) => ({
    id: b.id,
    titulo: b.conta_receber_id,
    decisao: b.pendente ? "pendente" : (escolhas[b.id]?.decisao ?? ""),
    justificativa:
      !b.pendente && escolhas[b.id]?.decisao === "manter"
        ? escolhas[b.id]!.justificativa.trim()
        : "",
  }));
}
export function avisoCobranca(b: Cobranca) {
  const data = dataBr(b.data_pagamento);
  const pago = data === "—" ? "Financeiro pago · data indisponível" : "Financeiro pago em " + data;
  if (b.pendente) return pago + " · baixa solicitada · aguardando banco";
  if (b.decisao === "manter") return pago + " · mantido ativo";
  return pago + " · baixar boleto";
}
export function rotuloDecisao(d: string) {
  return d === "manter"
    ? "Manter boleto ativo"
    : d === "pendente"
      ? "Baixa bancária já pendente"
      : "Cancelamento escolhido · envio separado";
}
