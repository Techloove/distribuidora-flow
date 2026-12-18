import { QueryClient } from "@tanstack/react-query";
import { cacheBlocoDashboard } from "../src/lib/periodo-dashboard";
import { expect, test } from "bun:test";
import {
  mesDashboardAtual,
  moverMesDashboard,
  rotuloMesDashboard,
} from "../src/lib/periodo-dashboard";
test("mês inicial usa São Paulo na virada do mês, sem importar o fuso do navegador", () => {
  expect(mesDashboardAtual(new Date("2026-11-01T02:59:59Z"))).toBe("2026-10");
  expect(mesDashboardAtual(new Date("2026-11-01T03:00:00Z"))).toBe("2026-11");
});
test("navegação atravessa anos e retorna exatamente ao mês de origem", () => {
  expect(moverMesDashboard("2026-01", -1)).toBe("2025-12");
  expect(moverMesDashboard("2025-12", 1)).toBe("2026-01");
  expect(moverMesDashboard(moverMesDashboard("2026-11", -1), 1)).toBe("2026-11");
  expect(rotuloMesDashboard("2026-11")).toBe("11/2026");
});
test("trocar o mês reutiliza dados atuais e separa competências e lojas", async () => {
  const cache = new QueryClient();
  let chamadas = 0;
  const ler = (area: string, mes: string, loja = "A") =>
    cache.fetchQuery({
      ...cacheBlocoDashboard(["dashboard", "u", loja, "todos"], area, mes),
      queryFn: async () => ++chamadas,
    });
  expect(await ler("estoque", "2026-12")).toBe(1);
  expect(await ler("estoque", "2026-11")).toBe(1);
  expect(await ler("comissoes", "2026-12")).toBe(2);
  expect(await ler("comissoes", "2026-11")).toBe(3);
  expect(await ler("comissoes", "2026-12")).toBe(2);
  expect(await ler("comissoes", "2026-12", "B")).toBe(4);
  await cache.invalidateQueries({ queryKey: ["dashboard"] });
  expect(await ler("comissoes", "2026-12")).toBe(5);
  cache.clear();
});
