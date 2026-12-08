import type { SupabaseClient } from "@supabase/supabase-js";
import { agruparTarifasApi } from "./boletos-lista";
import { lerPaginas } from "./paginacao";
type Row = Record<string, unknown>;
/** Somente boletos vinculados aos títulos filtrados; sem consulta por linha ou novas permissões. */
export async function tarifasCartorioTitulos(
  client: SupabaseClient,
  boletos: { id: string; banco: string }[],
) {
  const ler = async (banco: string) => {
    const ids = [...new Set(boletos.filter((b) => b.banco === banco).map((b) => b.id))].sort();
    const rows: Row[] = [];
    for (let n = 0; n < ids.length; n += 100) {
      const lote = ids.slice(n, n + 100);
      if (banco === "sicredi")
        rows.push(
          ...(await lerPaginas<Row>((inicio, fim) =>
            client
              .from("sicredi_tarifas_api_280")
              .select("boleto_id,data_lancamento,tarifa_total,outros_debitos,debitos")
              .in("boleto_id", lote)
              .order("boleto_id")
              .order("data_lancamento")
              .range(inicio, fim),
          )),
        );
      else {
        try {
          rows.push(
            ...(await lerPaginas<Row>((inicio, fim) =>
              client
                .from("sicoob_tarifas_financeiro_355")
                .select("boleto_id,data_lancamento,valor,estado,descricao_bancaria_396")
                .in("boleto_id", lote)
                .order("boleto_id")
                .order("transaction_id")
                .range(inicio, fim),
            )),
          );
        } catch (e) {
          // Sem fase396, conserva a apresentação pela situação bancária disponível.
          if (!(e instanceof Error) || !/descricao_bancaria_396/.test(e.message)) throw e;
        }
      }
    }
    return rows;
  };
  const [sicredi, sicoob] = await Promise.all([ler("sicredi"), ler("sicoob")]);
  const mapaSicoob = new Map<string, Row[]>();
  for (const t of sicoob) {
    const id = String(t["boleto_id"]);
    const itens = mapaSicoob.get(id) ?? [];
    itens.push(t);
    mapaSicoob.set(id, itens);
  }
  return { sicredi: agruparTarifasApi(sicredi), sicoob: mapaSicoob };
}
