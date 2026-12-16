import { BoletosEmAtencao, type CarteiraAlerta } from "./boletos-em-atencao";
import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { sicoobStatusAutomatico } from "@/lib/sicoob.functions";
import { useSupabase } from "@/lib/supabase-provider";
import { usePermissoesRotinas } from "@/lib/permissoes-rotinas";
import { dataHoraBr } from "@/lib/formatacao";
export function SicoobAutomatico({
  centroId,
  carteira,
}: {
  centroId: string;
  carteira: CarteiraAlerta;
}) {
  const qc = useQueryClient();
  const anterior = useRef<string | null>(null);
  const { session } = useSupabase();
  const permissoes = usePermissoesRotinas();
  const status = useServerFn(sicoobStatusAutomatico);
  const q = useQuery({
    queryKey: ["sicoob-auto-status", session?.user.id, centroId],
    enabled: !!session && !!centroId && permissoes.pode("sicoob_operar"),
    refetchInterval: 60000,
    retry: false,
    queryFn: () => status({ data: { accessToken: session!.access_token, centroId } }),
  });
  const ultimaConsulta = q.data?.ultimaConsulta;
  const ultimaLiqui = q.data?.ultimaLiqui;
  useEffect(() => {
    const atual =
      ultimaConsulta || ultimaLiqui ? JSON.stringify([ultimaConsulta, ultimaLiqui]) : null;
    if (anterior.current && atual && anterior.current !== atual)
      void Promise.all(
        ["boletos", "contas_receber", "vw_titulos_receber", "movimentos_financeiros"].map((k) =>
          qc.invalidateQueries({ queryKey: [k] }),
        ),
      );
    anterior.current = atual;
  }, [ultimaConsulta, ultimaLiqui, qc]);
  if (!permissoes.pode("sicoob_operar")) return null;
  return (
    <div className="rounded-xl border bg-muted/20 p-3 text-xs text-muted-foreground">
      {q.isError ? (
        <p>
          Consulta automática Sicoob indisponível. Solicite ao administrador a verificação do
          agendamento e da configuração da loja.
        </p>
      ) : q.data ? (
        <>
          <p>
            Consulta automática Sicoob: {q.data.ativo ? "ativa" : "pausada"}. Última consulta dos
            boletos:{" "}
            {q.data.ultimaConsulta
              ? dataHoraBr(q.data.ultimaConsulta)
              : "aguardando primeira consulta"}
            .
          </p>
          {q.data.falhas > 0 && (
            <BoletosEmAtencao
              carteira={carteira}
              ids={q.data.falhas_ids_400}
              titulo={
                q.data.falhas === 1
                  ? "1 boleto aguarda nova consulta"
                  : q.data.falhas + " boletos aguardam nova consulta"
              }
            />
          )}
          <p>
            Emissões ainda sem confirmação são recuperadas por consulta pelo servidor, sem novo
            envio. Em aberto: consultas em lotes a cada {q.data.intervaloAbertoMinutos ?? 15}{" "}
            minutos, incluindo vencimentos futuros. Já liquidados: reconferência a cada seis horas.
            A identificação de novos pagamentos não espera esse intervalo. Falhas podem ampliar o
            intervalo entre tentativas. Tarifas seguem a configuração da loja: liquidação individual
            pelo LIQUI e outras tarifas pelo extrato com vínculo comprovado.
          </p>
          {q.data.baixarFinanceiro ? (
            <>
              <p>
                Baixa financeira por arquivos de liquidação: ativa. Etapas verificadas a cada{" "}
                {q.data.intervaloLiquiMinutos ?? 5} minuto(s), conforme disponibilidade do banco.
                Último ciclo concluído:{" "}
                {q.data.ultimaLiqui
                  ? dataHoraBr(q.data.ultimaLiqui)
                  : "aguardando primeiro retorno"}
                .
              </p>
              {q.data.erroLiqui && (
                <p className="text-amber-700">
                  Coleta de liquidações aguardando nova tentativa: {q.data.erroLiqui}.
                </p>
              )}
              {!!q.data.pendenciasLiqui && (
                <BoletosEmAtencao
                  carteira={carteira}
                  ids={q.data.liqui_ids_400}
                  titulo={
                    q.data.pendenciasLiqui === 1
                      ? "1 liquidação exige conferência"
                      : q.data.pendenciasLiqui + " liquidações exigem conferência"
                  }
                />
              )}
            </>
          ) : (
            <p>
              A baixa financeira automática por arquivos de liquidação ainda não está habilitada
              nesta loja.
            </p>
          )}
        </>
      ) : (
        <p>Verificando consulta automática Sicoob…</p>
      )}
    </div>
  );
}
