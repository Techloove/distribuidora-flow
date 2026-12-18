import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useCentroValido } from "@/lib/centros-acesso";
import { useSupabase } from "@/lib/supabase-provider";
import { VERSAO_SISTEMA } from "@/lib/versao";
import { dataHoraBr } from "@/lib/formatacao";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

type Relatorio = {
  hora: string;
  verificados: number;
  total: number;
  automacoes: { banco: string; ativo: boolean; ultima_chamada: string | null }[];
  alertas: { id: string; banco: string; nosso_numero: string; motivo: string }[];
};
export function DiagnosticoAdmin() {
  const { roles, user } = useSupabase();
  if (!user || !roles.includes("admin")) return null;
  return <Painel key={user.id} />;
}
function Painel() {
  const { client, user } = useSupabase();
  const { centro, isLoading, error, todos } = useCentroValido();
  const [aberto, abrir] = useState(false);
  const pronto = !!client && !isLoading && !error && (todos || !!centro);
  const q = useQuery({
    queryKey: ["diagnostico409", user?.id, centro],
    enabled: aberto && pronto,
    retry: false,
    staleTime: 30000,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      const inicio = performance.now();
      const { data, error } = await client!
        .rpc("diagnostico_409", { _centro: centro || null })
        .abortSignal(signal);
      if (error) throw new Error(error.code);
      return { ...(data as Relatorio), ms: Math.round(performance.now() - inicio) };
    },
  });
  const r = q.data;
  async function copiar() {
    if (!r) return;
    const motivos: Record<string, number> = {};
    for (const a of r.alertas) motivos[a.motivo] = (motivos[a.motivo] ?? 0) + 1;
    try {
      await navigator.clipboard.writeText(
        JSON.stringify(
          {
            versao: VERSAO_SISTEMA,
            fase: 409,
            hora: r.hora,
            tempoMs: r.ms,
            verificados: r.verificados,
            totalAlertas: r.total,
            motivosNaAmostra: motivos,
            automacoes: r.automacoes.map(({ banco, ativo, ultima_chamada }) => ({
              banco,
              ativo,
              ultima_chamada,
            })),
          },
          null,
          2,
        ),
      );
      toast.success("Resumo copiado sem identificação dos boletos");
    } catch {
      toast.error("O navegador bloqueou a cópia.");
    }
  }
  return (
    <section className="no-print mb-4 rounded-2xl border bg-card p-4 text-sm">
      <Button variant="outline" aria-expanded={aberto} onClick={() => abrir(!aberto)}>
        {aberto ? "Fechar diagnóstico" : "Central de Diagnóstico"}
      </Button>
      {aberto && (
        <div className="mt-3 space-y-3">
          <p>
            Versão {VERSAO_SISTEMA} · Loja selecionada ou todas as permitidas · Ambas as modalidades
            · Boletos registrados e liquidados por API em produção.
          </p>
          <Button size="sm" disabled={!pronto || q.isFetching} onClick={() => void q.refetch()}>
            Atualizar diagnóstico
          </Button>
          {q.isFetching || isLoading ? (
            <p role="status">Conferindo dados…</p>
          ) : !pronto || q.isError ? (
            <p role="alert">
              {q.error?.message === "PGRST202"
                ? "Aplique a fase 409 no banco e atualize o diagnóstico."
                : "Consulta indisponível. Confira a loja e as permissões."}{" "}
              {q.error?.message}
            </p>
          ) : (
            r && (
              <>
                <p>
                  Consulta em {dataHoraBr(r.hora)} · Resposta em {r.ms} ms · {r.verificados} boletos
                  verificados
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {r.automacoes.map((a) => (
                    <div className="rounded-xl border p-3" key={a.banco}>
                      <strong>{a.banco}</strong> · Rotina geral {a.ativo ? "ativa" : "desativada"}
                      <p>
                        Última chamada do servidor ·{" "}
                        {a.ultima_chamada ? dataHoraBr(a.ultima_chamada) : "Sem registro"}
                      </p>
                      {a.ativo &&
                        (!a.ultima_chamada ||
                          Date.parse(r.hora) - Date.parse(a.ultima_chamada) > 900000) && (
                          <p className="text-destructive">Sem chamada nos últimos 15 minutos</p>
                        )}
                    </div>
                  ))}
                </div>
                <p className="font-medium">
                  {r.total} alerta(s) para conferência {r.total > 50 && "· Primeiros 50"}
                </p>
                {r.alertas.map((a) => (
                  <div key={a.id + a.motivo}>
                    <a className="underline" href={"/boletos?boleto=" + encodeURIComponent(a.id)}>
                      {a.banco} · {a.nosso_numero || "Ver boleto"}
                    </a>{" "}
                    · {a.motivo}
                  </div>
                ))}
                <p className="text-xs">
                  O painel consulta registros internos. Confira o retorno bancário antes de agir. Um
                  boleto pode gerar vários alertas.
                </p>
                <Button onClick={copiar} size="sm">
                  Copiar diagnóstico
                </Button>
              </>
            )
          )}
        </div>
      )}
    </section>
  );
}
