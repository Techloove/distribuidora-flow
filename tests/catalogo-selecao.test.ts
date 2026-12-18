import { expect, test } from "bun:test";
import { catalogoDocumento } from "../src/lib/catalogo-selecao";
import { correspondeBuscaSelecao } from "../src/lib/busca-selecao";
test("catálogo de documentos preserva pesquisa e separa estoque de compras pendentes", () => {
  const produtos = [
    { id: "p", codigo: "001", descricao: "Aço", ean: "78912345", sku: "ABC", estoque_atual: 0 },
  ];
  const c = catalogoDocumento(produtos, new Map([["p", 7]]));
  const item = c.porValor.get("p")!;
  for (const termo of ["001", "aco", "78912345", "abc"])
    expect(correspondeBuscaSelecao(item.busca, termo)).toBe(true);
  expect(item.label).toBe("001 · Aço");
  expect(item.detail).toBe("est. 0 · C 7");
  expect(catalogoDocumento(produtos).porValor.get("p")?.detail).toBe("est. 0");
  expect(c.porValor.get("")?.value).toBe("");
});
