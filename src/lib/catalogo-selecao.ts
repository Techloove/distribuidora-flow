import { indexarPrimeiro } from "./indices-listas";
import type { TextoBuscaPreparado } from "./busca-selecao";

export function criarCatalogo(
  lista: { value: string; label: string; busca: string; disabled: boolean; detail: string }[],
) {
  return {
    lista,
    porValor: indexarPrimeiro(lista, (o) => o.value),
    indice: new WeakMap<(typeof lista)[number], TextoBuscaPreparado>(),
  };
}

export function catalogoDocumento(
  produtos: readonly Record<string, unknown>[],
  comprados?: ReadonlyMap<string, number>,
) {
  const vazio = "Buscar por código ou nome";
  return criarCatalogo([
    { value: "", label: vazio, busca: vazio, disabled: false, detail: "" },
    ...produtos.map((p) => {
      const value = String(p["id"]);
      const label = `${String(p["codigo"] ?? "—")} · ${String(p["descricao"])}`;
      const quantidade = comprados?.get(value) ?? 0;
      return {
        value,
        label,
        busca: [label, p["ean"], p["sku"]].filter(Boolean).join(" "),
        disabled: false,
        detail: `est. ${String(p["estoque_atual"] ?? 0)}${quantidade > 0 ? ` · C ${quantidade}` : ""}`,
      };
    }),
  ]);
}
