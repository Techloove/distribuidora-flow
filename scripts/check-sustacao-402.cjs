const { PGlite } = require("@electric-sql/pglite");
const assert = require("node:assert/strict");
const fs = require("node:fs");
async function testar() {
  const db = new PGlite();
  await db.exec(`
 create role anon; create role authenticated; create role service_role;
 create schema auth;
 create function auth.role() returns text language sql as $$select 'service_role'::text$$;
 create function has_role(uuid,text) returns boolean language sql as $$select true$$;
 create function ator_financeiro_pode_acessar_centro(uuid,uuid) returns boolean language sql as $$select true$$;
 create function validar_sicoob_316(uuid,uuid,boolean) returns void language sql as $$select null::void$$;
 create table profiles(id uuid,ativo boolean);
 insert into profiles values(gen_random_uuid(),true);
 create table boletos(id uuid default gen_random_uuid(),centro_id uuid default gen_random_uuid(), banco text, canal text default 'api',ambiente text default 'producao',status text default 'registrado',nosso_numero text default '3890',data_liquidacao date,valor_liquidado numeric,sicoob_pendente_316 uuid,vencimento_solicitacao_id uuid,condicoes_pendente_292 uuid,retorno jsonb);
 insert into boletos(banco) values('sicoob');
 create table auditoria(tabela text,registro_id uuid,acao text,user_id uuid,detalhe jsonb);
 create table boleto_ocorrencias_cartorio_398(boleto_id uuid,centro_id uuid,banco text,tipo text,data_referencia date);
 create table boleto_acompanhamento_399(boleto_id uuid,chave text,evento text,http smallint,primary key(boleto_id,chave));`);
  const sql = fs.readFileSync("db/fase402_sustacao_protesto.sql", "utf8");
  await db.exec(sql);
  await db.exec(sql);
  const patch = fs.readFileSync("db/fase403_primeiras_custas_cartorio.sql", "utf8");
  await db.exec(patch);
  await db.exec(patch);
  const reservar = async () =>
    (
      await db.query(
        "select reservar_sustacao_402(p.id,b.id,b.banco,b.nosso_numero,'Acordo comercial') op from profiles p,boletos b",
      )
    ).rows[0].op;
  const concluir = (op, http) =>
    db.query("select resultado_sustacao_402(p.id,b.id,$1,$2) from profiles p,boletos b", [
      op,
      http,
    ]);
  await assert.rejects(reservar, /apontamento/);
  await db.exec(
    "insert into boleto_ocorrencias_cartorio_398 select id,centro_id,banco,'cartorio',current_date from boletos",
  );
  await db.exec(
    "insert into boleto_ocorrencias_cartorio_398 select id,centro_id,banco,'sustacao',current_date+1 from boletos union all select id,centro_id,banco,'cartorio',current_date+7 from boletos",
  );
  await assert.rejects(reservar, /sustação no banco/);
  await db.exec("delete from boleto_ocorrencias_cartorio_398 where data_referencia>current_date");
  const primeira = await reservar();
  await assert.rejects(reservar, /Já existe/);
  await concluir(primeira, 400);
  const nova = await reservar();
  await assert.rejects(() => concluir(primeira, 204), /já registrada/);
  await concluir(nova, 204);
  await assert.rejects(reservar, /Já existe/);
  assert.deepEqual(
    (await db.query("select evento from boleto_acompanhamento_399 order by http")).rows.map(
      (r) => r.evento,
    ),
    ["Sustação solicitada", "Sustação recusada"],
  );
  assert.equal((await db.query("select status from boletos")).rows[0].status, "registrado");
  await db.close();
  console.log("Fase 402 OK");
}
testar().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
