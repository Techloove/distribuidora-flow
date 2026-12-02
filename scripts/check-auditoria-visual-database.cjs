// Consulta da auditoria em PGlite descartável; nenhum acesso ao banco real.
const { PGlite } = require("@electric-sql/pglite");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
(async () => {
  const db = new PGlite();
  try {
    await db.exec(
      `create role authenticated; create role anon; create schema auth;
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('app.uid',true),'')::uuid$$;
      create function usuario_ativo() returns boolean language sql stable as $$select coalesce(current_setting('app.ativo',true),'true')<>'false'$$;
      create function can_manage(uuid) returns boolean language sql stable as $$select $1 in ('${id(1)}','${id(2)}')$$;
      create table profiles(id uuid primary key,nome text); create table auditoria(id uuid primary key,tabela text,registro_id uuid,acao text,detalhe jsonb,user_id uuid,created_at timestamptz);
      alter table profiles enable row level security; alter table auditoria enable row level security;
      create policy nomes on profiles to authenticated using(auth.uid()='${id(1)}' or id=auth.uid());
      create policy auditoria_rls on auditoria to authenticated using(can_manage(auth.uid()) and (auth.uid()='${id(1)}' or tabela='pedidos'));
      grant usage on schema public,auth to authenticated,anon; grant select on profiles,auditoria to authenticated;
      insert into profiles values('${id(1)}','Administrador Exemplo'),('${id(2)}','Gestora Exemplo');
      insert into auditoria select lpad(to_hex(n),8,'0')||'-0000-4000-8000-000000000000',case when n%2=0 then 'pedidos' else 'compras' end,'${id(8)}',case n%4 when 0 then 'insert_campos' when 1 then 'update_campos' when 2 then 'delete_campos' else 'confirmar_pedido' end,jsonb_build_object('documento','DOC-'||n,'antes',jsonb_build_object('valor',10),'depois',jsonb_build_object('valor',20)),'${id(1)}','2026-12-02T12:00:00Z' from generate_series(1,251) n;
    `.replace(
        "select lpad(to_hex(n),8,'0')||'-0000-4000-8000-000000000000',",
        "select (lpad(to_hex(n),8,'0')||'-0000-4000-8000-000000000000')::uuid,",
      ),
    );
    const sql = fs.readFileSync(
      path.join(__dirname, "../db/fase382_auditoria_consulta.sql"),
      "utf8",
    );
    await db.exec(sql);
    await db.exec(sql);
    const asUser = async (user, query) => {
      await db.exec(`set role authenticated; select set_config('app.uid','${user}',false)`);
      try {
        return await db.query(query);
      } finally {
        await db.exec("reset role");
      }
    };
    assert.equal(
      (await asUser(id(1), "select count(*)::int n from auditoria_consulta_382")).rows[0].n,
      251,
    );
    const page1 = (
      await asUser(
        id(1),
        "select id from auditoria_consulta_382 order by created_at desc,id desc limit 50",
      )
    ).rows;
    const page2 = (
      await asUser(
        id(1),
        "select id from auditoria_consulta_382 order by created_at desc,id desc limit 50 offset 50",
      )
    ).rows;
    assert.equal(new Set([...page1, ...page2].map((r) => r.id)).size, 100);
    assert.equal(
      (
        await asUser(
          id(1),
          "select count(*)::int n from auditoria_consulta_382 where busca ilike '%doc-1%'",
        )
      ).rows[0].n,
      111,
    );
    assert.equal(
      (
        await asUser(
          id(1),
          "select count(*)::int n from auditoria_consulta_382 where busca ilike '%administrador exemplo%'",
        )
      ).rows[0].n,
      251,
    );
    for (const tipo of ["criacao", "alteracao", "exclusao", "operacao"])
      assert.ok(
        (
          await asUser(
            id(1),
            `select count(*)::int n from auditoria_consulta_382 where tipo='${tipo}'`,
          )
        ).rows[0].n > 0,
      );
    assert.equal(
      (
        await asUser(
          id(1),
          "select count(*)::int n from auditoria_consulta_382 where created_at >= '2026-12-02T00:00:00-03' and created_at <= '2026-12-02T23:59:59.999999-03'",
        )
      ).rows[0].n,
      251,
    );
    const gestor = (await asUser(id(2), "select * from auditoria_consulta_382")).rows;
    assert.equal(gestor.length, 125);
    assert.ok(gestor.every((r) => r.tabela === "pedidos" && r.responsavel === null));
    assert.equal(
      (await asUser(id(3), "select count(*)::int n from auditoria_consulta_382")).rows[0].n,
      0,
    );
    await db.exec("select set_config('app.ativo','false',false)");
    assert.equal(
      (await asUser(id(1), "select count(*)::int n from auditoria_consulta_382")).rows[0].n,
      0,
    );
    await db.exec("select set_config('app.ativo','true',false)");
    await assert.rejects(
      asUser(id(1), "delete from auditoria_consulta_382"),
      /permission denied|cannot delete/i,
    );
    await db.exec("set role anon");
    await assert.rejects(db.query("select * from auditoria_consulta_382"), /permission denied/i);
    await db.exec("reset role");
    assert.equal((await db.query("select count(*)::int n from auditoria")).rows[0].n, 251);
    console.log(
      "OK: busca global, paginação ordenada, tipos, calendário São Paulo, reaplicação, RLS das duas tabelas, usuário inativo, representante/anon bloqueados e histórico intacto.",
    );
  } finally {
    await db.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
