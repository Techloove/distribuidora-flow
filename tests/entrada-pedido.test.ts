import { test, expect } from "bun:test";
import { planoEntrada } from "../src/lib/entrada-pedido";
test("entrada automática ou fixa e vencimentos a partir da aprovação", () => {
  expect(planoEntrada(10000, 3, null).entrada).toBe(2500);
  expect(planoEntrada(10000, 3, 5000).parcelas("2026-12-16", 30, 30)).toEqual([
    { parcela: 1, vencimento: "2026-12-16", valor: 5000 },
    { parcela: 2, vencimento: "2027-01-15", valor: 1666.67 },
    { parcela: 3, vencimento: "2027-02-14", valor: 1666.67 },
    { parcela: 4, vencimento: "2027-03-16", valor: 1666.66 },
  ]);
});
test("entrada precisa deixar pelo menos um centavo para cada parcela", () => {
  for (const e of [-1, 0, 99.98, 100, 101]) expect(planoEntrada(100, 3, e).valido).toBe(false);
  for (let i = 1; i <= 35; i++) {
    const p = planoEntrada(125.01, i, 10.02).parcelas("2026-12-16", 20, 15);
    expect(p.length).toBe(i + 1);
    expect(p.reduce((t, a) => t + Math.round(a.valor * 100), 0)).toBe(12501);
  }
});
