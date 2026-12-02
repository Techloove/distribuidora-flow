// PGlite isolado: funções reais de títulos e motor de vencimentos, sem alterar produção.
const criar = require("./fixtures/regras-configuraveis-386.cjs"),
  fs = require("node:fs"),
  assert = require("node:assert/strict");
(async () => {
  const { db, id, login, sudo } = await criar();
  const scalar = async (q, p = []) => Object.values((await db.query(q, p)).rows[0])[0];
  const load = async (file, name) => {
    const s = fs.readFileSync(file, "utf8"),
      a = s.indexOf("create or replace function public." + name + "(");
    assert(a >= 0);
    await db.exec(s.slice(a, s.indexOf("$$;", a) + 3));
  };
  try {
    await db.exec(`create function can_finance(uuid) returns boolean language sql stable security definer set search_path=public as $$select usuario_ativo() and (can_manage($1) or has_role($1,'financeiro'))$$;
 insert into profiles values('${id(6)}','Financeiro',true);insert into user_roles values('${id(6)}','financeiro');insert into usuario_centros values('${id(6)}','${id(10)}');
 create table loja_parametros(centro_id uuid,chave text,valor text,primary key(centro_id,chave));
 insert into parametros values('prazo_padrao_dias','30','Prazo');insert into loja_parametros values('${id(10)}','prazo_padrao_dias','7');
 alter table contas_receber add column documento text,add column parcela int,add column data_emissao date,add column centro_id uuid,add column categoria_id uuid,add column forma_pagamento_id uuid,add column conta_financeira_id uuid,add column descricao text,add column observacao text;
 create table contas_pagar(id uuid primary key default gen_random_uuid(),fornecedor_id uuid,documento text,parcela int,valor numeric,valor_pago numeric default 0,vencimento date,data_emissao date,status text,centro_id uuid,categoria_id uuid,forma_pagamento_id uuid,conta_financeira_id uuid,descricao text,observacao text);
 create table contas_financeiras(id uuid primary key,centro_id uuid);
 create table formas_pagamento(id uuid primary key,parcelas_padrao int,dias_primeira_parcela int,intervalo_dias int);
 alter table pedidos add column parcelas int default 3,add column ciclo_reabertura_289 int default 0;
 create table pedido_comissao_aprovacoes_305(pedido_id uuid,ciclo int,aprovada_em timestamptz);
 insert into pedido_comissao_aprovacoes_305 values('${id(40)}',0,'2026-12-02T15:00:00Z');update pedidos set forma_pagamento_id=null where id='${id(40)}';
 insert into formas_pagamento values('${id(80)}',3,20,5);
 grant select on all tables in schema public to authenticated;`);
    await load("db/fase243_parametros_por_loja.sql", "parametros_da_loja_243");
    await load("db/fase37_titulos_manuais_desconto_peso.sql", "criar_receita");
    await load("db/fase76_hardening_referencias_centro.sql", "criar_despesa");
    await load("db/fase227_prazos_forma_pagamento_pedido.sql", "vencimento_pedido_227");
    const fonte306 = fs.readFileSync("db/fase306_datas_pedido_vencimento_aprovacao.sql", "utf8");
    const inicio = fonte306.indexOf(" select pg_get_functiondef('public.vencimento_pedido_227");
    const fim = fonte306.indexOf(" select pg_get_functiondef('public.confirmar_pedido", inicio);
    await db.exec("do $$declare d text;begin\n" + fonte306.slice(inicio, fim) + "\nend$$;");
    await db.exec(
      "revoke all on function vencimento_pedido_227(uuid,integer),parametros_da_loja_243(uuid) from public,anon,authenticated;revoke all on function criar_receita(uuid,uuid,uuid,text,text,numeric,integer,date,integer,uuid,uuid),criar_despesa(uuid,uuid,uuid,text,text,numeric,integer,date,integer,uuid,uuid) from public,anon;grant execute on function criar_receita(uuid,uuid,uuid,text,text,numeric,integer,date,integer,uuid,uuid),criar_despesa(uuid,uuid,uuid,text,text,numeric,integer,date,integer,uuid,uuid) to authenticated",
    );
    const sql = fs.readFileSync("db/fase392_prazo_padrao_operacional.sql", "utf8");
    await db.exec(sql);
    await db.exec(sql);
    await login(6);
    const titulo = async (fn, doc, dias) =>
      db.query(
        `select ${fn}(null,null,$1,'Teste',$2,100,3,'2026-12-02'${dias === undefined ? "" : ",$3"})`,
        dias === undefined ? [id(10), doc] : [id(10), doc, dias],
      );
    const datas = async (t, doc) =>
      (
        await db.query(
          `select to_char(vencimento,'YYYY-MM-DD') d from ${t} where documento=$1 order by parcela`,
          [doc],
        )
      ).rows.map((x) => x.d);
    await titulo("criar_receita", "NULO", null);
    assert.deepEqual(await datas("contas_receber", "NULO"), [
      "2026-12-02",
      "2026-12-09",
      "2026-12-16",
    ]);
    await titulo("criar_receita", "PADRAO");
    await titulo("criar_despesa", "PADRAO");
    for (const t of ["contas_receber", "contas_pagar"])
      assert.deepEqual(await datas(t, "PADRAO"), ["2026-12-02", "2026-12-09", "2026-12-16"]);
    assert.equal(
      Number(await scalar("select sum(valor) from contas_receber where documento='PADRAO'")),
      100,
    );
    await titulo("criar_receita", "EXPLICITO", 5);
    assert.deepEqual(await datas("contas_receber", "EXPLICITO"), [
      "2026-12-02",
      "2026-12-07",
      "2026-12-12",
    ]);
    await db.query(
      "select criar_receita(null,null,$1,'Forma','FORMA',100,3,'2026-12-02',NULL,$2,NULL)",
      [id(10), id(80)],
    );
    assert.deepEqual(
      await datas("contas_receber", "FORMA"),
      ["2026-12-02", "2026-12-07", "2026-12-12"],
      "Forma informada prevalece sobre sugestão da loja",
    );
    await titulo("criar_receita", "ZERO", 0);
    assert.deepEqual(await datas("contas_receber", "ZERO"), Array(3).fill("2026-12-02"));
    await assert.rejects(db.query("select prazo_padrao_loja_392($1)", [id(11)]), /Loja sem acesso/);
    await db.exec("reset role"); // Motor privado invocado pelo proprietário, mantendo o ator financeiro.
    assert.equal(
      String(await scalar("select vencimento_pedido_227($1,2)::text", [id(40)])),
      "2026-12-09",
    );
    await db.exec(`update pedidos set forma_pagamento_id='${id(80)}' where id='${id(40)}'`);
    assert.equal(
      String(await scalar("select vencimento_pedido_227($1,2)::text", [id(40)])),
      "2026-12-27",
      "Prazo explícito 20+5 prevalece",
    );
    await db.exec(`update loja_parametros set valor='10' where centro_id='${id(10)}'`);
    await login(6);
    await titulo("criar_receita", "NOVO");
    assert.deepEqual(await datas("contas_receber", "NOVO"), [
      "2026-12-02",
      "2026-12-12",
      "2026-12-22",
    ]);
    assert.deepEqual(
      await datas("contas_receber", "PADRAO"),
      ["2026-12-02", "2026-12-09", "2026-12-16"],
      "Títulos emitidos não são recalculados",
    );
    await login(1);
    assert.equal(
      await scalar("select prazo_padrao_loja_392($1)", [id(11)]),
      30,
      "Sem sobreposição usa padrão global",
    );
    await sudo();
    await db.exec(`update loja_parametros set valor='INVALIDO' where centro_id='${id(10)}'`);
    await login(6);
    await assert.rejects(
      db.query("select prazo_padrao_loja_392($1)", [id(10)]),
      /Prazo padrão inválido/,
    );
    await titulo("criar_receita", "MANUAL", 7); // Explícito não depende de um padrão incorreto.
    await sudo();
    await db.exec(`update loja_parametros set valor='10.0' where centro_id='${id(10)}'`);
    await login(6);
    assert.equal(
      await scalar("select prazo_padrao_loja_392($1)", [id(10)]),
      10,
      "Inteiro decimal também é aceito pelo motor",
    );
    await login(2);
    await assert.rejects(titulo("criar_receita", "SEM-PAPEL", 7), /Sem permiss/);
    await sudo();
    await db.exec("begin read only");
    const diagnostico = (
      await db.query(fs.readFileSync("scripts/sql/diagnostico-configuracoes-apos-392.sql", "utf8"))
    ).rows[0].diagnostico;
    await db.exec("commit");
    assert(diagnostico.prazo_padrao.helper_instalado);
    assert.equal(diagnostico.prazo_padrao.motores.length, 3);
    assert(diagnostico.prazo_padrao.motores.every((x) => x.padrao_ativo));
    assert.deepEqual(diagnostico.parametros_fora_dessa_tela, []);
    const arquivos = [
      "db/fase391_permissao_pagamento_comissoes.sql",
      "db/fase392_prazo_padrao_operacional.sql",
    ].map((p) => fs.readFileSync(p, "utf8").replace(/^(?:begin|commit);\s*$/gim, ""));
    assert.equal(
      fs.readFileSync("scripts/sql/ativar-comissoes-e-prazo-padrao.sql", "utf8"),
      "-- Executar integralmente após as fases386 a390. Retorna diagnóstico ao final.\nbegin;\n" +
        arquivos.join("\n") +
        "\ncommit;\n" +
        fs.readFileSync("scripts/sql/diagnostico-configuracoes-apos-392.sql", "utf8"),
    );
    await db.exec("set role anon");
    await assert.rejects(
      db.query("select prazo_padrao_loja_392($1)", [id(10)]),
      /permission denied/,
    );
    console.log(
      "OK392: padrão por loja/global, receita e despesa reais, omissão/NULL, intervalo explícito e zero, aprovação, forma prevalece, centavos, títulos preservados, loja/papel e anon.",
    );
  } finally {
    await db.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
