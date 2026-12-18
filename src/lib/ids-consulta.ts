// A ordem visual da lista não deve mudar a chave da consulta.
export function idsConsulta(
  linhas: readonly Record<string, unknown>[],
  campo: string,
  banco?: string,
) {
  const ids = new Set<string>();
  for (const linha of linhas) {
    if (banco && linha["banco"] !== banco) continue;
    const id = linha[campo];
    if (id != null && id !== "") ids.add(String(id));
  }
  return [...ids].sort();
}
