import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const db = new PGlite();
const id = "00000000-0000-0000-0000-000000000001";
const other = "00000000-0000-0000-0000-000000000002";
try {
  await db.exec(`
create role anon;create role authenticated;create schema auth;
create function auth.uid() returns uuid language sql as $$select '${id}'::uuid$$;
create function public.usuario_ativo() returns bool language sql as $$select true$$;
create function public.can_finance(uuid) returns bool language sql as $$select true$$;
create function public.has_role(uuid,text) returns bool language sql as $$select current_setting('teste.admin')='sim'$$;
create function public.usuario_pode_acessar_centro(uuid) returns bool language sql as $$select $1='${id}'::uuid$$;
create table centros(id uuid);insert into centros values('${id}'),('${other}');
create table contas_receber(id uuid,centro_id uuid,status text,valor numeric,valor_pago numeric,juros numeric,multa numeric,acrescimo numeric,desconto numeric);
insert into contas_receber values('${id}','${id}','aberto',100,0,0,0,0,0),('${other}','${other}','aberto',100,0,0,0,0,0);
create table contas_pagar as select * from contas_receber;
create table boletos(id uuid,centro_id uuid,conta_receber_id uuid,banco text,ambiente text,canal text,status text,nosso_numero text);
insert into boletos select id,centro_id,id,'sicredi','producao','api','liquidado','123' from contas_receber;
create table sicredi_auto_fila_247(boleto_id uuid,erro text);
create table sicoob_auto_fila_358(boleto_id uuid,erros int);
create table sicoob_operacoes_316(boleto_id uuid,estado text,created_at timestamptz);
create table sicredi_condicoes_historico_292(like sicoob_operacoes_316);
create table sicredi_boleto_alteracoes(like sicoob_operacoes_316);
create table sicredi_tarifas_financeiro_282(boleto_id uuid,estado text,movimento_id uuid);
create table sicoob_tarifas_financeiro_355(like sicredi_tarifas_financeiro_282);
create table sicredi_auto_config_247(ativo boolean,ultima_chamada timestamptz,segredo text);
insert into sicredi_auto_config_247 values(true,now(),'privado');
create table sicoob_auto_config_358(like sicredi_auto_config_247);
create function receber_titulo(uuid,numeric,date,uuid,uuid,numeric,numeric,numeric,text) returns void language sql security definer as $$update contas_receber set valor_pago=valor_pago+$2 where id=$1$$;
create function pagar_titulo(uuid,numeric,date,uuid,uuid,numeric,numeric,numeric,text) returns void language sql security definer as $$update contas_pagar set valor_pago=valor_pago+$2 where id=$1$$;
create function baixar_titulos_lote(text,uuid[],date,uuid,uuid) returns integer language sql as $$select cardinality($2)$$;
`);
  const sql = readFileSync("db/fase409_diagnostico.sql", "utf8");
  await db.exec(sql);
  await db.exec(sql);
  await db.exec("set role authenticated;set teste.admin='nao'");
  await assert.rejects(db.query("select diagnostico_409()"), /Acesso negado/);
  await db.exec("set teste.admin='sim'");
  const r = (await db.query("select diagnostico_409() as d")).rows[0].d;
  assert.equal(r.verificados, 1);
  assert.equal(r.total, 1);
  assert(!JSON.stringify(r).includes("privado"));
  const baixa = (tab, ids, lote) =>
    db.query("select baixa_conferida_409($1,$2,$3,$4)", [
      tab,
      JSON.stringify(ids.map((id) => ({ id, saldo: 100, pago: 0 }))),
      JSON.stringify({ _valor: 25 }),
      lote,
    ]);
  for (const tab of ["contas_receber", "contas_pagar"]) {
    await assert.rejects(baixa(tab, [id, id], true), /repetida/);
    await assert.rejects(baixa(tab, [id, other], true), /acesso/);
    await baixa(tab, [id], true);
    await baixa(tab, [id], false);
    await assert.rejects(baixa(tab, [id], false), /Saldo/);
    await assert.rejects(baixa(tab, [id], true), /Saldo/);
  }
  console.log("Fase 409 validada em base isolada");
} finally {
  await db.close();
}
