import { useQuery } from "@tanstack/react-query";
import { useSupabase } from "@/lib/supabase-provider";
import { rotuloDecisao } from "@/lib/decisao-boleto";
import { dataHoraBr } from "@/lib/formatacao";
import { lerPaginas } from "@/lib/paginacao";
type Registro = {
  id: string;
  usuario_id: string;
  registrado_em: string;
  decisao: string;
  justificativa: string;
  boleto_id: string;
};
export function HistoricoDecisaoBoleto({ boleto, titulo }: { boleto?: string; titulo?: string }) {
  const { client, user, roles } = useSupabase();
  const q = useQuery({
    queryKey: ["boletos", "historico-decisoes412", user?.id, roles.join(","), boleto, titulo],
    enabled: !!client && !!user && !!(boleto || titulo),
    retry: false,
    queryFn: async ({ signal }) => {
      const historico = await lerPaginas<Registro>((inicio, fim) =>
        client!
          .from("decisoes_boleto_412")
          .select("id,usuario_id,registrado_em,decisao,justificativa,boleto_id")
          .eq(boleto ? "boleto_id" : "titulo_id", boleto || titulo!)
          .order("registrado_em", { ascending: false })
          .order("id")
          .range(inicio, fim)
          .abortSignal(signal),
      );
      if (!historico.length) return [];
      const autores = [...new Set(historico.map((r) => r.usuario_id))];
      const nomes = new Map<string, string>();
      for (let i = 0; i < autores.length; i += 75) {
        const { data } = await client!
          .from("profiles")
          .select("id,nome")
          .in("id", autores.slice(i, i + 75))
          .abortSignal(signal);
        for (const p of data ?? []) nomes.set(p.id, p.nome);
      }
      const numeros = new Map<string, string>();
      if (titulo) {
        const { data } = await client!
          .from("boletos")
          .select("id,nosso_numero")
          .eq("conta_receber_id", titulo)
          .abortSignal(signal);
        for (const b of data ?? []) numeros.set(b.id, b.nosso_numero);
      }
      return historico.map((r) => ({
        ...r,
        nome: nomes.get(r.usuario_id) || r.usuario_id,
        numero: numeros.get(r.boleto_id),
      }));
    },
  });
  if (q.isError)
    return (
      <p className="text-xs text-destructive">
        Histórico de decisões indisponível. Confira a fase 412.
      </p>
    );
  if (!q.data?.length) return null;
  return (
    <section className="my-2 space-y-2 text-sm">
      <h3 className="font-semibold">Decisões na quitação financeira</h3>
      {q.data.map((r) => (
        <div key={r.id} className="break-words rounded-lg border p-2">
          <strong>
            {r.numero && "Boleto " + r.numero + " · "}
            {rotuloDecisao(r.decisao)}
          </strong>
          <p>
            {r.nome} · {dataHoraBr(r.registrado_em)}
          </p>
          {r.justificativa && <p>Justificativa · {r.justificativa}</p>}
        </div>
      ))}
    </section>
  );
}
