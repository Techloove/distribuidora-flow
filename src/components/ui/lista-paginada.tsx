import { useEffect, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import { Button } from "./button";

// Somente a apresentação é paginada. Totais, ações e exportações usam a lista original.
export function useListaPaginada<T>(lista: T[], contexto: unknown, tamanho = 50) {
  const chave = JSON.stringify(contexto);
  const [posicao, definir] = useState({ chave, indice: 0 });
  const [impressao, setImpressao] = useState(false);
  const paginas = Math.ceil(lista.length / tamanho);
  const indice = posicao.chave === chave ? Math.max(0, Math.min(posicao.indice, paginas - 1)) : 0;
  const inicio = indice * tamanho;
  const paginada = paginas > 1;
  useEffect(() => {
    if (!paginada) return;
    const antes = () => flushSync(() => setImpressao(true));
    const depois = () => setImpressao(false);
    window.addEventListener("beforeprint", antes);
    window.addEventListener("afterprint", depois);
    return () => {
      window.removeEventListener("beforeprint", antes);
      window.removeEventListener("afterprint", depois);
    };
  }, [paginada]);
  const itens = useMemo(
    () => (impressao || !paginada ? lista : lista.slice(inicio, inicio + tamanho)),
    [impressao, paginada, lista, inicio, tamanho],
  );
  const controles = paginada ? (
    <nav
      aria-label="Páginas da lista"
      className="no-print my-2 flex flex-wrap items-center gap-2 text-xs"
    >
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={indice === 0}
        onClick={() => definir({ chave, indice: indice - 1 })}
      >
        Anterior
      </Button>
      <label className="flex items-center gap-1">
        Página
        <select
          aria-label="Ir para página"
          className="h-8 rounded-md border bg-background px-1"
          value={indice + 1}
          onChange={(e) => definir({ chave, indice: Number(e.target.value) - 1 })}
        >
          {Array.from({ length: paginas }, (_, i) => (
            <option key={i} value={i + 1}>
              {i + 1}
            </option>
          ))}
        </select>{" "}
        de {paginas}
      </label>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={indice + 1 >= paginas}
        onClick={() => definir({ chave, indice: indice + 1 })}
      >
        Próxima
      </Button>
      <span aria-live="polite">
        {inicio + 1}–{Math.min(inicio + tamanho, lista.length)} de {lista.length}
      </span>
    </nav>
  ) : null;
  return { itens, controles };
}
