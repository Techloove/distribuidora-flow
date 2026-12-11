/** Classifica a referência tarifária, sem confirmar ocorrência administrativa no banco. */
export function tipoTarifaCartorio(valor: unknown): "cartorio" | "sustacao" | null {
  const d = String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .trim();
  if (/\b(ESTORNO|ESTORNAD[OA]|DEVOLUCAO|CANCELAMENTO)\b/.test(d)) return null;
  if (/\bSUSTACAO\b/.test(d))
    return /\b(TARIFAS?|TAXAS?|CUSTAS?|EMOLUMENTOS?)\b/.test(d) ? "sustacao" : null;
  return d === "CUSTAS" ||
    (/\b(CUSTAS?|EMOLUMENTOS?)\b/.test(d) && /\b(CARTORIO|PROTESTO)\b/.test(d))
    ? "cartorio"
    : null;
}

/** Baixa do boleto, separada de sustação/cancelamento de protesto e de estornos. */
export function tarifaBaixaIdentificada(valor: unknown): boolean {
  const d = String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .trim();
  return (
    !/\b(ESTORNO|ESTORNAD[OA]|DEVOLUCAO|SUSTACAO|PROTESTO|CARTORIO|LIQUIDACAO|PAGAMENTO|RECEBIMENTO|ENTRADA)\b/.test(
      d,
    ) &&
    /\b(TARIFAS?|TAXAS?)\b/.test(d) &&
    /\b(BAIXA|CANCELAMENTO)\b/.test(d)
  );
}
