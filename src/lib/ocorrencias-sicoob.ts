export function ocorrenciasSicoob(raw: Record<string, unknown>) {
  const lista = raw["listaHistorico"];
  if (!Array.isArray(lista) || !lista.length) return undefined;
  const eventos = new Map<string, { data: string; descricao: string }>();
  for (const item of lista) {
    if (!item || typeof item !== "object") continue;
    const dia = String(
      item.dataMovimento ?? item.dataOcorrencia ?? item.dataHistorico ?? item.data ?? "",
    ).slice(0, 10);
    const data = /^\d{4}-\d{2}-\d{2}$/.test(dia) && Number.isFinite(Date.parse(dia)) ? dia : "";
    const texto = String(
      item.descricaoMovimento ??
        item.descricaoOcorrencia ??
        item.descricaoHistorico ??
        item.descricao ??
        item.situacaoBoleto ??
        "",
    ).trim();
    // Não copiar texto livre ou identificadores pessoais do banco.
    const descricao =
      /^(?:BAIXA|CANCELAMENTO|PROTESTO|SUSTA[ÇC][ÃA]O|LIQUIDA[ÇC][ÃA]O|ENTRADA|ALTERA[ÇC][ÃA]O|PEDIDO|CONFIRMA[ÇC][ÃA]O|SOLICITA[ÇC][ÃA]O|EM ABERTO|INSTRU[ÇC][ÃA]O|REGISTRO|REJEI[ÇC][ÃA]O)(?: (?:DE|DO|DA|EM|POR|AO|BAIXA|PROTESTO|CART[ÓO]RIO|T[ÍI]TULO|CONFIRMAD[AO]|RECUSAD[AO]|REJEITAD[AO]|PENDENTE|ACEIT[AO]|SOLICITAD[AO]|VENCIMENTO|DESCONTO|ABATIMENTO|BOLETO|PAGAMENTO|PIX|INSTRU[ÇC][ÃA]O)){0,8}$/iu.test(
        texto,
      )
        ? texto
        : "Ocorrência sem descrição reconhecida";
    eventos.set(data + descricao, { data, descricao });
  }
  const resumo = [...eventos.values()].sort((a, b) => b.data.localeCompare(a.data)).slice(0, 20);
  return resumo.length ? resumo : undefined;
}
