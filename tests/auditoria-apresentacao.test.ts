import { expect, test } from "bun:test";
import {
  acaoAuditoria,
  campoTecnicoAuditoria,
  chaveReferenciaAuditoria,
  detalhesAuditoria,
  moduloAuditoria,
  nomeReferenciaAuditoria,
  referenciasEventoAuditoria,
  rotuloAuditoria,
  textoValorAuditoria,
  tipoAuditoria,
  type EventoAuditoria,
} from "../src/lib/auditoria-apresentacao";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const evento = (detalhe: unknown, tabela = "pedidos"): EventoAuditoria => ({
  id: id(1),
  tabela,
  acao: "update_campos",
  created_at: "2026-12-02T12:00:00Z",
  user_id: id(2),
  registro_id: id(3),
  detalhe,
});

test("diferencia criação, alteração, exclusão e operações sem inventar confirmação", () => {
  expect(tipoAuditoria("insert_campos")).toBe("criacao");
  expect(tipoAuditoria("UPDATE_campos")).toBe("alteracao");
  expect(tipoAuditoria("delete")).toBe("exclusao");
  expect(tipoAuditoria("solicitar_condicoes_sicredi_292")).toBe("operacao");
  expect(acaoAuditoria("negociar_confirmado_381")).toBe("Preço de pedido confirmado negociado");
  expect(acaoAuditoria("solicitar_condicoes_sicredi_292")).toBe("Solicitar condições sicredi");
  expect(moduloAuditoria("contas_receber")).toBe("Contas a receber");
});
test("compara só campos diferentes, inclusive zero e falso; ignora ordem das chaves", () => {
  const d = detalhesAuditoria({
    antes: { valor: 0, ativo: false, dados: { a: 1, b: 2 }, nulo: null },
    depois: { valor: 10, ativo: true, dados: { b: 2, a: 1 }, nulo: null },
  });
  expect(d.alteracoes).toEqual([
    { campo: "valor", antes: 0, depois: 10 },
    { campo: "ativo", antes: false, depois: true },
  ]);
  expect(
    detalhesAuditoria({ antes: { ativo: false }, depois: { ativo: false } }).alteracoes,
  ).toHaveLength(0);
});
test("criação e exclusão não contam campos nulos como alterações", () => {
  expect(
    detalhesAuditoria({
      antes: { id: null, nome: null },
      depois: { id: id(4), nome: "Ana", obs: null },
    }).alteracoes.map((c) => c.campo),
  ).toEqual(["id", "nome"]);
  expect(detalhesAuditoria({ antes: { nome: "Ana", obs: null }, depois: {} }).alteracoes).toEqual([
    { campo: "nome", antes: "Ana", depois: undefined },
  ]);
  expect(campoTecnicoAuditoria("id")).toBe(true);
  expect(campoTecnicoAuditoria("cliente_id")).toBe(false);
});
test("interpreta formatos históricos sem transformar anterior isolado em exclusão", () => {
  expect(
    detalhesAuditoria({ anterior: { valor: 25 }, novo: { valor: 20 }, motivo: "Acordo" }),
  ).toEqual({
    alteracoes: [{ campo: "valor", antes: 25, depois: 20 }],
    informacoes: { motivo: "Acordo" },
  });
  expect(detalhesAuditoria({ anterior: "estoque", nova: "intermediacao" }).alteracoes).toEqual([
    { campo: "valor", antes: "estoque", depois: "intermediacao" },
  ]);
  expect(
    detalhesAuditoria({
      anterior: { vencimento: "2026-12-01" },
      esperado: { vencimento: "2026-12-05" },
    }).alteracoes,
  ).toHaveLength(0);
  const d = detalhesAuditoria({
    total_anterior: 30,
    total_novo: 25,
    parcelas_antes: [{ valor: 30 }],
    parcelas_depois: [{ valor: 25 }],
    motivo: "Negociação",
  });
  expect(d.alteracoes.map((c) => c.campo)).toEqual(["total", "parcelas"]);
  expect(d.informacoes).toEqual({ motivo: "Negociação" });
});
test("exibe valores em português sem alterar códigos, zeros ou datas de calendário", () => {
  expect(textoValorAuditoria(1250.5, "total_liquido")).toContain("1.250,50");
  expect(textoValorAuditoria(0, "valor_pago")).toContain("0,00");
  expect(textoValorAuditoria(5.5, "comissao_percentual")).toBe("5,5%");
  expect(textoValorAuditoria("0010", "codigo")).toBe("0010");
  expect(textoValorAuditoria(false, "ativo")).toBe("Não");
  expect(textoValorAuditoria("2026-12-02", "data_pedido")).toBe("02/12/2026");
  expect(textoValorAuditoria("2026-12-02T02:30:00Z", "faturado_em")).toContain("01/12/2026");
  expect(textoValorAuditoria("aguardando_aprovacao", "status")).toBe("Aguardando aprovação");
  expect(textoValorAuditoria(id(20), "cliente_id")).toBe("Registro vinculado não disponível");
  expect(rotuloAuditoria("created_by")).toBe("Criado por");
});
test("resolve só referências permitidas do evento e deduplica IDs nas duas versões", () => {
  const refs = referenciasEventoAuditoria(
    evento({
      antes: { cliente_id: id(4), centro_id: id(5), produto_id: id(6) },
      depois: { cliente_id: id(4), centro_id: id(7) },
      parcelas_antes: [{ pedido_id: id(8) }],
    }),
  );
  expect([...refs.get("clientes")!]).toEqual([id(4)]);
  expect([...refs.get("centros")!]).toEqual([id(5), id(7)]);
  expect([...refs.get("pedidos")!]).toEqual([id(3), id(8)]);
  expect([...refs.get("profiles")!]).toEqual([id(2)]);
  expect(chaveReferenciaAuditoria("id", id(4), "pg_authid")).toBe(null);
  expect(chaveReferenciaAuditoria("cliente_id", "texto inválido")).toBe(null);
  expect(
    nomeReferenciaAuditoria("clientes", { codigo: "197", razao_social: "Cliente Exemplo" }),
  ).toBe("197 · Cliente Exemplo");
  expect(nomeReferenciaAuditoria("pedidos", { numero: 188 })).toBe("Pedido 188");
});

test("arredondamento Sicredi mostra ação e ajuste monetário legíveis", () => {
  expect(acaoAuditoria("arredondamento_liquidacao_394")).toBe(
    "Arredondamento na liquidação Sicredi",
  );
  expect(rotuloAuditoria("ajuste_acrescimo")).toBe("Acréscimo de arredondamento");
  expect(textoValorAuditoria(0.01, "ajuste_acrescimo")).toMatch(/0,01/);
});

test("arredondamento Sicoob recebe a mesma apresentação legível", () => {
  expect(acaoAuditoria("arredondamento_sicoob_395")).toBe("Arredondamento na liquidação Sicoob");
});
