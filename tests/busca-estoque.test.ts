import { expect, test } from "bun:test";
import { buscarNoEstoque, prepararSeletorEstoque } from "../src/lib/busca-estoque";
test("estoque ordena sem alterar o catálogo e reutiliza a lista ao limpar", () => {
  const produtos = [
    { codigo: "X-2", descricao: "Zinco" },
    { codigo: "A01", descricao: "Aço Inox" },
  ];
  const lista = prepararSeletorEstoque(produtos);
  expect(lista[0]?.produto).toBe(produtos[1]!);
  expect(buscarNoEstoque(lista, "  ACO ")[0]?.produto).toBe(produtos[1]!);
  expect(buscarNoEstoque(lista, "x-2")[0]?.produto).toBe(produtos[0]!);
  expect(buscarNoEstoque(lista, "   ")).toBe(lista);
  expect(buscarNoEstoque(lista, "ausente")).toEqual([]);
});
test("estoque mantém produtos de mesmo nome e trata código ausente", () => {
  const lista = prepararSeletorEstoque([{ descricao: "Pá" }, { descricao: "Pá", codigo: "02" }]);
  expect(buscarNoEstoque(lista, "pa")).toHaveLength(2);
  expect(buscarNoEstoque(lista, "undefined")).toEqual([]);
});
