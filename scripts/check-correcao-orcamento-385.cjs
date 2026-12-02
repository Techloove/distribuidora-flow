const { PGlite } = require("@electric-sql/pglite");
const fs = require("node:fs");
const assert = require("node:assert/strict");
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
(async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role authenticated;create role anon;create schema auth;
   create function auth.uid() returns uuid language sql as $$select nullif(current_setting('app.uid',true),'')::uuid$$;
   create function usuario_ativo() returns boolean language sql as $$select coalesce(current_setting('app.ativo',true),'true')='true'$$;
   create function has_role(uuid,text) returns boolean language sql as $$select $1='${id(1)}' and $2='admin'$$;
   create function usuario_pode_acessar_centro(uuid) returns boolean language sql as $$select $1='${id(10)}'$$;
   create table pessoas(id uuid primary key,representante_id uuid);
   create table clientes(id uuid primary key,pessoa_id uuid,representante_id uuid);
   create table representantes(id uuid primary key,nome text,ativo boolean,centro_id uuid);
   create table pedidos(id uuid primary key,numero int,tipo_documento text,status text,cliente_id uuid,centro_id uuid,representante_id uuid,orcamento_situacao text,orcamento_data date,orcamento_validade date,total_liquido numeric,comissao_percentual numeric,comissao_valor numeric,updated_at timestamptz);
   create table contas_receber(id uuid primary key,pedido_id uuid);create table boletos(id uuid primary key,pedido_id uuid);create table carga_pedidos(pedido_id uuid);
   create table comissoes(id uuid primary key,pedido_id uuid,representante_id uuid,status text);
   create table comissao_ajustes(pedido_id uuid,representante_id uuid,status text);
   create table auditoria(tabela text,registro_id uuid,acao text,user_id uuid,detalhe jsonb);
   create function orcamento_acessivel_236(uuid) returns boolean language sql as $$select auth.uid() is not null$$;
   grant usage on schema public,auth to authenticated;grant select,update on pedidos to authenticated;
   insert into representantes values('${id(20)}','Kenede',true,null),('${id(21)}','Gustavo',true,'${id(10)}'),('${id(22)}','Outro',true,null);
   insert into pessoas values('${id(30)}','${id(21)}');insert into clientes values('${id(31)}','${id(30)}','${id(21)}');
   insert into pedidos values('${id(40)}',220,'orcamento','rascunho','${id(31)}','${id(10)}','${id(20)}','negociacao',current_date,current_date+30,12058.60,5,602.93,null);
  `);
    const quote = fs.readFileSync("db/fase236_orcamentos.sql", "utf8");
    const inicio = quote.indexOf("create or replace function public.proteger_orcamento_236()");
    await db.exec(quote.slice(inicio, quote.indexOf("$$;", inicio) + 3));
    await db.exec(
      "create trigger proteger_orcamento before update on pedidos for each row execute function proteger_orcamento_236()",
    );
    await db.exec(fs.readFileSync("db/fase370_alterar_representante_pedido.sql", "utf8"));
    const sql = fs.readFileSync("db/fase385_correcao_representante_orcamento.sql", "utf8");
    await db.exec(sql);
    await db.exec(sql);
    const corrigir = () =>
      db.query("select corrigir_representante_orcamento_385($1,$2,$3)", [id(40), id(21), id(20)]);
    const before = (await db.query("select to_jsonb(p)-'representante_id' dados from pedidos p"))
      .rows[0].dados;
    await db.exec(`set role authenticated;set app.uid='${id(2)}'`);
    await assert.rejects(corrigir(), /Somente administrador/);
    await assert.rejects(
      db.query("select * from orcamento_representante_contexto_385"),
      /permission denied/,
    );
    await db.exec("set app.uid=''");
    await assert.rejects(
      corrigir(),
      /Somente administrador/,
      "Não pode forjar editor SQL sob role authenticated",
    );
    await db.exec(`set app.uid='${id(1)}'`);
    await assert.rejects(
      db.query("update pedidos set representante_id=$1 where id=$2", [id(21), id(40)]),
      /Não altere|Troca disponível/,
    );
    await db.exec("reset role");
    // SQL Editor identificado como tal, sem atribuir a ação a outro usuário.
    await db.exec("set app.uid=''");
    await corrigir();
    await corrigir();
    assert.equal(
      (await db.query("select representante_id from pedidos")).rows[0].representante_id,
      id(21),
    );
    assert.deepEqual(
      (await db.query("select to_jsonb(p)-'representante_id' dados from pedidos p")).rows[0].dados,
      before,
    );
    assert.equal(
      (await db.query("select count(*)::int n from orcamento_representante_contexto_385")).rows[0]
        .n,
      0,
    );
    assert.equal(
      (
        await db.query(
          "select count(*)::int n from auditoria where acao='corrigir_representante_orcamento_385'",
        )
      ).rows[0].n,
      1,
    );
    assert.equal(
      (
        await db.query(
          "select detalhe->>'origem' origem,user_id from auditoria where acao='corrigir_representante_orcamento_385'",
        )
      ).rows[0].origem,
      "sql_editor",
    );
    assert.equal(
      (
        await db.query(
          "select user_id from auditoria where acao='corrigir_representante_orcamento_385'",
        )
      ).rows[0].user_id,
      null,
    );
    // Volta ao estado inicial apenas na fixture, via atualização de teste com guardas controladas.
    await db.exec("alter table pedidos disable trigger user");
    await db.query("update pedidos set representante_id=$1", [id(20)]);
    await db.exec("alter table pedidos enable trigger user");
    await db.exec(`set role authenticated;set app.uid='${id(1)}';set app.ativo='false'`);
    await assert.rejects(corrigir(), /Somente administrador/);
    await db.exec("set app.ativo='true'");
    await db.exec("reset role");
    await db.query("insert into contas_receber values($1,$2)", [id(50), id(40)]);
    await assert.rejects(corrigir(), /vínculos financeiros/);
    await db.exec("delete from contas_receber");
    await db.exec(
      "alter table pedidos disable trigger user;update pedidos set orcamento_situacao='aceito';alter table pedidos enable trigger user",
    );
    await assert.rejects(corrigir(), /negociação/);
    await db.exec(
      "alter table pedidos disable trigger user;update pedidos set orcamento_situacao='negociacao',orcamento_validade=current_date-1;alter table pedidos enable trigger user",
    );
    await assert.rejects(corrigir(), /negociação/);
    await db.exec(
      "alter table pedidos disable trigger user;update pedidos set orcamento_validade=current_date+30;alter table pedidos enable trigger user",
    );
    await db.query("update pessoas set representante_id=$1", [id(22)]);
    await assert.rejects(corrigir(), /Carteira divergente/);
    await db.query("update pessoas set representante_id=$1", [id(21)]);
    await assert.rejects(
      db.query("select corrigir_representante_orcamento_385($1,$2,$3)", [id(40), id(22), id(20)]),
      /carteira atual/,
    );
    await db.query("update representantes set ativo=false where id=$1", [id(21)]);
    await assert.rejects(corrigir(), /inativo/);
    await db.query("update representantes set ativo=true where id=$1", [id(21)]);
    await db.exec(`set role authenticated;set app.uid='${id(1)}'`);
    await corrigir();
    await db.exec("reset role");
    assert.equal(
      (await db.query("select count(*)::int n from orcamento_representante_contexto_385")).rows[0]
        .n,
      0,
    );
    await db.exec(`set app.uid='';
      insert into representantes values('92585c89-d6d4-4847-be4f-6760686b8fdc','KENEDE',true,null),('206d5874-25fb-447f-ba94-e7d7f8f95d2e','GUSTAVO LIBERATI',true,'${id(10)}');
      insert into clientes values('d578dcec-68e4-4832-ae98-eddba514d70f',null,'206d5874-25fb-447f-ba94-e7d7f8f95d2e');
      insert into pedidos values('00f21fe7-b6cc-4cf0-8e64-1894f9744c41',220,'orcamento','rascunho','d578dcec-68e4-4832-ae98-eddba514d70f','${id(10)}','92585c89-d6d4-4847-be4f-6760686b8fdc','negociacao',current_date,current_date+30,12058.60,5,602.93,null);`);
    const instalador = fs.readFileSync(
      "scripts/sql/instalar-correcao-representante-orcamento-220.sql",
      "utf8",
    );
    await db.exec(instalador);
    await db.exec(instalador);
    const corrigido = (
      await db.query(
        "select representante_id,total_liquido,comissao_valor from pedidos where id='00f21fe7-b6cc-4cf0-8e64-1894f9744c41'",
      )
    ).rows[0];
    assert.equal(corrigido.representante_id, "206d5874-25fb-447f-ba94-e7d7f8f95d2e");
    assert.equal(Number(corrigido.total_liquido), 12058.6);
    assert.equal(Number(corrigido.comissao_valor), 602.93);
    console.log(
      "OK: correção pelo editor e administrador, gatilhos reais236/370, sem ampliar escrita direta, isolamento de papéis, valores preservados, auditoria sem falsa atribuição, idempotência e bloqueios de financeiro/validade/carteira.",
    );
  } finally {
    await db.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
