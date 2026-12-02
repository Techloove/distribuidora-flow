// Regressão em PGlite isolado, sem conexão com produção.
const criar = require("./fixtures/regras-configuraveis-386.cjs");
const fs = require("node:fs");
const assert = require("node:assert/strict");
(async () => {
  const { db, id, login, sudo } = await criar();
  try {
    await db.exec(fs.readFileSync("db/fase386_permissoes_por_usuario.sql", "utf8"));
    const pode = async (c) => (await db.query("select pode_rotina($1) p", [c])).rows[0].p;
    const configurar = async (excecoes, anterior = {}, usuario = 2) => {
      await login(1);
      await db.query("select admin_salvar_permissoes_usuario_386($1,$2,$3)", [
        id(usuario),
        JSON.stringify(excecoes),
        JSON.stringify(anterior),
      ]);
    };
    await login(2);
    assert.equal(await pode("pedidos_dispensar_limite"), false);
    assert.equal(await pode("pedidos_criar"), true);
    await configurar({ pedidos_dispensar_limite: true });
    await login(2);
    assert.equal(await pode("pedidos_dispensar_limite"), true, "Usuário supera bloqueio do grupo");
    await login(3);
    assert.equal(await pode("pedidos_dispensar_limite"), false, "Não altera colegas do grupo");
    await sudo();
    await db.exec(
      "insert into role_permissoes values('representante','pedidos_dispensar_vencidos')",
    );
    await configurar({ pedidos_dispensar_vencidos: false }, { pedidos_dispensar_limite: true });
    await login(2);
    assert.equal(
      await pode("pedidos_dispensar_vencidos"),
      false,
      "Negação individual supera grupo permitido",
    );
    await login(3);
    assert.equal(await pode("pedidos_dispensar_vencidos"), true);
    await configurar({}, { pedidos_dispensar_vencidos: false });
    await login(2);
    assert.equal(await pode("pedidos_dispensar_vencidos"), true, "Volta a herdar");
    await assert.rejects(
      db.query("select admin_salvar_permissoes_usuario_386($1,$2,$3)", [id(2), "{}", "{}"]),
      /administrador/,
    );
    await login(1);
    await assert.rejects(
      db.query("select admin_salvar_permissoes_usuario_386($1,$2,$3)", [
        id(2),
        '{"inexistente":true}',
        "{}",
      ]),
      /desconhecida/,
    );
    await assert.rejects(
      db.query("select admin_salvar_permissoes_usuario_386($1,$2,$3)", [
        id(2),
        "{}",
        '{"antigo":true}',
      ]),
      /outra operação/,
    );
    await sudo();
    await db.exec(fs.readFileSync("db/fase387_alcance_carteiras_configuravel.sql", "utf8"));
    await db.exec(fs.readFileSync("db/fase387_alcance_carteiras_configuravel.sql", "utf8"));
    await login(2);
    assert.deepEqual(
      (await db.query("select numero from pedidos order by numero")).rows.map((r) => r.numero),
      [220],
    );
    await configurar({ representantes_vendas_outros_ver: true });
    await login(2);
    assert.deepEqual(
      (await db.query("select numero from pedidos order by numero")).rows.map((r) => r.numero),
      [220, 221],
    );
    assert.equal(
      (await db.query("select count(*)::int n from clientes")).rows[0].n,
      1,
      "Vendas amplas não abrem outros clientes",
    );
    assert.equal(
      (await db.query("select documento_na_minha_carteira('pedidos',$1) p", [id(41)])).rows[0].p,
      false,
      "Leitura não vira operação",
    );
    assert.equal(
      (await db.query("select consultar_pedido_387($1) p", [id(42)])).rows[0].p,
      false,
      "Outra loja permanece bloqueada",
    );
    const dados = (await db.query("select clientes_dos_pedidos_387($1) d", [[id(40), id(41)]]))
      .rows[0].d;
    assert.equal(dados.length, 2);
    assert.equal(dados.find((c) => c.id === id(31)).codigo, "198");
    await assert.rejects(db.query("select clientes_dos_pedidos_387($1)", [[id(42)]]), /sem acesso/);
    await configurar(
      { representantes_clientes_outros_ver: true },
      { representantes_vendas_outros_ver: true },
    );
    await login(2);
    assert.equal((await db.query("select count(*)::int n from clientes")).rows[0].n, 2);
    assert.equal(
      (await db.query("select cliente_na_minha_carteira($1) p", [id(31)])).rows[0].p,
      false,
    );
    await configurar(
      { representantes_clientes_outros_ver: true, representantes_clientes_outros_operar: true },
      { representantes_clientes_outros_ver: true },
    );
    await login(2);
    assert.equal(
      (await db.query("select cliente_na_minha_carteira($1) p", [id(31)])).rows[0].p,
      true,
    );
    await configurar(
      {},
      { representantes_clientes_outros_ver: true, representantes_clientes_outros_operar: true },
    );
    await login(2);
    assert.equal((await db.query("select count(*)::int n from clientes")).rows[0].n, 1);
    await sudo();
    await db.exec(fs.readFileSync("db/fase388_revisao_cadastro_delegada.sql", "utf8"));
    await login(2);
    await assert.rejects(
      db.query("select revisar_cliente_388($1,$2)", [id(20), '{"limite_credito":250}']),
      /não está liberado/,
    );
    await configurar({ clientes_limite_definir: true });
    await login(2);
    await db.query("select revisar_cliente_388($1,$2)", [id(20), '{"limite_credito":250}']);
    assert.equal(
      Number(
        (await db.query("select limite_credito from clientes where id=$1", [id(30)])).rows[0]
          .limite_credito,
      ),
      250,
    );
    await assert.rejects(
      db.query("update pessoas set limite_credito=999 where id=$1", [id(20)]),
      /administrador/,
      "Permissão não abre PATCH direto",
    );
    await assert.rejects(
      db.query("select revisar_cliente_388($1,$2)", [id(21), '{"limite_credito":250}']),
      /fora do alcance/,
    );
    await assert.rejects(
      db.query("select revisar_cliente_388($1,$2)", [id(20), '{"profile_id":"' + id(1) + '"}']),
      /Campo.*inválido/,
    );
    await sudo();
    assert.equal(
      (await db.query("select count(*)::int n from cliente_revisao_contexto_388")).rows[0].n,
      0,
    );
    console.log(
      "OK: precedência individual/grupo, herança, revogação, concorrência, carteiras independentes de vendas, isolamento de lojas, impressão segura, crédito delegado sem PATCH/elevação e contexto vazio.",
    );
  } finally {
    await db.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
