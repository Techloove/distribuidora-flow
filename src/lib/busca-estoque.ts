import { normalizarBuscaSelecao } from "./busca-selecao";

type Produto = Record<string, unknown>;

export function textoProdutoEstoque(p: Produto) {
  return normalizarBuscaSelecao(`${p["codigo"] ?? ""} ${p["descricao"] ?? ""}`);
}

export function prepararSeletorEstoque(produtos: readonly Produto[]) {
  const ordem = new Intl.Collator("pt-BR");
  return produtos
    .map((produto) => ({ produto, texto: textoProdutoEstoque(produto) }))
    .sort((a, b) => ordem.compare(String(a.produto["descricao"]), String(b.produto["descricao"])));
}

export function buscarNoEstoque(lista: ReturnType<typeof prepararSeletorEstoque>, busca: string) {
  const termo = normalizarBuscaSelecao(busca);
  return termo ? lista.filter((item) => item.texto.includes(termo)) : lista;
}
