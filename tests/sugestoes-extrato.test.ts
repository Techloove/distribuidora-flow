import { expect, test } from "bun:test";
import { sugestoesExtrato, candidatosConciliacao } from "../src/lib/rotinas-distribuidora";
test("extrato preserva equivalência por conta, centavos, sinal, estado e proximidade da data", () => {
  const base = { conta_id: "a", data: "2026-10-10", valor: "10.12" };
  const linhas = [
    base,
    { ...base, valor: -10.12 },
    { ...base, valor: "0.30" },
    { ...base, conta_id: "b" },
  ];
  const m = { ...base, status: "ativo", tipo: "entrada" };
  const movimentos = [
    { ...m, data: "2026-10-17" },
    m,
    { ...m, tipo: "saida" },
    { ...m, valor: 0.1 + 0.2 },
    { ...m, conta_id: "b" },
    { ...m, status: "estornado" },
  ];
  const vinculada = { ...base, movimento_id: "x" };
  const mapa = sugestoesExtrato([...linhas, vinculada], movimentos);
  for (const l of linhas) expect(mapa.get(l)).toEqual(candidatosConciliacao(l, movimentos));
  expect(mapa.has(vinculada)).toBe(false);
  expect(mapa.get(base)).toEqual([m, movimentos[0]]);
});
