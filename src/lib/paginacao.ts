/** Leitura ordenada em páginas para não depender do limite de resposta do PostgREST. */
export async function lerPaginas<T>(
  buscar: (
    inicio: number,
    fim: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  tamanho = 500,
  maximo = 100_000,
  tamanhoAposTimeout?: number,
): Promise<T[]> {
  const rows: T[] = [];
  for (let inicio = 0; inicio < maximo;) {
    const { data, error } = await buscar(inicio, inicio + tamanho - 1);
    if (
      error &&
      tamanhoAposTimeout &&
      tamanhoAposTimeout > 0 &&
      tamanhoAposTimeout < tamanho &&
      erroTempoConsulta(error)
    ) {
      // Retoma no mesmo deslocamento uma única vez, sem expor resultados parciais.
      tamanho = tamanhoAposTimeout;
      continue;
    }
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < tamanho) return rows;
    inicio += tamanho;
  }
  throw new Error("Consulta excede 100 mil registros; restrinja o período ou centro.");
}

export function erroTempoConsulta(error: { message: string } | null) {
  return /statement timeout/i.test(error?.message ?? "");
}
