const { PGlite } = require("@electric-sql/pglite"),
  fs = require("node:fs"),
  assert = require("node:assert/strict");
const sql = (n) =>
  fs.readFileSync("db/" + fs.readdirSync("db").find((x) => x.startsWith("fase" + n + "_")), "utf8");
const fn = (n, name) => {
  const s = sql(n),
    i = s.indexOf("create or replace function public." + name + "(");
  assert(i >= 0);
  return s.slice(i, s.indexOf("end $$;", i) + 7);
};
(async () => {
  const db = new PGlite();
  try {
    await db.exec(`create schema auth;
create function auth.uid() returns uuid language sql as $$select '00000000-0000-4000-8000-000000000001'::uuid$$;
create function usuario_pode_acessar_centro(uuid) returns boolean language sql as $$select $1=auth.uid()$$;
create function usuario_ativo() returns boolean language sql as $$select true$$;
create function can_manage(uuid) returns boolean language sql as $$select true$$;
create function has_role(uuid,text) returns boolean language sql as $$select false$$;
create function validar_sicoob_316(uuid,uuid) returns void language plpgsql as $$begin if $2<>auth.uid() then raise exception 'Sem acesso';end if;end$$;
create table boletos(id int,centro_id uuid,vencimento date,status text);
insert into boletos values(1,auth.uid(),current_date,'registrado'),(2,auth.uid(),current_date,'liquidado'),(3,gen_random_uuid(),current_date,'registrado'),(4,auth.uid(),current_date,'registrado');
create table sicredi_auto_config_247(id boolean,ativo boolean,ultima_chamada timestamptz);
insert into sicredi_auto_config_247 values(true,true,now());
create table sicoob_auto_config_358 as select * from sicredi_auto_config_247;
create table sicredi_auto_fila_247 as select id boleto_id,now() ultima_consulta,'conferencia' resultado,case when id<>4 then 'erro' end erro from boletos;
create table sicoob_auto_fila_358 as select id boleto_id,now() ultima_consulta,case when id=4 then 1 else 0 end erros from boletos;
create table sicoob_liqui_eventos_359 as select id boleto_id,centro_id,'conferir' estado from boletos where id=2;
create table sicoob_liqui_config_359(centro_id uuid,ativo boolean,erro text,ultima_consulta timestamptz);
create table cobranca_centros(centro_id uuid,banco text,canal text,ativo boolean);
create table sicoob_config_316(centro_id uuid,ambiente text,ativo boolean,autenticado_versao int,versao int);
`);
    await db.exec(
      fn(345, "sicredi_auto_status_247").replace(
        "'ja_processado'",
        "'ja_processado','instrucao_confirmada'",
      ) + fn(363, "sicoob_auto_status_358"),
    );
    await db.exec(sql(400));
    await db.exec(sql(400));
    const { a, b } = (
      await db.query(
        "select sicredi_auto_status_247(null) a,sicoob_auto_status_358(auth.uid(),auth.uid()) b",
      )
    ).rows[0];
    assert.equal(a.pendencias, 1);
    assert.deepEqual(a.pendencias_ids_400, [1]);
    assert.deepEqual(b.falhas_ids_400, [4]);
    assert.deepEqual(b.liqui_ids_400, [2]);
    await assert.rejects(
      db.query("select sicredi_auto_status_247(gen_random_uuid())"),
      /Sem acesso/,
    );
    console.log("OK: alertas, isolamento e reinstalação da fase 400");
  } finally {
    await db.close();
  }
})().catch((e) => {
  console.error(e.message, e.where);
  process.exitCode = 1;
});
