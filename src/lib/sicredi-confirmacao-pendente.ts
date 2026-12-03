import { condicoesSicredi } from "./sicredi-condicoes";
import { linhaDigitavelSicredi } from "./sicredi-api";
/** Projeção mínima da consulta GET; não contém dados do pagador nem envia instruções. */
export function confirmacaoPendenteSicredi(
  raw: Record<string, unknown>,
  b: { nosso_numero: string; linha_digitavel?: string; valor?: number },
) {
  if (
    !b.linha_digitavel ||
    String(raw["nossoNumero"] ?? "") !== b.nosso_numero ||
    linhaDigitavelSicredi(raw["linhaDigitavel"]) !== linhaDigitavelSicredi(b.linha_digitavel)
  )
    throw Error("IDENTIDADE_DIVERGENTE");
  const condicoes = condicoesSicredi(raw);
  if (condicoes.nominal !== Number(b.valor)) throw Error("VALOR_DIVERGENTE");
  return {
    nosso_numero: b.nosso_numero,
    linha_digitavel: linhaDigitavelSicredi(b.linha_digitavel),
    condicoes,
  };
}
