/** Contratos da API de cobrança Sicredi 3.9.1/4.0 (operações utilizadas). */
export const SICREDI_SANDBOX = {
  cooperativa: "6789",
  posto: "03",
  beneficiario: "12345",
  username: "123456789",
  password: "teste123",
} as const;
/** Mesma identificação de situação na consulta manual e no agendamento.
 * O estado só encaminha à conciliação; valores e data continuam obrigatórios.
 */
export function situacaoBoletoSicredi(json: Record<string, unknown>) {
  const situacao = String(json["situacao"] ?? json["situacaoBoleto"] ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toUpperCase();
  const inconsistente = /\b(ESTORNO|ESTORNADO|ESTORNADA|PARCIAL|PENDENTE|NAO|NÃO)\b/.test(situacao);
  return {
    situacao,
    liquidado: !inconsistente && /^LIQUIDAD[OA](?:\s|$)/.test(situacao),
    baixado: !inconsistente && /^(?:BAIXAD[OA]|CANCELAD[OA])(?:\s|$)/.test(situacao),
  };
}

function money(value: unknown, name: string) {
  if (typeof value !== "number" && typeof value !== "string")
    throw new Error(`Sicredi não informou ${name}.`);
  const raw = String(value);
  if (!/^\d+(?:\.\d{1,2})?$/.test(raw)) throw new Error(`Valor bancário inválido para ${name}.`);
  const n = Number(raw);
  if (!Number.isSafeInteger(Math.round(n * 100)) || n > 999999999999.99)
    throw new Error(`Valor bancário inválido para ${name}.`);
  return n;
}
function isoDate(value: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(`${value}T12:00:00Z`)) &&
    new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value
  );
}
export function liquidacaoSicredi(json: Record<string, unknown>) {
  const raw = json["dadosLiquidacao"];
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new Error(
      "Sicredi não informou os dados de liquidação. Concilie antes de baixar o título.",
    );
  const d = raw as Record<string, unknown>;
  let data = String(json["dataMovimento"] ?? "");
  if (data && !isoDate(data))
    throw new Error("Sicredi informou data de movimento inválida. Nenhuma baixa foi registrada.");
  if (!isoDate(data)) {
    const source = String(d["data"] ?? "");
    if (isoDate(source)) data = source;
    else if (
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(source) &&
      isoDate(source.slice(0, 10)) &&
      Number.isFinite(Date.parse(source))
    )
      data = new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Sao_Paulo",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date(source));
    else throw new Error("Sicredi não informou uma data válida de liquidação.");
  }
  const valor = money(d["valor"], "valor liquidado");
  if (valor <= 0) throw new Error("Liquidação bancária deve ter valor positivo.");
  return {
    data,
    valor,
    juros: money(d["juros"] ?? 0, "juros"),
    multa: money(d["multa"] ?? 0, "multa"),
    desconto: money(d["desconto"] ?? 0, "desconto"),
    abatimento: money(d["abatimento"] ?? 0, "abatimento"),
  };
}
export function linhaDigitavelSicredi(value: unknown) {
  const line = String(value ?? "").replace(/[ .-]/g, "");
  if (!/^748\d{44}$/.test(line))
    throw new Error(
      "Boleto sem linha digitável Sicredi válida (47 dígitos). Confira o registro no banco.",
    );
  return line;
}

/** Somente mensagens conhecidas de validação; nunca devolve corpo bruto, headers ou payload. */
export function motivoRecusaSicredi(body: string, secrets: readonly string[] = []): string | null {
  if (!body || body.length > 32_000) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return null;
  }
  const messages: string[] = [];
  const visit = (value: unknown, depth: number) => {
    if (depth > 3 || messages.length >= 3 || !value) return;
    if (Array.isArray(value)) {
      for (const item of value.slice(0, 10)) visit(item, depth + 1);
      return;
    }
    if (typeof value !== "object") return;
    const row = value as Record<string, unknown>;
    for (const key of ["mensagem", "message", "detail", "error_description"]) {
      if (typeof row[key] === "string" && row[key].trim()) {
        messages.push(row[key] as string);
        break;
      }
    }
    for (const key of ["erros", "errors", "violations", "violacoes"]) visit(row[key], depth + 1);
    if (typeof row["error"] === "object") visit(row["error"], depth + 1);
  };
  visit(parsed, 0);
  const clean = (value: string) => {
    let text = value;
    for (const secret of secrets.filter(Boolean)) {
      for (const form of [secret, encodeURIComponent(secret)])
        text = text.split(form).join("[oculto]");
    }
    return text
      .replace(/Bearer\s+[^\s,;"']+/gi, "Bearer [oculto]")
      .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[oculto]")
      .replace(
        /((?:x-api-key|api[_-]?key|password|senha|access[_-]?token|refresh[_-]?token|authorization)\s*[=:]\s*)[^\s,;"']+/gi,
        "$1[oculto]",
      )
      .replace(/[<>]/g, " ")
      .replace(/\p{Cc}/gu, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 220);
  };
  const details = [...new Set(messages.map(clean).filter(Boolean))].slice(0, 3).join(" · ");
  return details ? details.slice(0, 660) : null;
}

/** Conferência sem conciliação: tarifa não compõe nem comprova o recebimento. */
export function conferenciaValoresSicredi(json: Record<string, unknown>, valorNominal: unknown) {
  const nominal = money(valorNominal, "valor nominal");
  const raw = json["dadosLiquidacao"];
  const dados =
    raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  const pendencias: string[] = [];
  const ler = (chave: string, ausenteZero = false): number | null => {
    if (!dados) return null;
    if (dados[chave] == null && ausenteZero) return 0;
    try {
      return money(dados[chave], chave);
    } catch {
      pendencias.push(`Campo ${chave} ausente ou inválido no retorno.`);
      return null;
    }
  };
  if (!dados) pendencias.push("Sicredi não informou dados de liquidação nesta consulta.");
  const recebido = ler("valor"),
    juros = ler("juros", true),
    multa = ler("multa", true),
    desconto = ler("desconto", true),
    abatimento = ler("abatimento", true);
  const centavos = (v: number) => Math.round(v * 100);
  const esperado =
    juros !== null && multa !== null && desconto !== null && abatimento !== null
      ? (centavos(nominal) +
          centavos(juros) +
          centavos(multa) -
          centavos(desconto) -
          centavos(abatimento)) /
        100
      : null;
  let dataLiquidacao: string | null = null;
  if (dados) {
    try {
      dataLiquidacao = liquidacaoSicredi(json).data;
    } catch {
      pendencias.push("A data ou os valores não permitem confirmar uma liquidação.");
    }
  }
  return {
    situacao: situacaoBoletoSicredi(json).situacao.slice(0, 100),
    nominal,
    recebido,
    juros,
    multa,
    desconto,
    abatimento,
    esperado,
    diferenca:
      recebido !== null && esperado !== null
        ? (centavos(recebido) - centavos(esperado)) / 100
        : null,
    dataLiquidacao,
    pendencias,
  };
}
