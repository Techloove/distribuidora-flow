// Executa o diagnóstico somente leitura em PGlite descartável.
const criar = require("./fixtures/regras-configuraveis-386.cjs");
const fs = require("node:fs");
const assert = require("node:assert/strict");
(async () => {
  const { db } = await criar();
  try {
    await db.exec("create table loja_parametros(centro_id uuid,chave text,valor text)");
    const script = fs.readFileSync("scripts/sql/diagnostico-configuracoes-apos-390.sql", "utf8");
    assert.equal(
      fs.readFileSync("scripts/sql/corrigir-e-conferir-configuracoes.sql", "utf8"),
      fs.readFileSync("db/fase390_conferencia_alcance_relatorios.sql", "utf8") + "\n" + script,
      "Pacote entregue deve corresponder à migração e ao diagnóstico",
    );
    const antes = (await db.query("select count(*)::int n from permissoes")).rows[0].n;
    await db.exec("begin read only");
    const resultado = (await db.query(script)).rows[0].diagnostico;
    await db.exec("commit");
    assert.equal(resultado.resumo.permissoes, antes);
    assert.equal(resultado.referencias_invalidas.excecoes, 0);
    assert.equal(resultado.referencias_invalidas.permissoes_de_papel, 0);
    assert(resultado.codigos_da_tela_ausentes_no_banco.includes("financeiro_ver"));
    assert(resultado.parametros_exibidos_na_tela.includes("alerta_estoque_minimo"));
    console.log(
      "OK: diagnóstico em transação somente leitura identifica catálogo incompleto e vínculos sem alterar configurações.",
    );
  } finally {
    await db.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
