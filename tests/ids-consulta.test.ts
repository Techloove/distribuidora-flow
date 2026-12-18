import { expect, test } from "bun:test";
import { idsConsulta } from "../src/lib/ids-consulta";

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
