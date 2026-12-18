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

// Limita o tamanho do filtro IN enviado pela URL ao PostgREST.
export async function lerPorIds<T>(
  ids: readonly string[],
  buscar: (lote: string[]) => Promise<T[]>,
): Promise<T[]> {
  const dados: T[] = [];
  for (let i = 0; i < ids.length; i += 80) dados.push(...(await buscar(ids.slice(i, i + 80))));
  return dados;
}
