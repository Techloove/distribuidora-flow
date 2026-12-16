import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { useSupabaseAnalitico } from "@/lib/supabase-provider";
import { usePermissoesRotinas } from "@/lib/permissoes-rotinas";
import { sicrediSustarProtesto } from "@/lib/sicredi.functions";
import { sicoobSustarProtesto } from "@/lib/sicoob.functions";
import { brl, dataHoraBr } from "@/lib/formatacao";
import { Button } from "./ui/button";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from "./ui/alert-dialog";

export function SustarProtesto({
  boleto,
  cliente,
}: {
  boleto: Record<string, unknown>;
  cliente: string;
}) {
  const { client, session, roles } = useSupabaseAnalitico();
  const permitido = usePermissoesRotinas().pode("sicoob_operar");
  const id = String(boleto["id"]),
    sicoob = boleto["banco"] === "sicoob";
  const ativo = roles.includes("admin") && (!sicoob || permitido);
  const [aberto, abrir] = useState(false),
    [motivo, editar] = useState(""),
    [confirmado, confirmar] = useState(false);
  const sicrediFn = useServerFn(sicrediSustarProtesto),
    sicoobFn = useServerFn(sicoobSustarProtesto);
  const cache = useQueryClient();
  const anterior = useQuery({
    queryKey: ["boletos", "sustacao", session?.user.id, id],
    enabled: !!client && !!session && ativo,
    retry: false,
    queryFn: async () => {
      const { data, error } = await client!
        .from("boleto_acompanhamento_399")
        .select("evento,registrado_em")
        .eq("boleto_id", id)
        .eq("chave", "sustacao402")
        .maybeSingle();
      if (error) throw error;
      return data as { evento: string; registrado_em: string } | null;
    },
  });
  const envio = useMutation({
    retry: false,
    mutationFn: () =>
      (sicoob ? sicoobFn : sicrediFn)({
        data: { accessToken: session!.access_token, boletoId: id, motivo, confirmado },
      }),
    onSuccess: (msg) => toast.success(msg),
    onError: (e: Error) => toast.error(e.message),
    onSettled: async () => {
      abrir(false);
      confirmar(false);
      editar("");
      await cache.invalidateQueries({ queryKey: ["boletos"] });
    },
  });
  if (!ativo || anterior.isPending) return null;
  if (anterior.isError) return <span>Histórico de sustação indisponível</span>;
  if (anterior.data)
    return (
      <span>
        {anterior.data.evento} · {dataHoraBr(anterior.data.registrado_em)}
      </span>
    );
  return (
    <>
      <Button size="sm" variant="outline" disabled={envio.isPending} onClick={() => abrir(true)}>
        Sustar protesto
      </Button>
      <AlertDialog
        open={aberto}
        onOpenChange={(v) => {
          if (!envio.isPending) {
            abrir(v);
            confirmar(false);
            editar("");
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Solicitar sustação do protesto?</AlertDialogTitle>
            <AlertDialogDescription>
              {sicoob ? "Sicoob" : "Sicredi"} · Boleto {String(boleto["nosso_numero"])} · {cliente}{" "}
              · {brl(boleto["valor"])}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <p className="text-sm">
            A solicitação mantém a cobrança e não registra pagamento. Pode haver custas. A
            efetivação depende do banco e do cartório.
          </p>
          <label>
            Motivo da sustação
            <textarea
              className="mt-1 block w-full rounded border p-2"
              placeholder="Informe de 10 a 500 caracteres"
              maxLength={500}
              value={motivo}
              onChange={(e) => editar(e.target.value)}
            />
          </label>
          <label className="text-sm">
            <input
              type="checkbox"
              checked={confirmado}
              onChange={(e) => confirmar(e.target.checked)}
            />{" "}
            Conferi no banco que o apontamento está ativo e o protesto ainda não foi efetivado.
          </label>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={envio.isPending}>Voltar</AlertDialogCancel>
            <Button
              disabled={envio.isPending || !confirmado || motivo.trim().length < 10}
              onClick={() => envio.mutate()}
            >
              {envio.isPending ? "Enviando…" : "Solicitar sustação"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
