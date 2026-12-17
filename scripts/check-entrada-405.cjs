const { PGlite } = require("@electric-sql/pglite");
const assert = require("node:assert/strict");
const read = (file) => require("node:fs").readFileSync("db/" + file, "utf8");
(async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role authenticated;create role anon;create schema auth;
 create function auth.uid() returns text language sql as $$select current_setting('test.uid')$$;
 create function usuario_ativo() returns boolean language sql as $$select true$$;
 create function has_role(text,text) returns boolean language sql as $$select $1=$2$$;
 create function restricao_comissoes_393() returns boolean language sql as $$select true$$;
 create function tem_permissao_base_393(text) returns boolean language sql as $$select true$$;
 create function pode_rotina_base_393(text) returns boolean language sql as $$select true$$;
 create table permissoes(codigo text primary key,nome text,grupo text,ordem int,modulo text,descricao text);
 create table user_roles(user_id text,role text);
 create table role_menus(role text,path text);
 insert into user_roles values('representante','representante');
 insert into role_menus values('representante','/pedidos');
 create table role_permissoes(role text,permissao text);
 create table usuario_permissoes_386(usuario_id text,permissao text,permitido boolean);
 create table formas_pagamento(id integer primary key,com_entrada_404 boolean,parcelas_padrao int);
 insert into formas_pagamento values(1,false,1),(2,true,3);
 create policy normal on formas_pagamento using(true);
 create table pedidos(forma_pagamento_id int,com_entrada_404 boolean,entrada_valor_404 numeric,parcelas int);
 grant select,insert,update on formas_pagamento,pedidos to authenticated;
 grant usage on schema auth to authenticated;`);
    const fase = read("fase404_entrada_pedido.sql");
    await db.exec(
      fase.slice(
        fase.indexOf("create or replace function public.forma_pedido_404"),
        fase.indexOf("create or replace function public.salvar_pagamento_404"),
      ),
    );
    const sql = read("fase405_permissao_entrada.sql");
    await db.exec(sql);
    await db.exec(sql);
    async function check(role, allowed) {
      await db.exec(`set role authenticated;set test.uid='${role}'`);
      const row = (
        await db.query(
          "select count(*)::int as n,tem_permissao('pedidos_entrada') as acesso,pode_rotina('pedidos_entrada') as rotina,pode_rotina('comissoes_pagar') as comissao from formas_pagamento",
        )
      ).rows[0];
      assert.deepEqual(row, {
        n: allowed ? 2 : 1,
        acesso: allowed,
        rotina: allowed,
        comissao: role === "admin",
      });
      await db.exec("insert into pedidos(forma_pagamento_id) values(1)");
      const use = db.exec("insert into pedidos(forma_pagamento_id) values(2)");
      if (allowed) await use;
      else {
        await assert.rejects(use, { code: "42501" });
        await assert.rejects(
          db.exec("update pedidos set entrada_valor_404=50 where com_entrada_404"),
          { code: "42501" },
        );
      }
      if (role !== "admin")
        await assert.rejects(db.exec("insert into formas_pagamento values(4,true,3)"), {
          code: "42501",
        });
      await db.exec("reset role");
    }
    await check("admin", true);
    await check("gestor", false);
    await check("representante", false);
    await db.exec(
      "insert into usuario_permissoes_386 values('representante','pedidos_entrada',true)",
    );
    await check("representante", true);
    await db.exec(
      "delete from usuario_permissoes_386;insert into role_permissoes values('representante','pedidos_entrada')",
    );
    await check("representante", true);
    await db.exec(
      "insert into usuario_permissoes_386 values('representante','pedidos_entrada',false)",
    );
    await check("representante", false);
    await db.exec("delete from usuario_permissoes_386;delete from role_menus");
    await check("representante", false);
    console.log("OK 405: catálogo, acesso, exceções, RLS, gravação, comissões e reaplicação.");
  } finally {
    await db.close();
  }
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
