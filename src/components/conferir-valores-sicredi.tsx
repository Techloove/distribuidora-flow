import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { sicrediConferirValores } from "@/lib/sicredi.functions";
import { useSupabase } from "@/lib/supabase-provider";
import { brl, dataBr, dataHoraBr } from "@/lib/formatacao";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";
export function ConferirValoresSicredi({ boletoId }: { boletoId: string }) {
  const { session } = useSupabase();
  const [aberto, setAberto] = useState(false);
  const consultar = useServerFn(sicrediConferirValores);
  const q = useMutation({
    mutationFn: () => consultar({ data: { boletoId, accessToken: session?.access_token ?? "" } }),
  });
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          setAberto(true);
          q.reset();
          q.mutate();
        }}
      >
        Conferir valores no banco
      </Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Conferência do boleto Sicredi</DialogTitle>
            <DialogDescription>
              Consulta somente leitura. Não gera baixa nem altera a cobrança. Tarifa bancária é uma
              despesa separada e não comprova pagamento.
            </DialogDescription>
          </DialogHeader>
          {q.isPending && <p role="status">Consultando valores no Sicredi…</p>}
          {q.isError && (
            <p role="alert" className="text-destructive">
              {q.error.message}
            </p>
          )}
          {q.data && (
            <>
              <p className="text-sm">
                Boleto {q.data.nossoNumero} · {q.data.ambiente} · consulta em{" "}
                {dataHoraBr(q.data.consultadoEm)}
              </p>
              <p className="font-medium">Situação no banco: {q.data.situacao || "Não informada"}</p>
              <dl className="grid grid-cols-1 gap-3 rounded-xl border p-3 sm:grid-cols-2">
                {(
                  [
                    ["Nominal do boleto", q.data.nominal],
                    ["Recebido informado pelo banco", q.data.recebido],
                    ["Juros", q.data.juros],
                    ["Multa", q.data.multa],
                    ["Desconto", q.data.desconto],
                    ["Abatimento", q.data.abatimento],
                    ["Total esperado para conciliação", q.data.esperado],
                    ["Diferença (recebido − esperado)", q.data.diferenca],
                  ] as const
                ).map(([rotulo, valor]) => (
                  <div key={rotulo}>
                    <dt className="text-xs text-muted-foreground">{rotulo}</dt>
                    <dd className="font-semibold">
                      {valor === null ? "Não informado" : brl(valor)}
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="text-sm">
                Data de liquidação informada:{" "}
                {q.data.dataLiquidacao ? dataBr(q.data.dataLiquidacao) : "Não informada"}
              </p>
              {q.data.pendencias.map((p) => (
                <p key={p} className="text-sm text-amber-800">
                  {p}
                </p>
              ))}
              <p className="text-xs text-muted-foreground">
                O total esperado é nominal + juros + multa − desconto − abatimento. Encargos
                ausentes em dados de liquidação são considerados zero pelo validador. A tarifa não é
                somada nem descontada para forçar a conciliação.
              </p>
              <details>
                <summary className="cursor-pointer text-sm">Dados para suporte</summary>
                <textarea
                  aria-label="Diagnóstico do boleto para suporte"
                  readOnly
                  className="mt-2 h-40 w-full rounded-lg border p-2 text-xs"
                  value={JSON.stringify(q.data, null, 2)}
                />
              </details>
              <Button
                variant="outline"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(JSON.stringify(q.data, null, 2));
                    toast.success("Diagnóstico copiado");
                  } catch {
                    toast.error("Selecione e copie o texto em Dados para suporte.");
                  }
                }}
              >
                Copiar diagnóstico
              </Button>
            </>
          )}
          <Button variant="outline" disabled={q.isPending} onClick={() => q.mutate()}>
            Consultar novamente
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
