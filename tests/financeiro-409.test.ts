import { test, expect } from "bun:test";
import { selecaoVisivel, totaisTitulos } from "../src/lib/integridade-consultas";
import { previsaoTitulo } from "../src/lib/lancamento-titulo";
test("totais acumulam em centavos e excluem outra loja", () => {
  const linhas = Array.from({ length: 10000 }, (_, i) => ({
    id: String(i),
    centro_id: "a",
    saldo: 0.01,
    valor_pago: 0.03,
    vencimento: "2026-12-17",
  }));
  expect(totaisTitulos([...linhas, { ...linhas[0], centro_id: "b" }], "a", "2026-12-18")).toEqual({
    aberto: 100,
    pago: 300,
    hoje: 0,
    vencido: 100,
    futuros: 0,
  });
  expect(selecaoVisivel(["1", "1", "x"], linhas)).toEqual(["1"]);
});
test("parcelas preservam cada centavo", () => {
  for (let n = 1; n <= 36; n++)
    for (const centavos of [10000, 999999, 1000001]) {
      const p = previsaoTitulo(centavos / 100, n, "2026-12-18", 30)!;
      expect(Math.round(p.primeira * 100) * (n - 1) + Math.round(p.ultima * 100)).toBe(centavos);
    }
});
