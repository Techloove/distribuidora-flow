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
    await db.exec(`create role anon;create role authenticated;create role service_role; create schema auth;
create function auth.role() returns text language sql as $$select 'service_role'$$;
create function usuario_pode_acessar_centro(uuid) returns boolean language sql as $$select false$$;
create function ator_financeiro_pode_acessar_centro(uuid,uuid) returns boolean language sql as $$select true$$;
create function has_role(uuid,text) returns boolean language sql as $$select true$$;
create table profiles(id uuid default gen_random_uuid(),ativo boolean default true,precisa_completar_cadastro boolean);
insert into profiles default values;
create table auditoria(registro_id uuid,acao text,tabela text,detalhe jsonb,created_at timestamptz);
create table boletos(id uuid primary key default gen_random_uuid(), banco text, ambiente text default 'producao',canal text default 'api',centro_id uuid default (1::text::int::text||'0000000-0000-0000-0000-000000000000')::uuid, status text default 'registrado', nosso_numero text, seu_numero text,valor numeric, vencimento date default current_date,created_at timestamptz default now(),sicoob_pendente_316 uuid,sicoob_recebimento_359 jsonb,sicoob_snapshot_316 jsonb, retorno jsonb,condicoes_pendente_292 uuid,vencimento_solicitacao_id uuid,linha_digitavel text,cooperativa text,posto text,codigo_beneficiario text);
create table sicoob_auto_config_358(id boolean default true,segredo text default 'teste',ativo boolean default true,bloqueado_ate timestamptz,ultima_chamada timestamptz);
insert into sicoob_auto_config_358 default values;
create table sicredi_auto_config_247 as select * from sicoob_auto_config_358;
create table sicoob_auto_fila_358(boleto_id uuid primary key,proxima_consulta timestamptz default now(),ultima_consulta timestamptz,resultado text,erros int default 0,diagnostico jsonb,lease uuid,lease_ate timestamptz,actor uuid,config_versao int);
create table sicredi_auto_fila_247(like sicoob_auto_fila_358 including all,erro text,movimento_em_348 timestamptz);
create table sicoob_operacoes_316(id uuid default gen_random_uuid(),boleto_id uuid,centro_id uuid,tipo text,estado text,requisicao jsonb);
create table sicoob_config_316(centro_id uuid,ambiente text,ativo boolean,versao int,autenticado_versao int);
create table cobranca_centros(centro_id uuid,banco text,canal text,ativo boolean);
insert into boletos(banco,nosso_numero) select b,n::text from unnest(array['sicredi','sicoob']) b,generate_series(1,30) n;
insert into sicoob_config_316 select centro_id,'producao',true,1,1 from boletos limit 1;
insert into cobranca_centros select centro_id,'sicoob','api',true from boletos limit 1;
insert into sicoob_operacoes_316(boleto_id,centro_id,tipo,estado) select id,centro_id,'emissao','confirmado' from boletos where banco='sicoob';
update boletos set sicoob_pendente_316=gen_random_uuid() where banco='sicoob' and nosso_numero in('29','30');
insert into sicoob_operacoes_316(id,boleto_id,centro_id,tipo,estado) select sicoob_pendente_316,id,centro_id,case when nosso_numero='30' then 'baixar' else 'vencimento' end,'enviado' from boletos where sicoob_pendente_316 is not null;
update boletos set retorno='{"cancelamento_sicredi_pendente":true}' where banco='sicredi' and nosso_numero='30';
update boletos set condicoes_pendente_292=gen_random_uuid() where banco='sicredi' and nosso_numero='29';
update boletos set status='liquidado',sicoob_recebimento_359='{}',created_at=now()-interval '3 days' where nosso_numero='1';
update boletos set vencimento=current_date-2 where nosso_numero='28';
`);
    await db.exec(
      fn(362, "sicoob_auto_reservar_358") +
        fn(362, "sicoob_auto_disparar_358") +
        fn(348, "sicredi_auto_reservar_247").replace(
          "order by case when f.movimento_em_348",
          "order by case when b.condicoes_pendente_292 is not null or b.vencimento_solicitacao_id is not null then 0 else 1 end,case when f.movimento_em_348",
        ),
    );
    await db.exec(sql(399));
    await db.exec(sql(399));
    for (const [rotina, fila, limite] of [
      ["sicoob_auto_reservar_358", "sicoob_auto_fila_358", 5],
      ["sicredi_auto_reservar_247", "sicredi_auto_fila_247", 20],
    ]) {
      const itens = (await db.query("select " + rotina + "('teste') as r")).rows[0].r.itens;
      assert.equal(itens.length, limite);
      assert.deepEqual(
        itens.slice(0, 3).map((x) => x.nosso_numero),
        ["30", "29", "28"],
      );
      assert(!itens.some((x) => x.nosso_numero === "1"));
      await db.exec("update " + fila + " set ultima_consulta=now(),resultado='pendente'");
    }
    assert.equal((await db.query("select * from boleto_acompanhamento_399")).rows.length, 25);
    await db.exec("grant select on boletos to authenticated;set role authenticated;");
    assert.equal((await db.query("select * from boleto_acompanhamento_399")).rows.length, 0);
    console.log("OK 399: prioridades, lotes, liquidados, acompanhamento e isolamento.");
  } finally {
    await db.close();
  }
})().catch((e) => {
  console.error(e.message, e.where, e.position);
  process.exitCode = 1;
});
