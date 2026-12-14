import { fetchWithTimeout } from "./fetch-timeout";
import { ocorrenciasSicoob } from "./ocorrencias-sicoob";

// Registro auxiliar. Nenhuma falha aqui pode provocar reenvio de instruções.
export async function acompanharBoleto(
  id: string,
  evento: string,
  http: number | null,
  situacao?: string,
  raw?: Record<string, unknown>,
) {
  try {
    const url = process.env["EXT_SUPABASE_URL"]?.replace(/\/$/, ""),
      key = process.env["EXT_SUPABASE_SERVICE_ROLE_KEY"];
    if (!url || !key) return;
    const r = await fetchWithTimeout(
      url + "/rest/v1/boleto_acompanhamento_399?on_conflict=boleto_id,chave",
      {
        method: "POST",
        headers: {
          apikey: key,
          Authorization: "Bearer " + key,
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates,return=minimal",
        },
        body: JSON.stringify({
          boleto_id: id,
          chave: situacao ? "manual" : crypto.randomUUID(),
          evento,
          http,
          situacao,
          ocorrencias: raw ? ocorrenciasSicoob(raw) : undefined,
          registrado_em: new Date().toISOString(),
        }),
      },
      2000,
    );
    if (!r.ok) console.warn("Acompanhamento de boleto indisponível", r.status);
  } catch {
    console.warn("Falha ao registrar acompanhamento do boleto");
  }
}
