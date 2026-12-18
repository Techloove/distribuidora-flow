import { indexarPrimeiro } from "./indices-listas";
import type { TextoBuscaPreparado } from "./busca-selecao";

export function opcoesProdutosXml(produtos: readonly Record<string, unknown>[]) {
  const lista = [
    {
      value: "",
      label: "Associe ao produto do ERP",
      busca: "Associe ao produto do ERP",
      disabled: false,
      detail: "",
    },
    ...produtos.map((p) => {
      const codigo = String(p["codigo"] ?? "").trim();
      const label = [codigo, p["descricao"], p["unidade"]].filter(Boolean).join(" · ");
      return { value: String(p["id"]), label, busca: label, disabled: false, detail: "" };
    }),
  ];
  return {
    lista,
    porValor: indexarPrimeiro(lista, (o) => o.value),
    indice: new WeakMap<(typeof lista)[number], TextoBuscaPreparado>(),
  };
}
