import { HistoricoDecisaoBoleto } from "./historico-decisao-boleto";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSupabaseAnalitico as useSupabase } from "@/lib/supabase-provider";
import type { EventoBoleto } from "@/lib/boleto-apresentacao";
import { estadosEventoBoleto } from "@/lib/boleto-apresentacao";
import { brl, dataBr, dataHoraBr } from "@/lib/formatacao";
export function HistoricoBoleto({
  eventos,
  banco,
  boletoId,
  api,
}: {
  boletoId?: string;
  api?: boolean;
  eventos: EventoBoleto[];
  banco: string;
}) {
  const [aberto, setAberto] = useState(false);
  if (!api && !eventos.length) return null;
  return (
    <details
      onToggle={(e) => setAberto(e.currentTarget.open)}
      className="my-3 rounded-md border p-3 text-sm"
    >
      <summary className="cursor-pointer font-medium">Histórico do boleto · {banco}</summary>
      {boletoId && aberto && <HistoricoDecisaoBoleto boleto={boletoId} />}
      {api && boletoId && aberto && <Acompanhamento boletoId={boletoId} />}
      <ol className="mt-3 space-y-3" aria-label="Histórico bancário do boleto">
        {eventos.map((e) => (
          <li key={`${e.tipo}-${e.id}`} className="rounded-md border p-3">
            <p className="font-medium">
              {e.titulo} · {estadosEventoBoleto[e.estado] ?? "Conferir situação"}
            </p>
            <p className="text-xs text-muted-foreground">
              Solicitada em {dataHoraBr(e.criadoEm)}
              {e.estado === "confirmado" ? ` · Confirmada em ${dataHoraBr(e.atualizadoEm)}` : ""}
            </p>
            {e.tipo === "vencimento" && (
              <p>
                {dataBr(e.anterior["vencimento"])} → {dataBr(e.esperado["vencimento"])}
              </p>
            )}
            {e.tipo === "abatimento" && (
              <p>
                Abatimento: {brl(e.anterior["abatimento"])} → {brl(e.esperado["abatimento"])}
              </p>
            )}
            {["desconto", "data_desconto"].includes(e.tipo) &&
              Array.isArray(e.esperado["descontos"]) && (
                <p className="text-xs">
                  Condições de desconto solicitadas:{" "}
                  {(e.esperado["descontos"] as Record<string, unknown>[])
                    .map(
                      (d) =>
                        `${e.esperado["tipoDesconto"] === "PERCENTUAL" || e.esperado["tipoDesconto"] === 2 ? `${Number(d["valor"]).toLocaleString("pt-BR")}%` : e.esperado["tipoDesconto"] === "VALOR" || e.esperado["tipoDesconto"] === 1 ? brl(d["valor"]) : "Regra bancária"} até ${dataBr(d["data"])}`,
                    )
                    .join("; ") || "Sem desconto"}
                </p>
              )}
            {e.motivo && <p className="whitespace-pre-wrap break-words">Motivo: {e.motivo}</p>}
            {e.nota && (
              <p className="whitespace-pre-wrap break-words text-xs text-muted-foreground">
                {e.nota}
              </p>
            )}
            {e.estado !== "confirmado" && (
              <p className="text-xs text-muted-foreground">
                Esta solicitação não representa uma alteração confirmada.
              </p>
            )}
          </li>
        ))}
      </ol>
    </details>
  );
}

function Acompanhamento({ boletoId }: { boletoId: string }) {
  const { client, session } = useSupabase();
  const consulta = useQuery({
    queryKey: ["boletos", "acompanhamento399", session?.user.id, boletoId],
    enabled: !!client && !!session,
    retry: false,
    staleTime: 0,
    refetchInterval: 60000,
    queryFn: async () => {
      const { data, error } = await client!
        .from("boleto_acompanhamento_399")
        .select("chave,evento,http,situacao,registrado_em,ocorrencias")
        .eq("boleto_id", boletoId)
        .order("registrado_em", { ascending: false });
      if (error) throw error;
      return data as {
        chave: string;
        evento: string;
        http: number | null;
        situacao: string | null;
        registrado_em: string;
        ocorrencias: { data: string; descricao: string }[] | null;
      }[];
    },
  });

  const registros = consulta.data ?? [];
  const historico = registros.find((r) => r.ocorrencias?.length)?.ocorrencias;
  const nomes: Record<string, string> = {
    "Sustação solicitada": "Sustação solicitada",
    "Sustação recusada": "Sustação recusada",
    "Sustação sem confirmação": "Sustação sem confirmação",
    "Sustação em conferência": "Sustação em conferência",
    baixar: "Cancelamento",
    abatimento: "Abatimento",
    desconto: "Desconto",
    vencimento: "Vencimento",
    cancelar_abatimento: "Cancelar abatimento",
    data_desconto: "Prazo do desconto",
  };

  return (
    <div className="mt-2 space-y-1 text-xs">
      {consulta.isLoading
        ? "Consultando histórico…"
        : consulta.isError
          ? "Acompanhamento indisponível. Confira a instalação da fase 399."
          : !registros.length
            ? "Sem consultas ou retornos HTTP registrados."
            : null}
      {registros.map((r) => (
        <p key={r.chave}>
          {r.situacao ? "Última " + r.evento.toLowerCase() : (nomes[r.evento] ?? "Instrução")} ·{" "}
          {dataHoraBr(r.registrado_em)}
          {r.http ? " · HTTP " + r.http : ""}
          {r.situacao ? " · " + r.situacao.replaceAll("_", " ") : ""}
        </p>
      ))}
      {registros.some((r) => !r.situacao) && (
        <p className="text-muted-foreground">
          O código HTTP registra a resposta ao envio. Confira a efetivação na situação bancária.
        </p>
      )}
      {historico?.map((h, i) => (
        <p key={i}>
          Sicoob · {h.data ? dataBr(h.data) + " · " : ""}
          {h.descricao}
        </p>
      ))}
    </div>
  );
}
