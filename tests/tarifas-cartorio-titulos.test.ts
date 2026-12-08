import { expect, test } from "bun:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { tarifasCartorioTitulos } from "../src/lib/tarifas-cartorio-titulos";
function fixture() {
  const calls: { table: string; ids: string[] }[] = [];
  const client = {
    from(table: string) {
      let ids: string[] = [];
      const b = {
        select: () => b,
        in: (campo: string, values: string[]) => {
          expect(campo).toBe("boleto_id");
          ids = values;
          return b;
        },
        order: () => b,
        range: async () => {
          calls.push({ table, ids });
          return {
            data:
              table === "sicredi_tarifas_api_280" && ids.includes("alvo")
                ? [
                    {
                      boleto_id: "alvo",
                      data_lancamento: "2026-12-07",
                      tarifa_total: 9.19,
                      outros_debitos: 0,
                      debitos: [{ descricao: "CUSTAS", valor: 9.19 }],
                    },
                  ]
                : [],
            error: null,
          };
        },
      };
      return b;
    },
  } as unknown as SupabaseClient;
  return { client, calls };
}
test("consulta somente tarifas dos boletos recebidos e do banco correspondente", async () => {
  const f = fixture();
  const r = await tarifasCartorioTitulos(f.client, [
    { id: "alvo", banco: "sicredi" },
    { id: "alvo", banco: "sicredi" },
  ]);
  expect(f.calls).toEqual([{ table: "sicredi_tarifas_api_280", ids: ["alvo"] }]);
  expect(r.sicredi.get("alvo")?.itens).toEqual([
    { dia: "2026-12-07", descricao: "CUSTAS", valor: 9.19 },
  ]);
  expect(r.sicoob.size).toBe(0);
});
test("lista vazia não consulta histórico; lotes grandes preservam todos os IDs", async () => {
  const f = fixture();
  await tarifasCartorioTitulos(f.client, []);
  expect(f.calls.length).toBe(0);
  const ids = Array.from({ length: 201 }, (_, i) => `boleto-${i}`);
  await tarifasCartorioTitulos(
    f.client,
    ids.map((id) => ({ id, banco: "sicoob" })),
  );
  expect(f.calls.length).toBe(3);
  expect(f.calls.every((c) => c.ids.length <= 100)).toBe(true);
  expect(new Set(f.calls.flatMap((c) => c.ids))).toEqual(new Set(ids));
});
