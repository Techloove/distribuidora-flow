import { expect, test } from "bun:test";
import { validarSustacao, solicitarSustacao } from "../src/lib/server-sustacao";
import { apresentacaoBoleto } from "../src/lib/boleto-apresentacao";
const d = { boletoId: "b", accessToken: "token", motivo: "Acordo comercial", confirmado: true };
const b = {
  banco: "sicredi",
  canal: "api",
  ambiente: "producao",
  status: "registrado",
  nosso_numero: "600001111",
  retorno: { situacao: "EM_CARTORIO" },
};
test("controle de sustação respeita situação, confirmação e tarifas", () => {
  expect(apresentacaoBoleto(b).podeSustar).toBe(true);
  for (const patch of [
    { status: "baixado" },
    { ambiente: "homologacao" },
    { retorno: { situacao: "PROTESTADO" } },
    { canal: "cnab240" },
    { sicoob_pendente_316: "id" },
  ])
    expect(apresentacaoBoleto({ ...b, ...patch }).podeSustar).toBe(false);
  expect(() => validarSustacao({ ...d, confirmado: false }, b, "sicredi")).toThrow();
  expect(() => validarSustacao(d, b, "sicoob")).toThrow();
  const s = { ...b, banco: "sicoob", retorno: { situacaoBoleto: "EM ABERTO" } };
  const taxa = {
    descricao_bancaria_396: "CUSTAS",
    valor: 9,
    data_lancamento: "2026-12-01",
    estado: "lancado",
  };
  expect(apresentacaoBoleto(s).podeSustar).toBe(false);
  expect(apresentacaoBoleto(s, { sicoob: [taxa] }).podeSustar).toBe(true);
  expect(
    apresentacaoBoleto(s, {
      sicoob: [taxa, { ...taxa, descricao_bancaria_396: "TARIFA DE SUSTACAO" }],
    }).podeSustar,
  ).toBe(false);
});
test("reserva obrigatória antes do envio, sem repetição em timeout", async () => {
  let envios = 0;
  const enviar = async () => {
    envios++;
    throw Error("timeout");
  };
  await expect(
    solicitarSustacao(
      async () => {
        throw Error();
      },
      "u",
      d,
      "sicredi",
      "1",
      enviar,
    ),
  ).rejects.toThrow("bloqueado");
  expect(envios).toBe(0);
  const log: unknown[] = [];
  const rpc = async <T>(fn: string, args: Record<string, unknown>) => {
    log.push([fn, args["_http"]]);
    return "op" as T;
  };
  await expect(solicitarSustacao(rpc, "u", d, "sicredi", "1", enviar)).rejects.toThrow(
    "sem confirmação",
  );
  expect(envios).toBe(1);
  expect(log[1]).toEqual(["resultado_sustacao_402", null]);
  for (const banco of ["sicredi", "sicoob"] as const) {
    expect(
      await solicitarSustacao(rpc, "u", d, banco, "1", async () =>
        banco === "sicredi" ? 202 : 204,
      ),
    ).toContain("solicitada");
    await expect(solicitarSustacao(rpc, "u", d, banco, "1", async () => 400)).rejects.toThrow(
      "recusou",
    );
  }
});
