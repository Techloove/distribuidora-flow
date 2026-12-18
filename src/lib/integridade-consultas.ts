type Row = Record<string, unknown>;

export function saldoTitulo(row: Row) {
  return Number(
    row["saldo"] ??
      Number(row["valor"] ?? 0) +
        Number(row["juros"] ?? 0) +
        Number(row["multa"] ?? 0) +
        Number(row["acrescimo"] ?? 0) -
        Number(row["desconto"] ?? 0) -
        Number(row["valor_pago"] ?? 0),
  );
}

export function tituloNoStatus(row: Row, status: string) {
  const efetivo = String(row["status_efetivo"] ?? row["status"]);
  if (status === "aberto")
    return (
      row["venda_aprovada"] !== false &&
      ["aberto", "vencido", "parcial", "vencido_parcial"].includes(efetivo)
    );
  return (
    status === "todos" ||
    efetivo === status ||
    (efetivo === "vencido_parcial" && ["vencido", "parcial"].includes(status))
  );
}

/** Usa apenas saldos que o servidor permitiu ler; ausência no centro significa zero. */
export function saldosPorProduto(rows: readonly Row[], centro: string) {
  const map = new Map<string, number>();
  for (const row of rows) {
    if (centro && row["centro_id"] !== centro) continue;
    const id = String(row["produto_id"]);
    map.set(id, (map.get(id) ?? 0) + Number(row["quantidade"] ?? 0));
  }
  return map;
}

/** Os cartões respeitam o mesmo centro da listagem, sem esconder valores pagos. */
export function totaisTitulos(rows: readonly Row[], centro: string, hoje: string) {
  let aberto = 0,
    vencido = 0,
    pago = 0,
    dia = 0,
    futuros = 0;
  for (const r of rows) {
    if (centro && r["centro_id"] !== centro) continue;
    pago += Math.round(Number(r["valor_pago"] ?? 0) * 100);
    if (r["status"] === "pago" || r["status"] === "cancelado" || r["venda_aprovada"] === false)
      continue;
    const saldo = Math.round(saldoTitulo(r) * 100);
    aberto += saldo;
    const data = String(r["vencimento"]);
    if (data < hoje) vencido += saldo;
    else if (data === hoje) dia += saldo;
    else futuros += saldo;
  }
  return {
    aberto: aberto / 100,
    vencido: vencido / 100,
    pago: pago / 100,
    hoje: dia / 100,
    futuros: futuros / 100,
  };
}

/** Operações em lote nunca incluem títulos que desapareceram dos filtros atuais. */
export function selecaoVisivel(ids: readonly string[], rows: readonly Row[]) {
  const visiveis = new Set(
    rows
      .filter((r) => !["pago", "cancelado"].includes(String(r["status"])))
      .map((r) => String(r["id"])),
  );
  return [...new Set(ids)].filter((id) => visiveis.has(id));
}

/** Data de calendário: não usa meia-noite local, que muda conforme o navegador. */
export function deslocarDataISO(data: string, dias: number) {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}
