import { test, expect } from "bun:test";
import { representantePadraoDocumento } from "../src/lib/representante-documento";
test("administrador com cadastro de representante prioriza o vendedor do cliente", () => {
  expect(representantePadraoDocumento(["admin", "representante"], "gustavo", "kenede")).toBe(
    "gustavo",
  );
  expect(representantePadraoDocumento(["admin"], "gustavo", "")).toBe("gustavo");
  expect(representantePadraoDocumento(["admin", "representante"], null, "kenede")).toBe("kenede");
});
test("representante mantém a própria carteira e a troca de cliente não carrega vendedor anterior", () => {
  expect(representantePadraoDocumento(["representante"], "outro", "proprio")).toBe("proprio");
  expect(representantePadraoDocumento(["gestor", "representante"], "outro", "proprio")).toBe(
    "proprio",
  );
  expect(representantePadraoDocumento(["representante"], "outro", "")).toBe("");
  expect(representantePadraoDocumento(["admin"], null, "")).toBe("");
});
