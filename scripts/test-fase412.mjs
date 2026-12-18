import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const db = new PGlite();
const id = "00000000-0000-0000-0000-000000000001",
  other = "00000000-0000-0000-0000-000000000002";
try {
  const setup = readFileSync("scripts/test-fase409.mjs", "utf8")
    .split("await db.exec(`")[1]
    .split("`);")[0]
    .replaceAll("${id}", id)
    .replaceAll("${other}", other);
  await db.exec(setup);
  await db.exec(readFileSync("db/fase409_diagnostico.sql", "utf8"));
  await db.exec(`
alter table boletos add column valor numeric,add column retorno jsonb,add column sicoob_pendente_316 uuid;
alter table sicoob_operacoes_316 add column id uuid,add column tipo text;
create table movimentos_financeiros(conta_receber_id uuid,created_by uuid,created_at timestamptz,origem text,status text);
update boletos set status='registrado',valor=100,centro_id='${id}';
update contas_receber set centro_id='${id}';
update boletos set banco='sicoob' where id='${other}';
create or replace function receber_titulo(uuid,numeric,date,uuid,uuid,numeric,numeric,numeric,text) returns void language sql security definer as $$
update contas_receber set status=case when valor_pago+$2>=valor then 'pago' else 'parcial' end,valor_pago=valor_pago+$2 where id=$1;
insert into movimentos_financeiros values($1,auth.uid(),now(),'recebimento','ativo')$$;
create or replace function baixar_titulos_lote(text,uuid[],date,uuid,uuid) returns integer language plpgsql security definer as $$
declare i uuid;begin foreach i in array $2 loop perform receber_titulo(i,100,null,null,null,0,0,0,null);end loop;return cardinality($2);end$$;
grant usage on schema auth to authenticated;
grant select on all tables in schema public to authenticated;
`);
  const sql = readFileSync("db/fase412_decisao_boleto.sql", "utf8");
  await db.exec(sql);
  await db.exec(sql);
  await db.exec("set role authenticated");
  const baixar = (ids, decisoes, valor = 100) =>
    db.query("select receber_com_decisao_412($1,$2,$3,$4)", [
      JSON.stringify(ids.map((id) => ({ id, saldo: 100, pago: 0 }))),
      JSON.stringify({ _valor: valor }),
      ids.length > 1,
      JSON.stringify(decisoes),
    ]);
  const manter = { id, titulo: id, decisao: "manter", justificativa: " " },
    cancelar = { id: other, titulo: other, decisao: "cancelar" };
  await assert.rejects(baixar([id], []), /cobrança/);
  await assert.rejects(baixar([id], [manter]), /check constraint/);
  await assert.rejects(baixar([id, other], [cancelar]), /cobrança/);
  assert.equal((await db.query("select * from movimentos_financeiros")).rows.length, 0);
  await db.exec("begin");
  await baixar([id], [], 25);
  assert.equal((await db.query("select * from cobrancas_412 where pago")).rows.length, 0);
  await db.exec("rollback");
  await baixar([id, other], [{ ...manter, justificativa: "Conferindo o extrato" }, cancelar]);
  const eventos = (await db.query("select * from decisoes_boleto_412")).rows;
  assert.equal(eventos.length, 2);
  assert(eventos.every((x) => x.usuario_id === id && x.registrado_em));
  await assert.rejects(db.query("delete from decisoes_boleto_412"), /permission denied/);
  await db.exec(`reset role;update boletos set retorno='{"cancelamento_sicredi_pendente":true}' where banco='sicredi';
update boletos set sicoob_pendente_316='${id}' where banco='sicoob';
insert into sicoob_operacoes_316(id,boleto_id,tipo,estado)values('${id}','${other}','baixar','enviado');set role authenticated;`);
  assert.equal(
    (await db.query("select * from cobrancas_412 where pago and pendente")).rows.length,
    2,
  );
  await db.exec("reset role;update boletos set status='baixado';set role authenticated");
  assert.equal((await db.query("select * from cobrancas_412")).rows.length, 0);
  assert.equal((await db.query("select * from decisoes_boleto_412")).rows.length, 2);
  console.log("Fase 412 validada");
} finally {
  await db.close();
}
