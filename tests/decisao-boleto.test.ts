import { expect, test } from "bun:test";
import { avisoCobranca, montarDecisoes } from "../src/lib/decisao-boleto";
const b = {
  id: "1",
  banco: "sicredi",
  conta_receber_id: "titulo",
  ambiente: "producao",
  canal: "api",
  valor: 99,
  nosso_numero: "100",
  pendente: false,
  decisao: null,
};
test("manter não remove alerta, pendência não reenvia", () => {
  expect(avisoCobranca(b)).toContain("baixar boleto");
  expect(avisoCobranca({ ...b, decisao: "manter" })).toContain("mantido ativo");
  expect(avisoCobranca({ ...b, pendente: true })).toContain("aguardando banco");
  expect(
    montarDecisoes([{ ...b, pendente: true }], {
      "1": { decisao: "cancelar", justificativa: "" },
    })[0]?.decisao,
  ).toBe("pendente");
});
test("escolhas independentes para vários boletos do mesmo título", () => {
  const d = montarDecisoes([b, { ...b, id: "2", banco: "sicoob" }], {
    "1": { decisao: "manter", justificativa: " conferência " },
  });
  expect(d[0]?.justificativa).toBe("conferência");
  expect(d[1]?.decisao).toBe("");
  expect(montarDecisoes([], {})).toEqual([]);
});
