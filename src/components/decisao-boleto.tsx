import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { useSupabase } from "@/lib/supabase-provider";
import { usePermissoesRotinas } from "@/lib/permissoes-rotinas";
import { sicrediBaixarBoleto } from "@/lib/sicredi.functions";
import { sicoobPreviaBoleto, sicoobAlterarBoleto } from "@/lib/sicoob.functions";
import { brl } from "@/lib/formatacao";
import { type Cobranca } from "@/lib/decisao-boleto";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "./ui/dialog";
import { Button } from "./ui/button";

export function ConfirmarCancelamentos({
  lista,
  fechar,
}: {
  lista: Cobranca[];
  fechar: () => void;
}) {
  const { client, session, roles } = useSupabase(),
    perm = usePermissoesRotinas(),
    qc = useQueryClient();
  const sicredi = useServerFn(sicrediBaixarBoleto),
    previa = useServerFn(sicoobPreviaBoleto),
    sicoob = useServerFn(sicoobAlterarBoleto);
  const [busy, setBusy] = useState(false),
    [resultado, setResultado] = useState<Record<string, string>>({});
  async function enviar(b: Cobranca) {
    if (!session || !client || busy || resultado[b.id]) return;
    setBusy(true);
    const alvo = { boletoId: b.id, accessToken: session.access_token };
    const motivo =
      "Título quitado diretamente no financeiro. Cancelamento confirmado pelo administrador.";
    let mensagem = "";
    try {
      const { data, error } = await client
        .from("cobrancas_412")
        .select("*")
        .eq("id", b.id)
        .eq("pago", true)
        .maybeSingle();
      if (
        error ||
        !data ||
        data.pendente ||
        data.decisao !== "cancelar" ||
        data.conta_receber_id !== b.conta_receber_id ||
        data.nosso_numero !== b.nosso_numero ||
        data.banco !== b.banco ||
        data.ambiente !== "producao" ||
        data.canal !== "api" ||
        Number(data.valor) !== Number(b.valor)
      )
        throw Error("Confira o boleto atualizado antes de solicitar a baixa.");
      if (b.banco === "sicredi") {
        await sicredi({ data: { ...alvo, motivo } });
        mensagem = "Solicitação enviada ao Sicredi. Aguarde confirmação.";
      } else if (b.banco === "sicoob") {
        const p = await previa({ data: { ...alvo, sandbox: false } });
        if (p.pendente || p.condicoes?.situacao !== "EM ABERTO")
          throw Error("O Sicoob não confirmou disponibilidade para baixa. Consulte o histórico.");
        const r = await sicoob({
          data: {
            ...alvo,
            sandbox: false,
            chave: crypto.randomUUID(),
            anterior: p.condicoes,
            motivo,
            instrucao: { tipo: "baixar" },
          },
        });
        mensagem = r.mensagem;
      }
    } catch (e) {
      mensagem =
        (e instanceof Error ? e.message : "Envio não confirmado.") +
        " Pagamento preservado. Consulte o banco antes de repetir.";
    } finally {
      setResultado((r) => ({ ...r, [b.id]: mensagem }));
      setBusy(false);
      void qc.invalidateQueries({ queryKey: ["boletos"] });
      void qc.invalidateQueries({ queryKey: ["historico-titulo"] });
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !busy) fechar();
      }}
    >
      <DialogContent className="max-h-[85dvh] overflow-auto">
        <DialogHeader>
          <DialogTitle>Pagamento registrado · cancelar cobrança?</DialogTitle>
          <DialogDescription>
            Confirme o recebimento fora do boleto antes de enviar. Fechar sem enviar mantém o aviso
            em Boletos.
          </DialogDescription>
        </DialogHeader>
        {lista.map((b) => (
          <div className="space-y-2 rounded-lg border p-3 text-sm" key={b.id}>
            <p className="font-semibold capitalize">
              {b.banco} · {b.nosso_numero} · {brl(b.valor)}
            </p>
            {resultado[b.id] ? (
              <p role="status">{resultado[b.id]}</p>
            ) : b.canal !== "api" || b.ambiente !== "producao" || !b.nosso_numero ? (
              <p>Confira o cancelamento diretamente com o banco.</p>
            ) : !roles.includes("admin") ||
              (b.banco === "sicoob" && !perm.pode("sicoob_operar")) ? (
              <p>Envio pendente. Um administrador autorizado deve concluir em Boletos.</p>
            ) : (
              <Button variant="destructive" disabled={busy} onClick={() => void enviar(b)}>
                Confirmar envio ao banco
              </Button>
            )}
          </div>
        ))}
        <Button variant="outline" disabled={busy} onClick={fechar}>
          Fechar
        </Button>
      </DialogContent>
    </Dialog>
  );
}
