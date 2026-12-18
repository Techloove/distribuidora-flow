import { HistoricoDecisaoBoleto } from "./historico-decisao-boleto";
import { eventoFinanceiro, cobrancasParaConferir } from "@/lib/historico-baixa";
import { lerPaginas } from "@/lib/paginacao";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Clock3 } from "lucide-react";
import { useSupabase } from "@/lib/supabase-provider";
import { useAcesso } from "@/lib/permissoes";
import { brl, dataBr, dataHoraBr } from "@/lib/formatacao";
import { OCORRENCIAS } from "@/lib/sicredi-cnab";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
type Row = Record<string, unknown>;
type Evento = { id: string; data: string; titulo: string; detalhe: string; usuario?: string };
export function HistoricoTitulo({ titulo }: { titulo: Row }) {
  const [open, setOpen] = useState(false);
  const { client, user, roles } = useSupabase();
  const acesso = useAcesso();
  const id = String(titulo["id"]);
  const q = useQuery({
    queryKey: [
      "historico-titulo",
      user?.id,
      roles.join(","),
      id,
      titulo["status"],
      acesso.pode("/boletos"),
    ],
    enabled: !!client && open,
    queryFn: async ({ signal }) => {
      const errors: string[] = [];
      const events: Evento[] = [];
      if (titulo["created_at"])
        events.push({
          id: "criacao",
          data: String(titulo["created_at"]),
          titulo: "Parcela criada",
          detalhe: `Documento ${titulo["documento"] ?? "—"} · parcela ${titulo["parcela"] ?? "—"} · ${brl(titulo["valor"])}`,
        });
      const [mov, books, cartorio] = await Promise.all([
        lerPaginas<Row>((inicio, fim) =>
          client!
            .from("movimentos_financeiros")
            .select("id,data,created_at,created_by,tipo,origem,valor,descricao,status,estorno_de")
            .eq("conta_receber_id", id)
            .order("created_at", { ascending: false })
            .order("id")
            .range(inicio, fim)
            .abortSignal(signal),
        )
          .then((data) => ({ data, error: false }))
          .catch(() => ({ data: [] as Row[], error: true })),
        acesso.pode("/boletos")
          ? client!
              .from("boletos")
              .select(
                "id,conta_receber_id,nosso_numero,canal,status,erro,created_at,data_liquidacao,valor_liquidado",
              )
              .eq("conta_receber_id", id)
              .order("created_at", { ascending: false })
              .limit(100)
          : Promise.resolve({ data: [], error: null }),
        acesso.pode("/boletos")
          ? lerPaginas<Row>((inicio, fim) =>
              client!
                .from("boleto_ocorrencias_cartorio_398")
                .select(
                  "id,boleto_id,banco,tipo,data_referencia,descricao,boleto:boletos(nosso_numero)",
                )
                .eq("titulo_id", id)
                .order("data_referencia", { ascending: false })
                .order("id")
                .range(inicio, fim),
            )
              .then((data) => ({ data, error: false }))
              .catch(() => ({ data: [] as Row[], error: true }))
          : Promise.resolve({ data: [] as Row[], error: false }),
      ]);
      if (cartorio.error)
        errors.push("Histórico de cartório e sustação indisponível. Tente atualizar.");
      for (const e of cartorio.data)
        events.push({
          id: `cartorio:${e["id"]}`,
          data: String(e["data_referencia"]),
          titulo: e["tipo"] === "sustacao" ? "Sustação" : "Cartório",
          detalhe: `${e["banco"] === "sicoob" ? "Sicoob" : "Sicredi"} · nosso número ${(e["boleto"] as Row | null)?.["nosso_numero"] ?? "—"} · referência pela data da tarifa importada · ${String(e["descricao"] ?? "")}`,
        });
      if (mov.error) errors.push("Recebimentos indisponíveis. Tente atualizar.");
      const autores = [
        ...new Set(mov.data.map((r) => String(r["created_by"] ?? "")).filter(Boolean)),
      ];
      const nomes = new Map<string, string>();
      for (let inicio = 0; inicio < autores.length; inicio += 75) {
        const perfis = await client!
          .from("profiles")
          .select("id,nome")
          .in("id", autores.slice(inicio, inicio + 75))
          .abortSignal(signal);
        if (perfis.error) {
          errors.push("Não foi possível consultar os nomes dos usuários.");
          break;
        }
        for (const perfil of perfis.data ?? [])
          nomes.set(String(perfil.id), String(perfil.nome ?? ""));
      }
      for (const r of mov.data) events.push(eventoFinanceiro(r, nomes));
      if (books.error) errors.push("Dados dos boletos indisponíveis. Tente atualizar.");
      const boletos = (books.data ?? []) as unknown as Row[];
      for (const b of boletos)
        events.push({
          id: `boleto:${b["id"]}`,
          data: String(b["created_at"] ?? ""),
          titulo: "Emissão de boleto solicitada",
          detalhe: `${b["canal"] ?? "API"} · nosso número ${b["nosso_numero"] ?? "aguardando banco"} · situação atual: ${b["status"]}${b["erro"] ? ` · ${b["erro"]}` : ""}`,
        });
      for (const b of boletos)
        if (b["data_liquidacao"])
          events.push({
            id: `liquidacao:${b["id"]}`,
            data: String(b["data_liquidacao"]),
            titulo: "Liquidação bancária",
            detalhe: `Nosso número ${b["nosso_numero"] ?? "—"} · ${brl(b["valor_liquidado"])}`,
          });
      if (boletos.length) {
        const ids = boletos.map((b) => String(b["id"]));
        const [cnab, changes] = await Promise.all([
          client!
            .from("sicredi_cnab_eventos")
            .select("*")
            .in("boleto_id", ids)
            .order("created_at", { ascending: false })
            .limit(100),
          client!
            .from("sicredi_boleto_alteracoes")
            .select("*")
            .in("boleto_id", ids)
            .order("created_at", { ascending: false })
            .limit(100),
        ]);
        if (cnab.error) errors.push("Eventos CNAB indisponíveis.");
        else
          for (const e of (cnab.data ?? []) as unknown as Row[])
            events.push({
              id: `cnab:${e["id"]}`,
              data: String(e["created_at"]),
              titulo: OCORRENCIAS[String(e["ocorrencia"])] ?? `Retorno CNAB ${e["ocorrencia"]}`,
              detalhe: "Ocorrência importada do arquivo de retorno Sicredi.",
            });
        if (changes.error) errors.push("Alterações de vencimento indisponíveis.");
        else
          for (const c of (changes.data ?? []) as unknown as Row[])
            events.push({
              id: `venc:${c["id"]}`,
              data: String(c["created_at"]),
              titulo: "Alteração de vencimento solicitada",
              detalhe: `${dataBr(c["vencimento_anterior"])} → ${dataBr(c["vencimento_novo"])} · situação atual: ${c["estado"]}`,
            });
      }
      return {
        conferir: cobrancasParaConferir(titulo, boletos),
        events: events.sort((a, b) => (Date.parse(b.data) || 0) - (Date.parse(a.data) || 0)),
        errors,
      };
    },
  });
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <Clock3 className="size-3.5" />
        Histórico
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Histórico da parcela</DialogTitle>
            <DialogDescription>
              Documento {String(titulo["documento"] ?? "—")} · parcela{" "}
              {String(titulo["parcela"] ?? "—")} · saldo {brl(titulo["saldo"])}. Eventos disponíveis
              conforme seu acesso.
            </DialogDescription>
          </DialogHeader>
          <Button
            variant="outline"
            size="sm"
            disabled={q.isFetching}
            onClick={() => void q.refetch()}
          >
            Atualizar histórico
          </Button>
          {q.isPending ? (
            <p role="status">Carregando histórico…</p>
          ) : q.isError ? (
            <p role="alert" className="text-sm text-destructive">
              Não foi possível carregar o histórico.
            </p>
          ) : (
            <>
              {!!q.data?.conferir.length && (
                <p
                  role="alert"
                  className="rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950"
                >
                  Título pago no financeiro. Ainda consta como registrado no sistema o boleto{" "}
                  {q.data.conferir.join(", ")}. Confira a situação no banco antes de qualquer nova
                  baixa ou cancelamento.
                </p>
              )}
              {q.data?.errors.map((e) => (
                <p key={e} role="alert" className="text-xs text-destructive">
                  {e}
                </p>
              ))}
              {open && acesso.pode("/boletos") && <HistoricoDecisaoBoleto titulo={id} />}
              <ol className="space-y-4 border-l pl-4">
                {q.data?.events.map((e) => (
                  <li key={e.id}>
                    <p className="text-xs text-muted-foreground">
                      {e.usuario && "Registro · "}
                      {e.data && !isNaN(Date.parse(e.data))
                        ? e.data.length === 10
                          ? dataBr(e.data)
                          : dataHoraBr(e.data)
                        : "Data não disponível"}
                    </p>
                    <h3 className="mt-1 text-sm font-medium">{e.titulo}</h3>
                    {e.usuario && (
                      <p className="mt-1 break-words text-sm">
                        Usuário do lançamento · {e.usuario}
                      </p>
                    )}
                    <p className="mt-1 break-words text-xs text-muted-foreground">{e.detalhe}</p>
                  </li>
                ))}
              </ol>
              {!q.data?.events.length && (
                <p className="text-sm text-muted-foreground">
                  Nenhum evento disponível. Situação atual: {String(titulo["status"] ?? "—")}.
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                Horários de registro em Brasília. Integrações bancárias também podem usar uma conta
                de usuário. O nome registrado por si só não comprova uma ação manual. Solicitações
                mostram o estado atual; os horários de confirmação só aparecem quando existe um
                evento registrado. Cartório e Sustação usam as datas das tarifas como referência.
                Boletos, CNAB e alterações de vencimento mostram até 100 registros por fonte.
              </p>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
