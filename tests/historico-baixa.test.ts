import { expect, test } from "bun:test";
import { eventoFinanceiro, cobrancasParaConferir } from "../src/lib/historico-baixa";
import { dataHoraBr } from "../src/lib/formatacao";
const m = {
  id: "m",
  created_by: "a",
  created_at: "2026-12-18T01:23:45+00:00",
  data: "2026-12-16",
  tipo: "entrada",
  origem: "recebimento",
  valor: 4163.2,
};
test("baixa exibe o perfil gravado e separa o registro da data financeira", () => {
  const e = eventoFinanceiro(m, new Map([["a", "Ana"]]));
  expect(e.usuario).toBe("Ana");
  expect(dataHoraBr(e.data)).toContain("17/12/2026");
  expect(dataHoraBr(e.data)).toContain("22:23:45");
  expect(e.detalhe).toContain("16/12/2026");
  expect(e.titulo).toBe("Baixa financeira");
});
test("não cria autor ou horário e distingue estornos", () => {
  expect(eventoFinanceiro({ ...m, created_by: null }, new Map()).usuario).toBe(
    "Sem usuário registrado",
  );
  expect(eventoFinanceiro({ ...m, created_at: null }, new Map()).data).toBe("");
  expect(eventoFinanceiro({ ...m, status: "estornado" }, new Map()).titulo).toContain("Estornado");
  expect(eventoFinanceiro({ ...m, origem: "estorno" }, new Map()).titulo).toBe(
    "Estorno financeiro",
  );
});
test("aviso somente para a parcela paga e a cobrança vinculada registrada", () => {
  const b = { nosso_numero: "600002360", conta_receber_id: "parcela1", status: "registrado" };
  const t = { id: "parcela1", status: "pago" };
  expect(
    cobrancasParaConferir(t, [
      b,
      { ...b, conta_receber_id: "parcela2" },
      { ...b, status: "liquidado" },
      { ...b, status: "baixado" },
    ]),
  ).toEqual(["600002360"]);
  expect(cobrancasParaConferir({ ...t, status: "parcial" }, [b])).toEqual([]);
});
