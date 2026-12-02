// Trilha de auditoria em PGlite descartável, sem serviço externo.
const { PGlite } = require("@electric-sql/pglite");
const fs = require("node:fs");
const assert = require("node:assert/strict");
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
(async () => {
  const fontes = [
    "db/fase383_nome_representante_maiusculo.sql",
    "db/fase384_auditoria_por_registro.sql",
  ];
  const partes = fontes.map(
    (file) =>
      "-- Fonte: " +
      file +
      "\n" +
      fs
        .readFileSync(file, "utf8")
        .replace(/^begin;\n/gm, "")
        .replace(/^commit;\n?/gm, ""),
  );
  const esperado =
    "-- Instalador da entrega: fases383 e384, seguido da consulta histórica da Jeannye.\n-- Gerado das fontes indicadas; execute completo no SQL Editor do Supabase.\nbegin;\n" +
    partes.join("\n") +
    "\n" +
    fs.readFileSync("scripts/sql/diagnostico-pedidos-jeannye.sql", "utf8") +
    "\ncommit;\n";
  assert.equal(
    fs.readFileSync("scripts/sql/instalar-auditoria-registro-e-nome-representante.sql", "utf8"),
    esperado,
    "Instalador deve corresponder às fontes testadas",
  );
  const db = new PGlite();
  try {
    await db.exec(`create role authenticated;create role anon;create schema auth;
   create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('app.uid',true),'')::uuid$$;
   create function usuario_ativo() returns boolean language sql stable as $$select coalesce(current_setting('app.ativo',true),'true')='true'$$;
   create function can_manage(uuid) returns boolean language sql stable as $$select $1 in('${id(1)}','${id(2)}')$$;
   create table profiles(id uuid primary key,nome text);
   create table auditoria(id uuid primary key default gen_random_uuid(),tabela text,registro_id uuid,acao text,detalhe jsonb,user_id uuid,created_at timestamptz default '2026-12-02T12:00:00Z');
   create table pessoas(id uuid primary key,codigo text,is_cliente boolean);
   create table clientes(id uuid primary key,codigo text,pessoa_id uuid);
   create table pedidos(id uuid primary key,numero bigint,cliente_id uuid);
   create table pedido_itens(id uuid primary key,pedido_id uuid);
   create table contas_receber(id uuid primary key,documento text,parcela int,pedido_id uuid,cliente_id uuid);
   create table contas_pagar(id uuid primary key,documento text,parcela int,compra_id uuid);
   create table boletos(id uuid primary key,pedido_id uuid,cliente_id uuid,conta_receber_id uuid);
   create table comissoes(id uuid primary key,pedido_id uuid);
   create table movimentos_financeiros(id uuid primary key,conta_receber_id uuid,conta_pagar_id uuid);
   grant usage on schema public,auth to authenticated,anon;
   grant select on all tables in schema public to authenticated;
   alter table auditoria enable row level security;create policy audit on auditoria to authenticated using(auth.uid()='${id(1)}' or registro_id='${id(8)}');
   alter table pedidos enable row level security;create policy pedido on pedidos to authenticated using(auth.uid()='${id(1)}' or id='${id(8)}');
   insert into profiles values('${id(1)}','Admin'),('${id(2)}','Gestor');
   insert into pessoas values('${id(20)}','197',true),('${id(21)}','198',true);
   insert into clientes values('${id(30)}','150','${id(20)}'),('${id(31)}','151','${id(21)}');
   insert into pedidos values('${id(8)}',188,'${id(30)}'),('${id(9)}',1188,'${id(31)}');
   insert into contas_receber values('${id(40)}','SN10',1,'${id(8)}','${id(30)}'),('${id(41)}','SN10',2,'${id(8)}','${id(30)}');
   insert into contas_pagar values('${id(42)}','SN10',1,null);
   insert into boletos values('${id(50)}','${id(8)}','${id(30)}','${id(40)}');
   insert into movimentos_financeiros values('${id(51)}','${id(40)}',null);
  `);
    await db.exec(fs.readFileSync("db/fase382_auditoria_consulta.sql", "utf8"));
    const sql = fs.readFileSync("db/fase384_auditoria_por_registro.sql", "utf8");
    await db.exec(sql);
    await db.exec(sql);
    const audit = async (tabela, registro, detalhe, acao = "update_campos") =>
      db.query(
        "insert into auditoria(tabela,registro_id,detalhe,acao,user_id) values($1,$2,$3,$4,$5)",
        [tabela, id(registro), JSON.stringify(detalhe), acao, id(1)],
      );
    await audit("pedidos", 8, { antes: { preco: 10 }, depois: { preco: 20 } });
    await audit("pedidos", 9, { antes: { preco: 10 }, depois: { preco: 30 } });
    await audit(
      "pedido_itens",
      10,
      { antes: { pedido_id: id(8), preco: 3 }, depois: {} },
      "delete_campos",
    );
    await audit("pedido_itens", 10, { antes: { preco: 2 }, depois: { preco: 3 } });
    await audit("contas_receber", 40, { antes: { valor: 10 }, depois: { valor: 20 } });
    await audit("contas_receber", 41, { antes: { valor: 10 }, depois: { valor: 21 } });
    await audit("contas_pagar", 42, { antes: { valor: 1 }, depois: { valor: 2 } });
    await audit("boletos", 50, { estado: "liquidado" }, "retorno");
    await audit("movimentos_financeiros", 51, { valor: 20 }, "recebimento");
    await audit("pessoas", 20, { antes: { nome: "Antigo" }, depois: { nome: "Atual" } });
    await audit("pedidos", 11, { depois: { numero: 189, cliente_id: id(30) } }, "insert_campos");
    await audit("pedido_itens", 12, { antes: { pedido_id: id(11) }, depois: {} }, "delete_campos");
    await audit(
      "pedidos",
      11,
      { antes: { numero: 189, cliente_id: id(30) }, depois: {} },
      "delete_campos",
    );
    await audit(
      "contas_receber",
      43,
      { antes: { documento: "APAGADO", parcela: 1, cliente_id: id(30) }, depois: {} },
      "delete_campos",
    );
    await audit("clientes", 30, { antes: { nome: "A" }, depois: { nome: "B" } });
    const consultar = async (tipo, codigo, pagina = 0, filtros = {}, user = 1) => {
      await db.exec(`set role authenticated;select set_config('app.uid','${id(user)}',false)`);
      try {
        return (
          await db.query("select auditoria_registro_384($1,$2,$3,$4) r", [
            tipo,
            codigo,
            pagina,
            JSON.stringify(filtros),
          ])
        ).rows[0].r;
      } finally {
        await db.exec("reset role");
      }
    };
    let p = await consultar("pedido", "188");
    assert.ok(p.encontrado);
    assert.equal(p.rows.length, 7);
    assert.ok(!p.rows.some((r) => r.registro_id === id(9)));
    assert.equal(p.proxima, false);
    p = await consultar("pedido", "189");
    assert.equal(p.rows.length, 3, "Histórico continua localizável após exclusão de pedido e item");
    p = await consultar("cliente", "197");
    assert.equal(
      p.rows.length,
      13,
      "Cliente unificado inclui documentos e exclui outro cliente e contas a pagar",
    );
    p = await consultar("receber", "SN10/1");
    assert.equal(p.rows.length, 3);
    assert.ok(
      p.rows.every((r) =>
        ["contas_receber", "boletos", "movimentos_financeiros"].includes(r.tabela),
      ),
    );
    p = await consultar("receber", "SN10");
    assert.equal(p.rows.length, 4);
    p = await consultar("pagar", "SN10");
    assert.equal(p.rows.length, 1);
    assert.equal(p.rows[0].tabela, "contas_pagar");
    p = await consultar("receber", "APAGADO/1");
    assert.ok(p.encontrado);
    assert.equal(p.rows.length, 1);
    p = await consultar("pedido", "188", 0, { tipo: "exclusao" });
    assert.equal(p.rows.length, 1);
    p = await consultar("pedido", "188", 0, { de: "2026-12-03" });
    assert.equal(p.rows.length, 0);
    assert.ok(p.encontrado);
    p = await consultar("pedido", "1188", 0, {}, 2);
    assert.equal(p.encontrado, false);
    assert.equal(p.rows.length, 0);
    p = await consultar("pedido", "188", 0, {}, 2);
    assert.equal(p.rows.length, 1, "RLS da auditoria continua restringindo os eventos");
    await assert.rejects(consultar("pedido", "188", 0, {}, 3), /restrita/);
    await db.exec("set app.ativo='false'");
    await assert.rejects(consultar("pedido", "188"), /restrita/);
    await db.exec("set app.ativo='true'");
    await db.exec("set role anon");
    await assert.rejects(
      db.query("select auditoria_registro_384('pedido','188')"),
      /permission denied/,
    );
    await db.exec("reset role");
    await db.exec(
      `insert into auditoria(tabela,registro_id,acao,detalhe) select 'pedidos','${id(8)}','update_campos',jsonb_build_object('etapa',n) from generate_series(1,70)n`,
    );
    const a = await consultar("pedido", "188"),
      b = await consultar("pedido", "188", 1);
    assert.equal(a.rows.length, 50);
    assert.equal(b.rows.length, 27);
    assert.ok(a.proxima);
    assert.equal(b.proxima, false);
    assert.equal(new Set([...a.rows, ...b.rows].map((r) => r.id)).size, 77);
    const refs = (
      await db.query("select * from auditoria_referencias_384($1)", [
        JSON.stringify({ parcelas: [{ conta_receber_id: id(40) }], pedido_id: "inválido" }),
      ])
    ).rows;
    assert.equal(refs.length, 1);
    console.log(
      "OK: pedido exato e itens apagados, cliente unificado, recebimentos/boletos, parcelas, contas a pagar isoladas, registros excluídos, filtros, paginação, RLS, anon/representante/inativo bloqueados e reaplicação.",
    );
  } finally {
    await db.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
