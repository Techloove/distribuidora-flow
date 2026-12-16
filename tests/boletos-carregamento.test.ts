import { test, expect } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import { createClient } from "@supabase/supabase-js";
import { consultaBoletos } from "../src/lib/consulta-boletos";
import { boletoVencido, cancelamentoBoletoPendente } from "../src/lib/boletos-lista";
import { apresentacaoBoleto } from "../src/lib/boleto-apresentacao";

test("menu e página compartilham a leitura dos vencidos apenas no mesmo escopo", async () => {
  const urls: URL[] = [];
  const client = createClient("https://teste.invalid", "anon", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input) => {
        urls.push(new URL(String(input)));
        return Response.json([
          {
            id: "1",
            status: "registrado",
            banco: "sicredi",
            situacao: "VENCIDO",
            cancelamento_sicredi_pendente: true,
            solicitacao: "2026-12-15T11:00:00Z",
          },
          {
            id: "2",
            banco: "sicoob",
            status: "registrado",
            situacaoBoleto: "VENCIDO",
            abatimento: 23,
          },
        ]);
      },
    },
  });
  const cache = new QueryClient({
    defaultOptions: { queries: { staleTime: 30000, retry: false } },
  });
  const options = (
    usuario = "u",
    loja = "a",
    modalidade = "todos",
    dia = "2026-12-16",
    prioridade = true,
  ) => consultaBoletos(client, usuario, loja, modalidade, dia, prioridade);
  await cache.prefetchQuery(options());
  const rows = await cache.fetchQuery(options());
  expect(urls).toHaveLength(1);
  const p = urls[0]!.searchParams;
  expect(p.get("centro_id")).toBe("eq.a");
  expect(p.get("data_liquidacao")).toBe("is.null");
  expect(p.get("select")).not.toContain("*");
  expect(p.getAll("or").join()).toContain("vencimento.lt.2026-12-16");
  expect(boletoVencido(rows[0]!)).toBe(true);
  expect(cancelamentoBoletoPendente(rows[0]!)).toBe(true);
  expect(apresentacaoBoleto(rows[0]!).baixaSolicitadaEm).toBe("2026-12-15T11:00:00Z");
  expect(boletoVencido(rows[1]!)).toBe(true);
  expect(apresentacaoBoleto(rows[1]!).abatimento).toBe(23);
  for (const outra of [
    options("outro"),
    options("u", "b"),
    options("u", "a", "estoque"),
    options("u", "a", "todos", "2026-12-17"),
    options("u", "a", "todos", "2026-12-16", false),
  ])
    expect(cache.getQueryData(outra.queryKey)).toBeUndefined();
  cache.clear();
});
