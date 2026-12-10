const { PGlite } = require("@electric-sql/pglite");
const fs = require("node:fs"),
  assert = require("node:assert/strict");
const id = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
(async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;
 create function auth.uid() returns uuid language sql as $$select '${id(1)}'::uuid$$;
 create function usuario_ativo() returns bool language sql as $$select true$$;
 create function can_finance(uuid) returns bool language sql as $$select coalesce(current_setting('test.finance',true),'true')='true'$$;
 create function usuario_pode_acessar_centro(uuid) returns bool language sql as $$select $1='${id(10)}'::uuid$$;
 create table centros(id uuid primary key);insert into centros values('${id(10)}'),('${id(11)}');
 create table contas_receber(id uuid primary key,centro_id uuid,status text);insert into contas_receber values('${id(20)}','${id(10)}','aberto'),('${id(21)}','${id(11)}','pago');
 grant select on contas_receber to authenticated;
 create table boletos(id uuid primary key,conta_receber_id uuid,centro_id uuid,banco text,data_emissao date,status text);
 insert into boletos values('${id(30)}','${id(20)}','${id(10)}','sicredi','2026-11-17','registrado'),('${id(31)}','${id(21)}','${id(11)}','sicoob','2026-11-17','liquidado');
 create table sicredi_tarifas_api_280(boleto_id uuid,centro_id uuid,data_lancamento date,debitos jsonb);
 create table sicoob_tarifas_financeiro_355(boleto_id uuid,centro_id uuid,data_lancamento date,descricao_bancaria_396 text,valor numeric,estado text);
 create table movimentos_financeiros(valor numeric);
 insert into sicredi_tarifas_api_280 values('${id(30)}','${id(10)}','2026-12-07','[{"descricao":"CUSTAS","valor":9.19},{"descricao":"TARIFA DE PROTESTO","valor":8.17}]'),('${id(30)}','${id(10)}','2026-12-08','[{"descricao":"TARIFA DE SUSTACAO","valor":8.17}]');
 insert into sicoob_tarifas_financeiro_355 values('${id(31)}','${id(11)}','2026-12-07','CUSTAS DE CARTÓRIO',9.19,'lancado');`);
    const sql = fs.readFileSync("db/fase398_historico_cartorio_sustacao.sql", "utf8");
    await db.exec(sql);
    await db.exec(sql);
    const count = async () =>
      Number((await db.query("select count(*) n from boleto_ocorrencias_cartorio_398")).rows[0].n);
    assert.equal(await count(), 3);
    await db.exec(
      `update sicredi_tarifas_api_280 set debitos=debitos;insert into sicoob_tarifas_financeiro_355 values('${id(31)}','${id(11)}','2026-12-08','TARIFA SUSTAÇÃO DE PROTESTO',8.17,'lancado');`,
    );
    assert.equal(await count(), 4);
    // Descrições de estorno, valores zero, data anterior à emissão e loja divergente não registram evento.
    await db.exec(
      `insert into sicredi_tarifas_api_280 values('${id(30)}','${id(10)}','2026-12-09','[{"descricao":"ESTORNO TARIFA SUSTACAO","valor":8.17},{"descricao":"TARIFA SUSTACAO","valor":0},{"descricao":"TARIFA DE PROTESTO","valor":8.17}]'),('${id(30)}','${id(11)}','2026-12-09','[{"descricao":"TARIFA SUSTACAO","valor":8.17}]'),('${id(30)}','${id(10)}','2026-11-16','[{"descricao":"TARIFA SUSTACAO","valor":8.17}]');`,
    );
    assert.equal(await count(), 4);
    await db.exec(
      `delete from sicredi_tarifas_api_280;delete from sicoob_tarifas_financeiro_355;update contas_receber set status='pago';update boletos set status='liquidado';`,
    );
    assert.equal(await count(), 4);
    assert.equal(
      Number((await db.query("select count(*) n from movimentos_financeiros")).rows[0].n),
      0,
    );
    await db.exec("set role authenticated");
    assert.equal(await count(), 2);
    await assert.rejects(
      () => db.exec("delete from boleto_ocorrencias_cartorio_398"),
      /permission denied/,
    );
    assert.equal(
      (
        await db.query(
          "select has_function_privilege('authenticated','registrar_cartorio_tarifas_398(text,uuid,uuid,date,jsonb)','execute') ok",
        )
      ).rows[0].ok,
      false,
    );
    await db.exec("select set_config('test.finance','false',false)");
    assert.equal(await count(), 0);
    await db.exec("reset role;set role anon");
    await assert.rejects(() => count(), /permission denied/);
    await db.exec("reset role");
    const refs = (
      await db.query(
        "select tipo,data_referencia::text from boleto_ocorrencias_cartorio_398 where titulo_id=$1 order by data_referencia",
        [id(20)],
      )
    ).rows;
    assert.deepEqual(refs, [
      { tipo: "cartorio", data_referencia: "2026-12-07" },
      { tipo: "sustacao", data_referencia: "2026-12-08" },
    ]);
    console.log(
      "OK398: backfill e gatilhos dos dois bancos, idempotência, histórico preservado após baixa/limpeza da fonte, isolamento por loja, sem recebimentos ou escrita pública.",
    );
  } finally {
    await db.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
