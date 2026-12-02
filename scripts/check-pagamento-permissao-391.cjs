// PGlite isolado: valida precedência real com motores de pagamento, sem integração bancária.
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
  insert into role_menus values('financeiro','/comissoes');
  insert into permissoes(codigo,nome,grupo,modulo) values('comissao_proporcional_operar','Proporcional','Comissões','/comissoes');insert into role_permissoes values('financeiro','comissao_proporcional_operar');
  create table comissoes(id uuid primary key default gen_random_uuid(),pedido_id uuid,representante_id uuid,centro_id uuid,valor numeric,status text,created_at timestamptz default now());
  create table contas_pagar(id uuid primary key default gen_random_uuid(),fornecedor_id uuid,documento text,parcela int,valor numeric,valor_pago numeric default 0,vencimento date,data_emissao date,status text,centro_id uuid,categoria_id uuid,forma_pagamento_id uuid,conta_financeira_id uuid,descricao text,observacao text);
  create table contas_financeiras(id uuid primary key,centro_id uuid);
  create table comissao_pagamentos(id uuid primary key default gen_random_uuid(),representante_id uuid,centro_id uuid,competencia text,periodo_inicio date,periodo_fim date,quantidade int,valor_total numeric,conta_pagar_id uuid,vencimento date,observacao text,created_by uuid,status text default 'gerado');
  create table comissao_pagamento_itens(pagamento_id uuid,comissao_id uuid,valor numeric);
  create table comissao_parcelas(id uuid primary key default gen_random_uuid(),comissao_id uuid,conta_pagar_id uuid,valor numeric,chave uuid);
  create function comissao_disponivel_217(uuid) returns numeric language sql as $$select 5::numeric$$;
  insert into comissoes(id,pedido_id,representante_id,centro_id,valor,status) values('${id(90)}','${id(40)}','${id(12)}','${id(10)}',5,'liberada'),('${id(91)}','${id(42)}','${id(14)}','${id(11)}',5,'liberada');
  grant select,update,delete on all tables in schema public to authenticated;`);
    const definicoes = JSON.parse(
      fs.readFileSync("scripts/fixtures/comissoes-retomada-motores-302.json", "utf8"),
    );
    await db.exec(definicoes.find((s) => s.includes("FUNCTION public.pagar_comissoes(")));
    await load("db/fase45_comissoes_relatorio_vendas.sql", "cancelar_pagamento_comissao");
    await load("db/fase217_comissao_proporcional.sql", "agendar_comissao_217");
    await load("db/fase217_comissao_proporcional.sql", "estornar_comissao_217");
    await db.exec(
      "revoke all on function pagar_comissoes(uuid,uuid[],date,uuid,uuid,uuid,text),cancelar_pagamento_comissao(uuid,text),agendar_comissao_217(uuid,numeric,date,uuid),estornar_comissao_217(uuid,text) from public,anon;grant execute on function pagar_comissoes(uuid,uuid[],date,uuid,uuid,uuid,text),cancelar_pagamento_comissao(uuid,text),agendar_comissao_217(uuid,numeric,date,uuid),estornar_comissao_217(uuid,text) to authenticated",
    );
    const pagar = (c = 90) =>
      scalar("select pagar_comissoes($1,$2,current_date)", [id(c === 90 ? 12 : 14), [id(c)]]);
    await login(6);
    await assert.rejects(pagar(), /min\(uuid\)/, "Reproduz agregado UUID inválido do motor legado");
    await sudo();
    const sql = fs.readFileSync("db/fase391_permissao_pagamento_comissoes.sql", "utf8");
    await db.exec(sql);
    await db.exec(sql);
    await login(6);
    assert.equal(await scalar("select pode_rotina('comissoes_pagar')"), true);
    await assert.rejects(pagar(91), /sem acesso ao centro/);
    const lote = await pagar();
    assert.equal(await scalar("select status from comissoes where id=$1", [id(90)]), "paga");
    assert.equal(Number(await scalar("select sum(valor) from contas_pagar")), 5);
    await db.exec("reset role");
    await db.query(
      "update contas_pagar set valor_pago=1 where id=(select conta_pagar_id from comissao_pagamentos where id=$1)",
      [lote],
    );
    await login(6);
    await assert.rejects(
      db.query("select cancelar_pagamento_comissao($1,$2)", [lote, "teste"]),
      /possui baixa/,
      "Baixa financeira continua exigindo estorno próprio",
    );
    await db.exec("reset role");
    await db.query(
      "update contas_pagar set valor_pago=0 where id=(select conta_pagar_id from comissao_pagamentos where id=$1)",
      [lote],
    );
    await login(1);
    await db.query("select admin_salvar_permissoes_usuario_386($1,$2,$3)", [
      id(6),
      '{"comissoes_pagar":false}',
      "{}",
    ]);
    await login(6);
    await assert.rejects(
      db.query("update comissoes set status='liberada' where id=$1", [id(90)]),
      /não liberados/,
      "Status direto não contorna permissão",
    );
    await assert.rejects(
      db.query(
        "update contas_pagar set valor_pago=1 where id=(select conta_pagar_id from comissao_pagamentos where id=$1)",
        [lote],
      ),
      /não liberados/,
      "Baixa direta do título vinculado também exige permissão",
    );
    await assert.rejects(
      db.query("delete from comissao_pagamentos where id=$1", [lote]),
      /não liberados/,
    );
    await assert.rejects(
      db.query("select cancelar_pagamento_comissao($1,$2)", [lote, "teste"]),
      /não liberados/,
    );
    await assert.rejects(
      db.query("select agendar_comissao_217($1,1,current_date,$2)", [id(90), id(95)]),
      /não liberados/,
    );
    await assert.rejects(
      db.query("select estornar_comissao_217($1,$2)", [id(95), "teste"]),
      /não liberados/,
    );
    await login(1);
    await db.query("select admin_salvar_permissoes_usuario_386($1,$2,$3)", [
      id(6),
      "{}",
      '{"comissoes_pagar":false}',
    ]);
    await login(6);
    await db.query("select cancelar_pagamento_comissao($1,$2)", [lote, "teste"]);
    assert.equal(await scalar("select status from comissoes where id=$1", [id(90)]), "liberada");
    await sudo();
    await db.exec(
      `insert into comissao_pagamentos(id,centro_id) values('${id(97)}','${id(11)}');delete from role_permissoes where role='financeiro' and permissao='comissoes_pagar'`,
    );
    // Simula reinstalação posterior do motor legado, sem marcador de código.
    await db.exec(definicoes.find((s) => s.includes("FUNCTION public.pagar_comissoes(")));
    await db.exec(sql); // O registro privado evita restaurar a concessão removida.
    await login(6);
    assert.equal(await scalar("select pode_rotina('comissoes_pagar')"), false);
    await login(1);
    await db.query("select admin_salvar_permissoes_usuario_386($1,$2,$3)", [
      id(6),
      '{"comissoes_pagar":true}',
      "{}",
    ]);
    await login(6);
    await assert.rejects(
      db.query("select cancelar_pagamento_comissao($1,$2)", [id(97), "teste"]),
      /loja sem acesso/,
    );
    await sudo();
    await db.exec(
      `insert into contas_pagar(id,centro_id,status,valor) values('${id(99)}','${id(11)}','aberto',1);insert into comissao_pagamentos(id,centro_id,conta_pagar_id) values('${id(96)}','${id(10)}','${id(99)}');`,
    );
    await login(6);
    await assert.rejects(
      db.query("select cancelar_pagamento_comissao($1,$2)", [id(96), "teste"]),
      /Conta vinculada de loja incompatível/,
    );
    const p = await scalar("select agendar_comissao_217($1,1,current_date,$2)", [id(90), id(98)]);
    await db.query("select estornar_comissao_217($1,$2)", [p, "teste"]);
    await login(1);
    await db.query("select admin_salvar_permissoes_usuario_386($1,$2,$3)", [
      id(2),
      '{"comissoes_pagar":true}',
      "{}",
    ]);
    await sudo();
    await db.exec(`insert into role_menus values('representante','/comissoes')`);
    await login(2);
    await assert.rejects(pagar(), /não liberados/, "Permissão não substitui papel financeiro");
    await sudo();
    await db.exec("set role anon");
    await assert.rejects(pagar(), /permission denied/);
    console.log(
      "OK391: agregado UUID corrigido, pagamento/estorno reais, proporcional protegido, financeiro preservado, grupo/usuário, revogação persistente, loja e papel obrigatórios; anon negado.",
    );
  } finally {
    await db.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
