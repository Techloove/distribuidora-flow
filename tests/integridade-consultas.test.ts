import { expect, test } from "bun:test";
import {
  deslocarDataISO,
  saldosPorProduto,
  saldoTitulo,
  selecaoVisivel,
  tituloNoStatus,
  totaisTitulos,
} from "../src/lib/integridade-consultas";
import { hojeSaoPaulo } from "../src/lib/painel-trabalho";

test("estoque sem saldo no centro não herda saldo de outra unidade", () => {
  const rows = [
    { produto_id: "p", centro_id: "A", quantidade: 8 },
    { produto_id: "p", centro_id: "B", quantidade: 12 },
  ];
  expect(saldosPorProduto(rows, "A").get("p")).toBe(8);
  expect(saldosPorProduto(rows, "C").get("p") ?? 0).toBe(0);
  expect(saldosPorProduto(rows, "").get("p")).toBe(20);
});

test("indicadores financeiros isolam centros e distinguem parcial, pago e cancelado", () => {
  const rows = [
    {
      id: "1",
      centro_id: "A",
      status: "parcial",
      vencimento: "2026-10-07",
      valor: 100,
      valor_pago: 40,
      saldo: 60,
    },
    {
      id: "2",
      centro_id: "B",
      status: "aberto",
      vencimento: "2026-10-08",
      valor: 300,
      valor_pago: 0,
      saldo: 300,
    },
    {
      id: "3",
      centro_id: "A",
      status: "pago",
      vencimento: "2026-10-07",
      valor: 50,
      valor_pago: 50,
    },
    {
      id: "4",
      centro_id: "A",
      status: "cancelado",
      vencimento: "2026-10-06",
      valor: 500,
      valor_pago: 0,
    },
  ];
  expect(totaisTitulos(rows, "A", "2026-10-08")).toEqual({
    aberto: 60,
    vencido: 60,
    pago: 90,
    hoje: 0,
    futuros: 0,
  });
  expect(totaisTitulos(rows, "", "2026-10-08").aberto).toBe(360);
  expect(
    selecaoVisivel(
      ["1", "2", "3", "4"],
      rows.filter((r) => r.centro_id === "A"),
    ),
  ).toEqual(["1"]);
});

test("calendário financeiro conserva São Paulo e cruza meses/anos sem deslocar vencimento", () => {
  expect(hojeSaoPaulo(new Date("2026-10-09T01:30:00Z"))).toBe("2026-10-08");
  expect(deslocarDataISO("2026-12-31", 1)).toBe("2027-01-01");
  expect(deslocarDataISO("2028-02-28", 1)).toBe("2028-02-29");
  expect(deslocarDataISO("2026-10-08", -7)).toBe("2026-10-01");
});

test("parcela vencida parcialmente recebida aparece nos filtros e saldo inclui encargos", () => {
  const row = {
    status: "parcial",
    status_efetivo: "vencido_parcial",
    valor: 100,
    valor_pago: 40,
    juros: 10,
    multa: 2,
    desconto: 5,
  };
  expect(tituloNoStatus(row, "vencido")).toBe(true);
  expect(tituloNoStatus(row, "parcial")).toBe(true);
  expect(tituloNoStatus(row, "pago")).toBe(false);
  expect(saldoTitulo(row)).toBe(67);
  expect(saldoTitulo({ ...row, saldo: 65 })).toBe(65);
});

test("venda não aprovada não aumenta atraso nem saldo aberto; recebimentos reais permanecem no histórico", () => {
  const rows = [
    {
      status: "parcial",
      valor: 900,
      valor_pago: 20,
      vencimento: "2026-01-01",
      venda_aprovada: false,
      status_efetivo: "venda_nao_aprovada",
    },
    { status: "aberto", valor: 100, valor_pago: 0, vencimento: "2026-01-01", venda_aprovada: true },
  ];
  expect(totaisTitulos(rows, "", "2026-10-30")).toMatchObject({
    aberto: 100,
    vencido: 100,
    pago: 20,
  });
  expect(tituloNoStatus(rows[0]!, "vencido")).toBe(false);
  expect(tituloNoStatus(rows[0]!, "todos")).toBe(true);
});

test("Em aberto reúne vencidos e parciais sem ocultar dívidas; Todos preserva histórico", () => {
  for (const status_efetivo of ["aberto", "vencido", "parcial", "vencido_parcial"])
    expect(tituloNoStatus({ status_efetivo }, "aberto")).toBe(true);
  for (const status_efetivo of ["pago", "cancelado", "venda_nao_aprovada"])
    expect(tituloNoStatus({ status_efetivo }, "aberto")).toBe(false);
  expect(tituloNoStatus({ status_efetivo: "vencido", venda_aprovada: false }, "aberto")).toBe(
    false,
  );
  expect(tituloNoStatus({ status_efetivo: "cancelado" }, "todos")).toBe(true);
});

test("cartões da lista filtrada por cliente e situação incluem recebimentos parciais", () => {
  const hoje = "2026-12-17";
  const titulos = [
    { cliente_id: "JM", status: "parcial", valor: 100, valor_pago: 30, vencimento: "2026-12-16" },
    { cliente_id: "JM", status: "aberto", valor: 20, vencimento: hoje },
    { cliente_id: "JM", status: "aberto", valor: 10, vencimento: "2026-12-18" },
    { cliente_id: "JM", status: "pago", valor: 50, valor_pago: 50, vencimento: hoje },
    { cliente_id: "outro", status: "parcial", valor: 900, valor_pago: 200, vencimento: hoje },
  ];
  const cliente = titulos.filter((r) => r.cliente_id === "JM");
  expect(totaisTitulos(cliente, "", hoje)).toEqual({
    aberto: 100,
    vencido: 70,
    pago: 80,
    hoje: 20,
    futuros: 10,
  });
  expect(
    totaisTitulos(
      cliente.filter((r) => r.status !== "pago"),
      "",
      hoje,
    ).pago,
  ).toBe(30);
  expect(totaisTitulos([], "", hoje)).toEqual({
    aberto: 0,
    vencido: 0,
    pago: 0,
    hoje: 0,
    futuros: 0,
  });
});
