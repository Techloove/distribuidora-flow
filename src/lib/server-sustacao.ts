export type PedidoSustacao = {
  accessToken: string;
  boletoId: string;
  motivo: string;
  confirmado: boolean;
};
type Row = Record<string, unknown>;
export function validarSustacao(d: PedidoSustacao, b: Row, banco: "sicredi" | "sicoob") {
  if (
    d.confirmado !== true ||
    typeof d.motivo !== "string" ||
    d.motivo.trim().length < 10 ||
    d.motivo.length > 500
  )
    throw Error("Confirme o apontamento e informe o motivo com 10 a 500 caracteres.");
  const numero = String(b["nosso_numero"] ?? "");
  if (
    b["banco"] !== banco ||
    b["canal"] !== "api" ||
    b["ambiente"] !== "producao" ||
    b["status"] !== "registrado" ||
    b["data_liquidacao"] ||
    Number(b["valor_liquidado"]) > 0 ||
    !(banco === "sicredi" ? /^\d{9}$/ : /^\d{1,18}$/).test(numero)
  )
    throw Error("Boleto indisponível para sustação.");
  return numero;
}
export async function solicitarSustacao(
  rpc: <T>(fn: string, args: Row) => Promise<T>,
  actor: string,
  d: PedidoSustacao,
  banco: "sicredi" | "sicoob",
  numero: string,
  enviar: () => Promise<number>,
) {
  const alvo = { _actor: actor, _boleto: d.boletoId };
  const op = await rpc<string>("reservar_sustacao_402", {
    ...alvo,
    _banco: banco,
    _numero: numero,
    _motivo: d.motivo.trim(),
  }).catch(() => null);
  if (!op)
    throw Error(
      "Envio bloqueado. Confira o histórico, o apontamento, as permissões e a instalação da fase 402.",
    );
  let http: number | null = null;
  try {
    http = await enviar();
  } catch {
    /* Falha de rede pode ocorrer após a entrega ao banco. */
  }
  const incerto =
    "Envio sem confirmação. Confira o histórico e consulte o banco antes de qualquer nova ação.";
  try {
    await rpc("resultado_sustacao_402", { ...alvo, _operacao: op, _http: http });
  } catch {
    throw Error(incerto);
  }
  if (http === (banco === "sicredi" ? 202 : 204))
    return "Sustação solicitada. Acompanhe a efetivação no banco.";
  if (http && [400, 401, 403, 404, 405, 422].includes(http))
    throw Error(
      "Banco recusou a solicitação (HTTP " +
        http +
        "). Confira o apontamento e a autorização do convênio.",
    );
  throw Error(incerto);
}
