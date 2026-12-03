const assert = require("node:assert/strict");
module.exports = async ({ db, id, readSql, load }) => {
  await db.exec(`select set_config('request.jwt.claim.role','service_role',false);
 create function cnab_validar_ator(uuid,uuid) returns void language plpgsql as $$begin if not ator_financeiro_pode_acessar_centro($1,$2) then raise exception 'ator';end if;end$$;
 create table sicredi_boleto_alteracoes(id uuid primary key,boleto_id uuid,centro_id uuid,vencimento_anterior date,vencimento_novo date,canal text,estado text,updated_at timestamptz,created_at timestamptz default now());
 alter table boletos add column vencimento_solicitacao_id uuid,add column vencimento_solicitado date;
 `);
  await load("fase205_sicredi_alteracao_vencimento.sql", "sicredi_finalizar_vencimento");
  const schema292 = readSql("fase292_sicredi_desconto_abatimento.sql");
  await db.exec(schema292.slice(0, schema292.indexOf("-- Instruções concorrentes")) + "commit;");
  await load("fase364_sicredi_hibrido.sql", "sicredi_finalizar_condicoes_292");
  const migration = readSql("fase397_sicredi_confirmacao_pendente.sql");
  await db.exec(migration);
  await db.exec(migration);
  const b = id(9000),
    t = id(9001),
    request = id(9002),
    line = "74891121150039736789903123451001187340000000050";
  await db.exec(`insert into contas_receber(id,centro_id,status,valor,vencimento,documento,parcela,conta_financeira_id) values('${t}','${id(10)}','aberto',100,'2026-11-30','PED-109',2,'${id(20)}');
 insert into boletos(id,conta_receber_id,centro_id,banco,canal,ambiente,status,nosso_numero,valor,vencimento,linha_digitavel,cooperativa,posto,codigo_beneficiario)
 select '${b}','${t}','${id(10)}','sicredi','api','producao','registrado', '600001704',100,'2026-11-30','${line}',cooperativa,posto,codigo_beneficiario from sicredi_config;
 `);
  const expected = {
    nominal: 100,
    abatimento: 5,
    tipoDesconto: "SEM_DESCONTO",
    descontos: [],
    vencimento: "2026-11-30",
    situacao: "EM CARTEIRA",
  };
  await db.query(
    `insert into sicredi_condicoes_historico_292(id,boleto_id,centro_id,usuario_id,chave,tipo,motivo,anterior,esperado,estado) values($1,$2,$3,$4,$1,'abatimento','Negociação teste', $5,$5,'enviado')`,
    [request, b, id(10), id(1), expected],
  );
  await db.query("update boletos set condicoes_pendente_292=$1 where id=$2", [request, b]);
  assert(
    (
      await db.query(
        "select proxima_consulta<=now() ok from sicredi_auto_fila_247 where boleto_id=$1",
        [b],
      )
    ).rows[0].ok,
  );
  const count = async () =>
    Number((await db.query("select count(*) n from movimentos_financeiros")).rows[0].n);
  const before = await count();
  const reserve = async () => {
    await db.exec("update sicredi_auto_config_247 set bloqueado_ate=null");
    await db.query("update sicredi_auto_fila_247 set proxima_consulta=now() where boleto_id=$1", [
      b,
    ]);
    const cfg = (await db.query("select segredo from sicredi_auto_config_247")).rows[0];
    const r = (await db.query("select sicredi_auto_reservar_247($1) r", [cfg.segredo])).rows[0].r;
    assert.equal(r.itens[0].id, b);
    assert.equal(r.itens[0].pendencias_397, true);
    assert.equal(r.itens[0].linha_digitavel, line);
    return r;
  };
  const finish = (r, condicoes, nn = "600001704") =>
    db.query("select sicredi_auto_finalizar_247($1,$2,'pendente',$3) r", [
      r.lease,
      b,
      { confirmacao_397: { nosso_numero: nn, linha_digitavel: line, condicoes } },
    ]);
  let r = await reserve();
  await finish(r, { ...expected, abatimento: 0 });
  assert.equal(
    (await db.query("select condicoes_pendente_292 from boletos where id=$1", [b])).rows[0]
      .condicoes_pendente_292,
    request,
  );
  r = await reserve();
  await finish(r, expected, "outro");
  assert.equal(
    (await db.query("select erro from sicredi_auto_fila_247 where boleto_id=$1", [b])).rows[0].erro,
    "CONFERENCIA_INSTRUCAO",
  );
  r = await reserve();
  await finish(r, expected);
  assert.equal(
    (await db.query("select condicoes_pendente_292 from boletos where id=$1", [b])).rows[0]
      .condicoes_pendente_292,
    null,
  );
  assert.equal(
    (await db.query("select estado from sicredi_condicoes_historico_292 where id=$1", [request]))
      .rows[0].estado,
    "confirmado",
  );
  assert.equal(
    (
      await db.query(
        "select instrucao_consulta_397->>'resultado' r from sicredi_auto_fila_247 where boleto_id=$1",
        [b],
      )
    ).rows[0].r,
    "instrucao_confirmada",
  );
  assert.equal(await count(), before);
  await assert.rejects(() => finish(r, expected), /expirada/);
  const vr = id(9003);
  await db.query(
    "insert into sicredi_boleto_alteracoes(id,boleto_id,centro_id,vencimento_anterior,vencimento_novo,canal,estado,updated_at) values($1,$2,$3,'2026-11-30','2026-12-27','api','enviado',now())",
    [vr, b, id(10)],
  );
  await db.query(
    "update boletos set vencimento_solicitacao_id=$1,vencimento_solicitado='2026-12-27' where id=$2",
    [vr, b],
  );
  r = await reserve();
  await finish(r, { ...expected, vencimento: "2026-12-27" });
  assert.equal(
    (await db.query("select estado from sicredi_boleto_alteracoes where id=$1", [vr])).rows[0]
      .estado,
    "confirmado",
  );
  assert.equal(
    (await db.query("select vencimento::text from contas_receber where id=$1", [t])).rows[0]
      .vencimento,
    "2026-12-27",
  );
  assert.equal(
    (
      await db.query(
        "select count(*) n from auditoria where registro_id=$1 and acao='retorno_vencimento_sicredi'",
        [b],
      )
    ).rows[0].n,
    1,
  );
  assert.equal(await count(), before);
  await db.exec("begin read only");
  const diag = (
    await db.query(
      require("node:fs").readFileSync(
        "scripts/sql/diagnostico-sicredi-pendente-600001704.sql",
        "utf8",
      ),
    )
  ).rows[0].diagnostico;
  assert.equal(diag.boletos[0].nosso_numero, "600001704");
  assert.equal(diag.condicoes[0].estado, "confirmado");
  await db.exec("rollback");
  console.log(
    "OK397: confirmação automática exata de condições e vencimento; identidade, lease, divergência e financeiro preservados.",
  );
};
