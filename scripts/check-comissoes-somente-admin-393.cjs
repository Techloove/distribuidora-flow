// PGlite: exclusividade administrativa com motores reais, sem pagamentos externos.
const criar = require("./fixtures/banco-pagamentos-391.cjs"),
  fs = require("node:fs"),
  assert = require("node:assert/strict");
(async () => {
  const { db, id, login, sudo, scalar } = await criar();
  try {
    await db.exec(
      `insert into profiles values('${id(7)}','Gestor',true);insert into user_roles values('${id(7)}','gestor')`,
    );
    await db.exec(fs.readFileSync("db/fase391_permissao_pagamento_comissoes.sql", "utf8"));
    const sql = fs.readFileSync("db/fase393_comissoes_somente_admin.sql", "utf8");
    const pacote = fs.readFileSync("scripts/sql/comissoes-somente-administradores.sql", "utf8");
    assert(pacote.startsWith(sql));
    const resultado = await db.exec(pacote);
    const diagnostico = resultado.at(-1).rows[0].diagnostico;
    assert.equal(diagnostico.comissoes_somente_administradores, true);
    assert(diagnostico.restricao_em_pode_rotina && diagnostico.restricao_em_tem_permissao);
    assert.equal(diagnostico.protecoes_ativas, 5);
    await db.exec(sql);
    const pode = () => scalar("select pode_rotina('comissoes_pagar')");
    const pagar = () => scalar("select pagar_comissoes($1,$2,current_date)", [id(12), [id(90)]]);
    await login(1);
    assert.equal(await scalar("select admin_regra_comissoes_393()"), true);
    assert.equal(await pode(), true);
    await db.query("select admin_salvar_permissoes_usuario_386($1,$2,$3)", [
      id(6),
      '{"comissoes_pagar":true}',
      "{}",
    ]);
    const cfg = await scalar("select admin_permissoes_usuario_386($1)", [id(6)]);
    assert(cfg.restricoes_globais.includes("comissoes_pagar"));
    for (const n of [6, 7]) {
      await login(n);
      assert.equal(await pode(), false, "Gestor e financeiro não ultrapassam restrição global");
      assert.equal(await scalar("select tem_permissao('comissoes_pagar')"), false);
      assert(
        !(await db.query("select * from minhas_permissoes() as t(codigo)")).rows.some(
          (r) => r.codigo === "comissoes_pagar",
        ),
      );
      await assert.rejects(pagar(), /não liberados/);
      await assert.rejects(
        db.query("select admin_salvar_regra_comissoes_393(false,true)"),
        /Somente administrador/,
      );
      await assert.rejects(db.query("select admin_regra_comissoes_393()"), /Somente administrador/);
      await assert.rejects(
        db.query("update regras_administrativas_393 set comissoes_somente_admin=false"),
        /permission denied/,
      );
      await assert.rejects(
        db.query("select pode_rotina_base_393('comissoes_pagar')"),
        /permission denied/,
      );
    }
    await login(1);
    const lote = await pagar();
    await login(7);
    await assert.rejects(
      db.query("select cancelar_pagamento_comissao($1,$2)", [lote, "teste"]),
      /não liberados/,
    );
    await assert.rejects(
      db.query(
        "update contas_pagar set valor_pago=1 where id=(select conta_pagar_id from comissao_pagamentos where id=$1)",
        [lote],
      ),
      /não liberados/,
    );
    await assert.rejects(
      db.query("update comissoes set status='liberada' where id=$1", [id(90)]),
      /não liberados/,
    );
    await assert.rejects(
      db.query("select agendar_comissao_217($1,1,current_date,$2)", [id(90), id(99)]),
      /não liberados/,
    );
    await login(1);
    await db.query("select admin_salvar_regra_comissoes_393(false,true)");
    await assert.rejects(
      db.query("select admin_salvar_regra_comissoes_393(true,true)"),
      /alterada por outra/,
    );
    await assert.rejects(
      db.query("select admin_salvar_regra_comissoes_393(null,false)"),
      /inválida/,
    );
    assert.equal(await scalar("select admin_regra_comissoes_393()"), false);
    await db.exec("reset role"); // O contrato mínimo de auditoria tem apenas a política restritiva.
    assert.equal(
      await scalar("select count(*)::int from auditoria where acao='alterar_restricao_comissoes'"),
      1,
    );
    await login(7);
    assert.equal(await pode(), true);
    assert(
      (await db.query("select * from minhas_permissoes() as t(codigo)")).rows.some(
        (r) => r.codigo === "comissoes_pagar",
      ),
    );
    await db.query("select cancelar_pagamento_comissao($1,$2)", [lote, "teste"]);
    await login(6);
    assert.equal(await pode(), true);
    const lote2 = await pagar();
    await login(1);
    await db.query("select admin_salvar_permissoes_usuario_386($1,$2,$3)", [
      id(6),
      '{"comissoes_pagar":false}',
      '{"comissoes_pagar":true}',
    ]);
    await login(6);
    assert.equal(await pode(), false);
    await assert.rejects(
      db.query("select cancelar_pagamento_comissao($1,$2)", [lote2, "teste"]),
      /não liberados/,
      "Desativar exclusividade não elimina negação individual",
    );
    await login(1);
    await db.query("select cancelar_pagamento_comissao($1,$2)", [lote2, "teste"]);
    await db.query("select admin_salvar_regra_comissoes_393(true,false)");
    await login(7);
    assert.equal(await pode(), false);
    await login(1);
    await db.query("select admin_salvar_regra_comissoes_393(false,true)");
    await sudo();
    await db.exec(sql);
    await login(1);
    assert.equal(
      await scalar("select admin_regra_comissoes_393()"),
      false,
      "Reaplicar conserva configuração escolhida",
    );
    await db.query("select admin_salvar_regra_comissoes_393(true,false)");
    await sudo();
    await db.exec(`update profiles set ativo=false where id='${id(7)}'`);
    await login(7);
    assert.equal(await pode(), false);
    await sudo();
    await db.exec("set role anon");
    await assert.rejects(db.query("select admin_regra_comissoes_393()"), /permission denied/);
    console.log(
      "OK393: somente admin por padrão, gestor/financeiro bloqueados inclusive com exceção e escrita direta; opção reversível só pelo admin, concorrência, auditoria, negação individual e reaplicação preservadas.",
    );
  } finally {
    await db.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
