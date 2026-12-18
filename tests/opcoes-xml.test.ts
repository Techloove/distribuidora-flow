import { expect, test } from "bun:test";
import { opcoesProdutosXml } from "../src/lib/opcoes-xml";
import { correspondeBuscaSelecao } from "../src/lib/busca-selecao";
test("XML distingue produtos de mesmo nome por código e mantém a opção de limpar", () => {
  const c = opcoesProdutosXml([
    { id: "1", codigo: "001", descricao: "Aço", unidade: "KG" },
    { id: "2", codigo: "002", descricao: "Aço", unidade: "UN" },
  ]);
  expect(c.porValor.get("")).toBe(c.lista[0]!);
  expect(c.porValor.get("2")).toBe(c.lista[2]!);
  expect(
    c.lista.filter((o) => correspondeBuscaSelecao(o.busca, "aco 002")).map((o) => o.value),
  ).toEqual(["2"]);
  expect(c.porValor.get("1")?.label).toBe("001 · Aço · KG");
});
test("XML não reutiliza opções entre catálogos", () => {
  const primeiro = opcoesProdutosXml([{ id: "a", descricao: "Areia" }]);
  const segundo = opcoesProdutosXml([]);
  expect(segundo.porValor.has("a")).toBe(false);
  expect(segundo.indice).not.toBe(primeiro.indice);
});
