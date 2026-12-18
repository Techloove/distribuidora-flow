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
    status = "vencido",
  ) => consultaBoletos(client, usuario, loja, modalidade, dia, status);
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
    options("u", "a", "todos", "2026-12-16", ""),
  ])
    expect(cache.getQueryData(outra.queryKey)).toBeUndefined();
  cache.clear();
});

test("Liquidados retoma após timeout sem perder ou repetir boletos e não mistura filtros", async () => {
  const urls: URL[] = [];
  const client = createClient("https://teste.invalid", "anon", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input) => {
        const url = new URL(String(input));
        urls.push(url);
        const p = url.searchParams,
          offset = Number(p.get("offset")),
          limite = Number(p.get("limit"));
        if (p.get("status") !== "eq.liquidado") return Response.json([]);
        if (offset === 80 && limite === 80)
          return Response.json(
            { code: "57014", message: "canceling statement due to statement timeout" },
            { status: 500 },
          );
        return Response.json(
          Array.from({ length: Math.min(limite, 188 - offset) }, (_, i) => ({
            id: offset + i,
            status: "liquidado",
          })),
        );
      },
    },
  });
  const cache = new QueryClient();
  const ler = (status: string) =>
    cache.fetchQuery(consultaBoletos(client, "user", "loja", "todos", "2026-12-16", status));
  const rows = await ler("liquidado");
  expect(rows.map((r) => r["id"])).toEqual(Array.from({ length: 188 }, (_, i) => i));
  expect(
    urls.slice(0, 3).map((u) => [u.searchParams.get("offset"), u.searchParams.get("limit")]),
  ).toEqual([
    ["0", "80"],
    ["80", "80"],
    ["80", "20"],
  ]);
  await ler("");
  expect(urls.at(-1)?.searchParams.has("status")).toBe(false);
  await ler("cancelados");
  expect(urls.at(-1)?.searchParams.get("status")).toBe("in.(baixado,cancelado)");
  cache.clear();
});

test("detalhes só dos IDs da página, com reaproveitamento e invalidação financeira", async () => {
  const urls: URL[] = [];
  const client = createClient("https://teste.invalid", "anon", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input) => {
        const url = new URL(String(input));
        urls.push(url);
        const ids = url.searchParams.get("id")!.slice(4, -1).split(",");
        return Response.json(ids.map((id) => ({ id })));
      },
    },
  });
  const cache = new QueryClient();
  const ler = (status: string, ids: string[]) =>
    cache.fetchQuery(consultaBoletos(client, "u", "loja", "todos", "2026-12-18", status, ids));
  const primeira = Array.from({ length: 40 }, (_, i) => String(i));
  expect(await ler("liquidado", primeira)).toHaveLength(40);
  await ler("cancelados", ["70"]);
  await ler("liquidado", ["40", "41"]);
  await ler("liquidado", primeira);
  expect(urls).toHaveLength(3);
  expect(urls[0]!.searchParams.get("id")).toBe("in.(" + primeira.join(",") + ")");
  expect(urls[1]!.searchParams.get("status")).toBe("in.(baixado,cancelado)");
  await cache.invalidateQueries({ queryKey: ["boletos"] });
  await ler("liquidado", primeira);
  expect(urls).toHaveLength(4);
  cache.clear();
});
