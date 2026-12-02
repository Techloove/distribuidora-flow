// Regressão em PGlite isolado, sem conexão com produção.
const criar = require("./fixtures/regras-configuraveis-386.cjs");
const fs = require("node:fs");
const assert = require("node:assert/strict");
(async () => {
  const { db, id, login, sudo } = await criar();
  try {
    await db.exec(`alter table pedidos add column ciclo_reabertura_289 int default 0;alter table contas_receber add column ciclo_pedido_289 int default 0;alter table pedido_itens add column custo_unitario_base numeric;
 create view contas_receber_efetivas_internas_299 as select * from contas_receber;
 create function parametros_da_loja_243(uuid) returns setof parametros language sql stable as $$select * from parametros$$;
 create function vencimento_util(date) returns date language sql stable as $$select $1$$;
 create function margem_inadequada_215(uuid) returns boolean language sql stable as $$select false$$;
 create function produto_categoria_loja_246(uuid,uuid) returns boolean language sql stable as $$select true$$;
 insert into parametros(chave,valor) values('aprovacao_limite_credito','true'),('aprovacao_titulos_vencidos','true'),('desconto_maximo','0'),('margem_minima','10');
 insert into produtos values('${id(60)}','PRODUTO TESTE',100,100,10);
 insert into pedido_itens(id,pedido_id,produto_id,quantidade,preco_unitario,desconto_percentual) values('${id(61)}','${id(40)}','${id(60)}',1,105,2);
 insert into loja_produtos values('${id(10)}','${id(60)}',true,1);
 insert into contas_receber(cliente_id,valor,valor_pago,status,vencimento) values('${id(30)}',50,0,'aberto',current_date-10);
 create function recalcular_pedido(uuid) returns void language plpgsql as $$begin return;end$$;
 create function criar_pedido_rascunho(uuid,uuid,uuid,uuid,date,text,uuid,date) returns pedidos language plpgsql security definer set search_path=public as $$begin return null;end$$;
 create function criar_orcamento_base_240(uuid,uuid,uuid,uuid,date,text,uuid,date) returns pedidos language plpgsql security definer set search_path=public as $$begin return null;end$$;
 create function adicionar_item_pedido(uuid,uuid,numeric,numeric,numeric) returns pedido_itens language plpgsql security definer set search_path=public as $$begin return null;end$$;
 create function atualizar_item_pedido(uuid,numeric,numeric,numeric) returns pedido_itens language plpgsql security definer set search_path=public as $$begin return null;end$$;
 create function remover_item_pedido(uuid) returns void language plpgsql security definer set search_path=public as $$begin return;end$$;
 create function confirmar_pedido(_pedido_id uuid) returns pedidos language plpgsql security definer set search_path=public as $$declare p pedidos;begin
 if escopo_representante() and not documento_na_minha_carteira('pedidos',_pedido_id) then raise exception 'Fora da carteira';end if;
 select * into p from pedidos where id=_pedido_id for update;
 perform public.recalcular_pedido(_pedido_id);
 if exists(select 1 from jsonb_array_elements(validar_pedido(_pedido_id))v where v->>'nivel'='bloqueio') then raise exception 'Requer aprovação';end if;
 update pedidos set status='confirmado' where id=_pedido_id returning * into p;return p;end$$;
 create function contexto_aprovacao_orcamento_241(uuid) returns boolean language sql stable as $$select false$$;
 create function alertas_estoque_pedido_332(uuid) returns table(insuficiente boolean) language sql stable as $$select false$$;
 create function decidir_orcamento_236(_pedido uuid,_acao text,_motivo text) returns pedidos language plpgsql security definer set search_path=public as $$declare validacoes jsonb;begin validacoes:=public.validar_pedido(_pedido);return null;end$$;
 `);
    await db.exec(fs.readFileSync("scripts/fixtures/validar-pedido-instalado-386.sql", "utf8"));
    await db.exec(fs.readFileSync("db/fase387_alcance_carteiras_configuravel.sql", "utf8"));
    const migration = fs.readFileSync("db/fase389_liberacoes_comerciais.sql", "utf8");
    await db.exec(migration);
    await db.exec(migration);
    const validar = async () => (await db.query("select validar_pedido($1) v", [id(40)])).rows[0].v;
    let anterior = {};
    const conceder = async (excecoes) => {
      await login(1);
      await db.query("select admin_salvar_permissoes_usuario_386($1,$2,$3)", [
        id(2),
        JSON.stringify(excecoes),
        JSON.stringify(anterior),
      ]);
      anterior = excecoes;
      await login(2);
    };
    await login(2);
    let v = await validar();
    assert.ok(v.some((x) => x.mensagem.startsWith("Limite de crédito") && x.nivel === "bloqueio"));
    assert.ok(v.some((x) => x.mensagem.includes("títulos vencidos") && x.nivel === "bloqueio"));
    await conceder({ pedidos_dispensar_limite: true });
    v = await validar();
    assert.ok(v.some((x) => x.permissao === "pedidos_dispensar_limite" && x.dispensado));
    assert.ok(v.some((x) => x.mensagem.includes("títulos vencidos") && x.nivel === "bloqueio"));
    await assert.rejects(db.query("select confirmar_pedido($1)", [id(40)]), /aprovação/);
    await conceder({
      pedidos_dispensar_limite: true,
      pedidos_dispensar_vencidos: true,
      pedidos_dispensar_desconto: true,
      pedidos_dispensar_margem: true,
    });
    v = await validar();
    assert.ok(v.every((x) => x.nivel !== "bloqueio"));
    assert.ok(v.filter((x) => x.dispensado).length >= 4);
    await db.query("select confirmar_pedido($1)", [id(40)]);
    await sudo();
    assert.equal(
      (
        await db.query(
          "select count(*)::int n from auditoria where acao='venda_com_liberacao_especifica_389'",
        )
      ).rows[0].n,
      1,
    );
    await db.exec("update clientes set limite_credito=0");
    await conceder({ pedidos_sem_limite: false });
    v = await validar();
    assert.ok(v.some((x) => x.codigo === "sem_limite_cadastrado" && x.nivel === "bloqueio"));
    await conceder({});
    v = await validar();
    assert.ok(
      !v.some((x) => x.codigo === "sem_limite_cadastrado"),
      "Herdar preserva a venda sem limite dos cadastros legados",
    );
    await sudo();
    await db.exec(
      "update loja_produtos set disponivel=false;update clientes set status='bloqueado'",
    );
    await conceder({
      pedidos_dispensar_limite: true,
      pedidos_dispensar_vencidos: true,
      pedidos_dispensar_desconto: true,
      pedidos_dispensar_margem: true,
    });
    v = await validar();
    assert.ok(
      v.some((x) => x.mensagem === "Cliente bloqueado no cadastro" && x.nivel === "bloqueio"),
    );
    assert.ok(
      v.some(
        (x) =>
          x.mensagem === "Pedido contém produto indisponível nesta loja" && x.nivel === "bloqueio",
      ),
    );
    await conceder({ pedidos_confirmar: false });
    await assert.rejects(db.query("select confirmar_pedido($1)", [id(40)]), /Operação bloqueada/);
    await sudo();
    // Executa o pacote exato entregue, inclusive reaplicação sem recriar concessões removidas.
    await db.exec(
      fs.readFileSync("scripts/sql/instalar-regras-e-liberacoes-configuraveis.sql", "utf8"),
    );
    await db.exec(
      fs.readFileSync("scripts/sql/instalar-regras-e-liberacoes-configuraveis.sql", "utf8"),
    );
    await login(2);
    assert.equal((await db.query("select pode_rotina('pedidos_confirmar') p")).rows[0].p, false);
    console.log(
      "OK: pacote transacional reaplicável; motor instalado real, limite e atrasados independentes, margem/desconto dispensados com avisos, ausência de limite configurável, revogação imediata, auditoria e bloqueios desconhecidos/cliente/catalogo preservados.",
    );
  } finally {
    await db.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
