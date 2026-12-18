import { expect, test } from "bun:test";
import { idsConsulta, lerPorIds } from "../src/lib/ids-consulta";

test("pedido consulta cada produto uma vez mesmo com itens repetidos", () => {
  const itens = [
    { produto_id: "b" },
    { produto_id: null },
    { produto_id: "a" },
    { produto_id: "b" },
  ];
  expect(idsConsulta(itens, "produto_id")).toEqual(["a", "b"]);
  expect(idsConsulta(itens.reverse(), "produto_id")).toEqual(["a", "b"]);
  expect(idsConsulta([], "produto_id")).toEqual([]);
});
test("tarifas usam somente os boletos do banco selecionado", () => {
  const boletos = [
    { banco: "sicredi", id: "1" },
    { banco: "sicoob", id: "2" },
  ];
  expect(idsConsulta(boletos, "id", "sicoob")).toEqual(["2"]);
  expect(idsConsulta(boletos, "id", "sicredi")).toEqual(["1"]);
});
test("busca somente os lotes necessários e propaga falhas", async () => {
  const ids = Array.from({ length: 161 }, (_, i) => String(i));
  const lotes: number[] = [];
  const buscar = async (lote: string[]) => {
    lotes.push(lote.length);
    return lote;
  };
  expect(await lerPorIds([], buscar)).toEqual([]);
  expect(await lerPorIds(ids, buscar)).toEqual(ids);
  expect(lotes).toEqual([80, 80, 1]);
  await expect(
    lerPorIds(ids, async (lote) => {
      if (lote[0] === "80") throw new Error("falha");
      return lote;
    }),
  ).rejects.toThrow("falha");
});
