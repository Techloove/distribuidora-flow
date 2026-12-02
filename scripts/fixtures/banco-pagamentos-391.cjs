// Contratos e motores reais de pagamento em PGlite descartável.
const criar = require("./regras-configuraveis-386.cjs"),
  fs = require("node:fs"),
  assert = require("node:assert/strict");
module.exports = async () => {
  const ctx = await criar();
  const { db, id, login, sudo } = ctx;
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
    return { ...ctx, scalar, load, definicoes };
  } catch (e) {
    await db.close();
    throw e;
  }
};
