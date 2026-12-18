import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
const db = new PGlite();
const fase = (n) =>
  readFileSync("db/" + readdirSync("db").find((f) => f.startsWith("fase" + n + "_")), "utf8");
try {
  await db.exec(`
create role authenticated;
create table pedidos(id int primary key,numero int,status text,centro_id int,onda_id int,rota_id int,cliente_id int,representante_id int,observacoes text,data_pedido date,previsao_entrega date,modalidade_venda text);
create table pedido_itens(id int primary key,pedido_id int,produto_id int,quantidade int,quantidade_separada int,divergencia_acao text,divergencia_obs text,conferido bool);
create table produtos(id int primary key,codigo text,descricao text,estoque_atual int,unidade text);
create table clientes(id int primary key,razao_social text,sequencia_entrega int,cidade text);
create table centros(id int primary key,nome text);
create table rotas(id int primary key,nome text,sequencia int);
create table representantes(id int primary key,nome text);
create table expedicoes(pedido_id int,numero int,status text);
create table pedido_separacoes(pedido_id int,status text,separador_id int,conferente_id int,separada_em date,conferida_em date);
insert into pedidos(id,numero,status,modalidade_venda,cliente_id) values(1,10,'aprovado','estoque',1),(2,20,'confirmado','intermediacao',null),(3,30,'cancelado','estoque',1);
insert into pedido_itens(id,pedido_id,produto_id) values(1,1,1),(2,1,1),(3,2,1),(4,3,1);
insert into produtos(id,unidade) values(1,'kg');
insert into clientes(id,cidade) values(1,'A');
insert into pedido_separacoes(pedido_id,status) values(1,'divergente');
`);
  const a = fase(42),
    b = fase(248),
    c = fase(296),
    d = fase(300);
  await db.exec(
    a.slice(
      a.indexOf("create or replace view public.vw_separacao as"),
      a.indexOf("create or replace view public.vw_cargas as"),
    ),
  );
  await db.exec(b.slice(b.indexOf("-- Acrescenta metadados"), b.indexOf("notify pgrst")));
  await db.exec(c.slice(c.indexOf("-- Identificação operacional"), c.lastIndexOf("notify pgrst")));
  const mapa = {};
  for (const nome of ["pedidos", "pedido_itens", "expedicoes", "pedido_separacoes"]) {
    mapa[nome] = nome + "_mod_300";
    await db.exec(
      "create view " +
        mapa[nome] +
        " as select * from " +
        nome +
        " where " +
        (nome === "pedidos" ? "id" : "pedido_id") +
        "=1",
    );
  }
  await db.exec(
    d.slice(
      d.indexOf("create or replace function public.reescrever_leitura_300"),
      d.indexOf("revoke all on function public.reescrever_leitura_300"),
    ),
  );
  const def = (
    await db.query(
      "select reescrever_leitura_300(pg_get_viewdef('vw_separacao'::regclass,true),$1) as fonte",
      [JSON.stringify(mapa)],
    )
  ).rows[0].fonte;
  await db.exec(
    "create view vw_separacao_mod_300 with(security_invoker=true,security_barrier=false) as " + def,
  );
  const ler = async () =>
    Promise.all(
      ["vw_separacao", "vw_separacao_mod_300"].map(
        async (nome) =>
          (
            await db.query(
              "select *, (select reloptions from pg_class where oid='" +
                nome +
                "'::regclass) opcoes from " +
                nome +
                " order by item_id",
            )
          ).rows,
      ),
    );
  const antes = await ler();
  assert.deepEqual(
    antes.map((r) => r.length),
    [3, 2],
  );
  await db.exec(fase(410));
  await db.exec(fase(410));
  assert.deepEqual(await ler(), antes);
  console.log("Fase 410: colunas, dados, opções e modalidades preservados.");
} finally {
  await db.close();
}
