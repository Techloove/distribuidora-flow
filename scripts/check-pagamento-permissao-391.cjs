// PGlite isolado: valida precedência real com motores de pagamento, sem integração bancária.
const criar = require("./fixtures/banco-pagamentos-391.cjs"),
  fs = require("node:fs"),
  assert = require("node:assert/strict");
(async () => {
  const { db, id, login, sudo, scalar, definicoes } = await criar();
  try {
    const pagar = (c = 90) =>
      scalar("select pagar_comissoes($1,$2,current_date)", [id(c === 90 ? 12 : 14), [id(c)]]);
    await login(6);
    await assert.rejects(pagar(), /min\(uuid\)/, "Reproduz agregado UUID inválido do motor legado");
    await sudo();
    const sql = fs.readFileSync("db/fase391_permissao_pagamento_comissoes.sql", "utf8");
    await db.exec(sql);
    await db.exec(sql);
    await login(6);
    assert.equal(await scalar("select pode_rotina('comissoes_pagar')"), true);
    await assert.rejects(pagar(91), /sem acesso ao centro/);
    const lote = await pagar();
    assert.equal(await scalar("select status from comissoes where id=$1", [id(90)]), "paga");
    assert.equal(Number(await scalar("select sum(valor) from contas_pagar")), 5);
    await db.exec("reset role");
    await db.query(
      "update contas_pagar set valor_pago=1 where id=(select conta_pagar_id from comissao_pagamentos where id=$1)",
      [lote],
    );
    await login(6);
    await assert.rejects(
      db.query("select cancelar_pagamento_comissao($1,$2)", [lote, "teste"]),
      /possui baixa/,
      "Baixa financeira continua exigindo estorno próprio",
    );
    await db.exec("reset role");
    await db.query(
      "update contas_pagar set valor_pago=0 where id=(select conta_pagar_id from comissao_pagamentos where id=$1)",
      [lote],
    );
    await login(1);
    await db.query("select admin_salvar_permissoes_usuario_386($1,$2,$3)", [
      id(6),
      '{"comissoes_pagar":false}',
      "{}",
    ]);
    await login(6);
    await assert.rejects(
      db.query("update comissoes set status='liberada' where id=$1", [id(90)]),
      /não liberados/,
      "Status direto não contorna permissão",
    );
    await assert.rejects(
      db.query(
        "update contas_pagar set valor_pago=1 where id=(select conta_pagar_id from comissao_pagamentos where id=$1)",
        [lote],
      ),
      /não liberados/,
      "Baixa direta do título vinculado também exige permissão",
    );
    await assert.rejects(
      db.query("delete from comissao_pagamentos where id=$1", [lote]),
      /não liberados/,
    );
    await assert.rejects(
      db.query("select cancelar_pagamento_comissao($1,$2)", [lote, "teste"]),
      /não liberados/,
    );
    await assert.rejects(
      db.query("select agendar_comissao_217($1,1,current_date,$2)", [id(90), id(95)]),
      /não liberados/,
    );
    await assert.rejects(
      db.query("select estornar_comissao_217($1,$2)", [id(95), "teste"]),
      /não liberados/,
    );
    await login(1);
    await db.query("select admin_salvar_permissoes_usuario_386($1,$2,$3)", [
      id(6),
      "{}",
      '{"comissoes_pagar":false}',
    ]);
    await login(6);
    await db.query("select cancelar_pagamento_comissao($1,$2)", [lote, "teste"]);
    assert.equal(await scalar("select status from comissoes where id=$1", [id(90)]), "liberada");
    await sudo();
    await db.exec(
      `insert into comissao_pagamentos(id,centro_id) values('${id(97)}','${id(11)}');delete from role_permissoes where role='financeiro' and permissao='comissoes_pagar'`,
    );
    // Simula reinstalação posterior do motor legado, sem marcador de código.
    await db.exec(definicoes.find((s) => s.includes("FUNCTION public.pagar_comissoes(")));
    await db.exec(sql); // O registro privado evita restaurar a concessão removida.
    await login(6);
    assert.equal(await scalar("select pode_rotina('comissoes_pagar')"), false);
    await login(1);
    await db.query("select admin_salvar_permissoes_usuario_386($1,$2,$3)", [
      id(6),
      '{"comissoes_pagar":true}',
      "{}",
    ]);
    await login(6);
    await assert.rejects(
      db.query("select cancelar_pagamento_comissao($1,$2)", [id(97), "teste"]),
      /loja sem acesso/,
    );
    await sudo();
    await db.exec(
      `insert into contas_pagar(id,centro_id,status,valor) values('${id(99)}','${id(11)}','aberto',1);insert into comissao_pagamentos(id,centro_id,conta_pagar_id) values('${id(96)}','${id(10)}','${id(99)}');`,
    );
    await login(6);
    await assert.rejects(
      db.query("select cancelar_pagamento_comissao($1,$2)", [id(96), "teste"]),
      /Conta vinculada de loja incompatível/,
    );
    const p = await scalar("select agendar_comissao_217($1,1,current_date,$2)", [id(90), id(98)]);
    await db.query("select estornar_comissao_217($1,$2)", [p, "teste"]);
    await login(1);
    await db.query("select admin_salvar_permissoes_usuario_386($1,$2,$3)", [
      id(2),
      '{"comissoes_pagar":true}',
      "{}",
    ]);
    await sudo();
    await db.exec(`insert into role_menus values('representante','/comissoes')`);
    await login(2);
    await assert.rejects(pagar(), /não liberados/, "Permissão não substitui papel financeiro");
    await sudo();
    await db.exec("set role anon");
    await assert.rejects(pagar(), /permission denied/);
    console.log(
      "OK391: agregado UUID corrigido, pagamento/estorno reais, proporcional protegido, financeiro preservado, grupo/usuário, revogação persistente, loja e papel obrigatórios; anon negado.",
    );
  } finally {
    await db.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
