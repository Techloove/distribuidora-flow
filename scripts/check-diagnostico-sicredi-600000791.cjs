// PGlite: diagnóstico somente leitura; tarifa não é recebimento nem prova de liquidação.
const { PGlite } = require("@electric-sql/pglite"),
  fs = require("node:fs"),
  assert = require("node:assert/strict");
(async () => {
  const db = new PGlite();
  try {
    await db.exec(`create table boletos(id uuid,centro_id uuid,conta_receber_id uuid,banco text,nosso_numero text,documento text,parcela int,canal text,ambiente text,status text,valor numeric,vencimento date,data_liquidacao date,valor_liquidado numeric,erro text,retorno jsonb,sicredi_liquidacao_api jsonb);
 create table contas_receber(id uuid,pedido_id uuid,documento text,parcela int,valor numeric,valor_pago numeric,juros numeric,multa numeric,desconto numeric,acrescimo numeric,status text);
 create table sicredi_tarifas_api_280(boleto_id uuid,data_lancamento date,tarifa_total numeric,outros_debitos int,debitos jsonb,consultado_em timestamptz);
 create table movimentos_financeiros(id uuid,tipo text,origem text,valor numeric,data date,status text,conta_receber_id uuid);
 create table sicredi_tarifas_financeiro_282(boleto_id uuid,data_lancamento date,estado text,valor_lancado numeric,movimento_id uuid);
 create table sicredi_auto_fila_247(boleto_id uuid,ultima_consulta timestamptz,resultado text,erro text,proxima_consulta timestamptz);
 create table auditoria(created_at timestamptz,acao text,tabela text,registro_id uuid,detalhe jsonb);
 insert into boletos(id,banco,nosso_numero,conta_receber_id,documento,parcela,canal,ambiente,status,valor,retorno) values('00000000-0000-4000-8000-000000000001','sicredi','600000791','00000000-0000-4000-8000-000000000002','PED-43',1,'api','producao','registrado',1358.93,'{}');
 insert into contas_receber values('00000000-0000-4000-8000-000000000002',null,'PED-43',1,1358.93,0,0,0,0,0,'aberto');
 insert into sicredi_tarifas_api_280 select id,'2026-12-02',1.63,0,'[{"descricao":"TARIFA ENTRADA/LIQUIDACAO","valor":1.63}]',now() from boletos;
 insert into movimentos_financeiros values('00000000-0000-4000-8000-000000000003','saida','tarifa_boleto',1.63,'2026-12-02','ativo',null);
 insert into sicredi_tarifas_financeiro_282 select id,'2026-12-02','contabilizado',1.63,'00000000-0000-4000-8000-000000000003' from boletos;`);
    const sql = fs.readFileSync("scripts/sql/diagnostico-sicredi-boleto-600000791.sql", "utf8");
    const consultar = async () => {
      await db.exec("begin read only");
      const d = (await db.query(sql)).rows[0].diagnostico;
      await db.exec("commit");
      return d;
    };
    let d = await consultar();
    assert.equal(d.encontrados, 1);
    assert.equal(d.boletos[0].tem_dados_liquidacao_salvos, false);
    assert.equal(d.boletos[0].comparacao, null);
    assert.equal(d.movimentos_do_titulo.length, 0);
    assert.equal(d.tarifas_contabilizadas[0].tipo_movimento, "saida");
    await db.exec(
      `update boletos set retorno='{"situacao":"LIQUIDADO COMPE","dadosLiquidacao":{"valor":1357.30,"data":"2026-12-02"}}'`,
    );
    d = await consultar();
    assert.equal(d.boletos[0].comparacao.diferenca_recebido_menos_nominal, -1.63);
    assert.equal(d.boletos[0].comparacao.esperado_nominal_mais_encargos_menos_descontos, 1358.93);
    await db.exec(
      `update boletos set retorno='{"situacao":"LIQUIDADO","dadosLiquidacao":{"valor":1370.93,"juros":12,"data":"2026-12-02"}}'`,
    );
    d = await consultar();
    assert.equal(d.boletos[0].comparacao.esperado_nominal_mais_encargos_menos_descontos, 1370.93);
    await db.exec(
      `update boletos set retorno='{"dadosLiquidacao":{"valor":"invalido","juros":"NaN"}}'`,
    );
    d = await consultar();
    assert.equal(d.boletos[0].comparacao.recebido_retornado, null);
    assert.equal(d.boletos[0].comparacao.esperado_nominal_mais_encargos_menos_descontos, null);
    assert.equal((await db.query("select status from boletos")).rows[0].status, "registrado");
    assert.equal(
      Number((await db.query("select valor_pago from contas_receber")).rows[0].valor_pago),
      0,
    );
    await db.exec(`update contas_receber set pedido_id='00000000-0000-4000-8000-000000000043';
      insert into contas_receber(id,pedido_id,documento,parcela,valor,valor_pago,status) values
      ('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000043','PED-43',1,4076.80,0,'cancelado'),
      ('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000043','PED-43',2,1358.93,0,'aberto'),
      ('00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000043','PED-43',3,1358.94,0,'aberto');
      insert into boletos(id,conta_receber_id,banco,nosso_numero,valor,status) values
      ('00000000-0000-4000-8000-000000000020','00000000-0000-4000-8000-000000000010','sicredi','antigo',4076.80,'baixado'),
      ('00000000-0000-4000-8000-000000000021','00000000-0000-4000-8000-000000000011','sicredi','parcela2',1358.93,'registrado'),
      ('00000000-0000-4000-8000-000000000022','00000000-0000-4000-8000-000000000012','sicredi','parcela3',1358.94,'registrado');`);
    d = await consultar();
    assert.equal(d.encontrados, 1);
    assert.equal(d.ciclos_do_pedido.length, 4);
    assert.equal(d.ciclos_do_pedido.filter((c) => c.boleto_investigado).length, 1);
    assert.equal(d.ciclos_do_pedido.find((c) => c.boleto_investigado).valor_titulo, 1358.93);
    assert.equal(
      d.ciclos_do_pedido.find((c) => c.nosso_numero === "antigo").status_titulo,
      "cancelado",
    );
    console.log(
      "OK: diagnóstico em transação somente leitura, tarifa separada de recebimento, retorno ausente e valores incompletos sem inventar liquidação.",
    );
  } finally {
    await db.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
