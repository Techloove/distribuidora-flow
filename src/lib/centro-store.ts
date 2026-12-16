import { useSyncExternalStore } from "react";

const KEY = "erp.centro";
const EVENT = "erp:centro";

export function getCentro(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

export function setCentro(id: string) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, id);
  } catch {
    /* Storage unavailable. */
  }
  window.dispatchEvent(new CustomEvent(EVENT));
}

function assinar(fn: () => void) {
  window.addEventListener(EVENT, fn);
  window.addEventListener("storage", fn);
  return () => {
    window.removeEventListener(EVENT, fn);
    window.removeEventListener("storage", fn);
  };
}

/** Lê a loja antes da primeira consulta na navegação interna. */
export function useCentro() {
  const centro = useSyncExternalStore(assinar, getCentro, () => "");
  return { centro, setCentro };
}

/** Aplica o filtro de centro a uma lista de registros com centro_id. */
export function filtrarCentro<T extends Record<string, unknown>>(rows: T[], centro: string): T[] {
  if (!centro) return rows;
  return rows.filter((r) => r["centro_id"] === centro);
}
