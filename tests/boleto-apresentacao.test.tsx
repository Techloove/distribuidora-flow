import { IndicadoresCartorio } from "../src/components/indicadores-cartorio";
import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { apresentacaoBoleto } from "../src/lib/boleto-apresentacao";
import { HistoricoBoleto } from "../src/components/historico-boleto";
import { cancelamentoBoletoPendente } from "../src/lib/boletos-lista";
const dia = "2026-11-12T15:00:00Z";
const anterior = { vencimento: "2026-11-15", abatimento: 0 };
const esperado = { vencimento: "2026-11-18", abatimento: 5 };
const op = {
  id: "op",
  tipo: "abatimento",
  estado: "confirmado",
  motivo: "Ajuste aprovado",
  created_at: dia,
  updated_at: dia,
  anterior,
  esperado,
};
const equivalente = (banco: string) =>
  banco === "sicoob"
    ? {
        banco,
        retorno: { abatimento: 5 },
        operacoes_sicoob: [op, { ...op, id: "v", tipo: "vencimento" }],
      }
    : {
        banco,
        condicoes_sicredi_292: { abatimento: 5 },
        abatimentos_confirmados: [op],
        alteracoes_vencimento: [
          {
            ...op,
            id: "v",
            vencimento_anterior: anterior.vencimento,
            vencimento_novo: esperado.vencimento,
          },
        ],
      };
for (const banco of ["sicredi", "sicoob"]) {
  test(`${banco}: mesmo contrato para abatimento, vencimento, motivo e histórico`, () => {
    const a = apresentacaoBoleto(equivalente(banco));
    expect(a.abatimento).toBe(5);
    expect(a.alteracoes[0]).toMatchObject({ anterior: "2026-11-15", novo: "2026-11-18" });
    expect(a.historicoAbatimento?.motivo).toBe("Ajuste aprovado");
    const html = renderToStaticMarkup(<HistoricoBoleto eventos={a.eventos} banco={a.nome} />);
    expect(html).toContain("Confirmada");
    expect(html).toContain("15/11/2026");
    expect(html).toContain("18/11/2026");
    expect(html).toContain("Ajuste aprovado");
  });
  test(`${banco}: solicitação não confirmada nunca colore vencimento como alterado`, () => {
    const b = equivalente(banco);
    const pendente =
      banco === "sicoob"
        ? {
            ...b,
            retorno: { abatimento: 0 },
            operacoes_sicoob: [{ ...op, tipo: "vencimento", estado: "incerto" }],
          }
        : {
            ...b,
            condicoes_sicredi_292: { abatimento: 0 },
            alteracoes_vencimento: [
              {
                ...op,
                estado: "enviado",
                vencimento_anterior: anterior.vencimento,
                vencimento_novo: esperado.vencimento,
              },
            ],
            abatimentos_confirmados: [],
          };
    const a = apresentacaoBoleto(pendente);
    expect(a.abatimento).toBe(0);
    expect(a.alteracoes).toEqual([]);
    const html = renderToStaticMarkup(<HistoricoBoleto eventos={a.eventos} banco={a.nome} />);
    expect(html).toContain("não representa uma alteração confirmada");
    expect(html).not.toContain("Confirmada em");
  });
  test(`${banco}: cancelar abatimento remove o destaque mas conserva o histórico`, () => {
    const b = equivalente(banco);
    const e = {
      ...op,
      esperado: { abatimento: 0 },
      tipo: banco === "sicredi" ? "cancelar_abatimento" : "abatimento",
    };
    const a = apresentacaoBoleto(
      banco === "sicoob"
        ? { ...b, retorno: { abatimento: 0 }, operacoes_sicoob: [e] }
        : { ...b, condicoes_sicredi_292: { abatimento: 0 }, abatimentos_confirmados: [e] },
    );
    expect(a.abatimento).toBe(0);
    expect(a.eventos.some((e) => e.titulo === "Cancelar abatimento")).toBe(true);
  });
}
test("Sicoob pendente de baixa usa o mesmo aviso de cancelamento sem encerrar o título", () => {
  const b = {
    banco: "sicoob",
    status: "registrado",
    sicoob_pendente_316: "op",
    operacoes_sicoob: [{ ...op, tipo: "baixar", estado: "incerto" }],
  };
  expect(cancelamentoBoletoPendente(b)).toBe(true);
  expect(cancelamentoBoletoPendente({ ...b, status: "baixado" })).toBe(false);
  expect(cancelamentoBoletoPendente({ ...b, sicoob_pendente_316: "outra" })).toBe(false);
});
test("banco desconhecido não herda dados Sicredi nem Sicoob por engano", () => {
  const a = apresentacaoBoleto({
    ...equivalente("sicoob"),
    banco: "outro",
    condicoes_sicredi_292: { abatimento: 99 },
  });
  expect(a.abatimento).toBe(0);
  expect(a.eventos).toEqual([]);
  expect(a.alteracoes).toEqual([]);
});

test("condições de um banco não são usadas na apresentação do outro", () => {
  expect(
    apresentacaoBoleto({ ...equivalente("sicoob"), condicoes_sicredi_292: { abatimento: 99 } })
      .abatimento,
  ).toBe(5);
  expect(
    apresentacaoBoleto({ ...equivalente("sicredi"), retorno: { abatimento: 99 } }).abatimento,
  ).toBe(5);
});

for (const banco of ["sicredi", "sicoob"]) {
  test(`${banco}: situação bancária de cartório respeita encerramento`, () => {
    for (const situacao of [
      "EM CARTORIO",
      "Em Cartório",
      "ENCAMINHADO AO CARTORIO",
      "PROTESTADO",
    ]) {
      expect(
        apresentacaoBoleto({
          banco,
          status: "registrado",
          retorno: { situacao, situacaoBoleto: situacao },
        }).emCartorio,
      ).toBe(true);
      for (const status of ["liquidado", "baixado", "cancelado"]) {
        expect(
          apresentacaoBoleto({ banco, status, retorno: { situacao, situacaoBoleto: situacao } })
            .emCartorio,
        ).toBe(false);
      }
    }
    for (const situacao of [
      "VENCIDO",
      "PROTESTO SOLICITADO",
      "NAO ENVIADO AO CARTORIO",
      "RETIRADO DO CARTORIO",
      "TARIFA DE PROTESTO",
    ]) {
      expect(
        apresentacaoBoleto({
          banco,
          status: "registrado",
          retorno: { situacao, situacaoBoleto: situacao },
        }).emCartorio,
      ).toBe(false);
    }
    expect(
      apresentacaoBoleto({
        banco,
        status: "registrado",
        retorno: { instrucao: "Protestar após 5 dias", tarifa: "TARIFA DE PROTESTO" },
      }).emCartorio,
    ).toBe(false);
  });
}

for (const banco of ["sicredi", "sicoob"]) {
  test(`${banco}: custas identificadas também indicam cartório em boleto aberto`, () => {
    const b = {
      banco,
      status: "registrado",
      data_emissao: "2026-10-29",
      retorno: { situacao: "EM CARTORIO", situacaoBoleto: "EM CARTORIO" },
    };
    const fonte = (descricao: string, dia = "2026-12-01", valor = 9.19) =>
      banco === "sicredi"
        ? { sicredi: [{ descricao, dia, valor }] }
        : {
            sicoob: [
              { descricao_bancaria_396: descricao, data_lancamento: dia, valor, estado: "lancado" },
            ],
          };
    expect(apresentacaoBoleto(b, fonte("Custas de Cartório")).dataCustasCartorio).toBe(
      "2026-12-01",
    );
    expect(apresentacaoBoleto(b, fonte("CUSTAS")).dataCustasCartorio).toBe("2026-12-01");
    for (const descricao of [
      "TARIFA DE PROTESTO",
      "TARIFA DE COBRANCA",
      "ESTORNO CUSTAS CARTORIO",
      "TARIFA SUSTACAO PROTESTO",
    ])
      expect(apresentacaoBoleto(b, fonte(descricao)).dataCustasCartorio).toBe("");
    expect(apresentacaoBoleto(b, fonte("CUSTAS", "2026-02-30")).dataCustasCartorio).toBe("");
    expect(apresentacaoBoleto(b, fonte("CUSTAS", "2026-10-28")).dataCustasCartorio).toBe("");
    expect(apresentacaoBoleto(b, fonte("CUSTAS", "2026-12-01", 0)).dataCustasCartorio).toBe("");
    expect(
      apresentacaoBoleto(
        { ...b, retorno: { situacao: "VENCIDO", situacaoBoleto: "VENCIDO" } },
        fonte("CUSTAS"),
      ).emCartorio,
    ).toBe(true);
    expect(
      apresentacaoBoleto({ ...b, status: "liquidado" }, fonte("CUSTAS")).dataCustasCartorio,
    ).toBe("");
    const deOutroBanco =
      banco === "sicredi"
        ? {
            sicoob: [
              { descricao_bancaria_396: "CUSTAS", data_lancamento: "2026-12-01", valor: 9.19 },
            ],
          }
        : { sicredi: [{ descricao: "CUSTAS", dia: "2026-12-01", valor: 9.19 }] };
    expect(apresentacaoBoleto(b, deOutroBanco).dataCustasCartorio).toBe("");
  });
}

for (const banco of ["sicredi", "sicoob"]) {
  test(`${banco}: regressão custas com retorno ainda vencido e encerramentos`, () => {
    const b = {
      banco,
      status: "registrado",
      nosso_numero: "600001720",
      data_emissao: "2026-11-17",
      retorno: { situacao: "VENCIDO", situacaoBoleto: "VENCIDO" },
    };
    const tarifas =
      banco === "sicredi"
        ? {
            sicredi: [
              { dia: "2026-12-07", descricao: "CUSTAS", valor: 9.19 },
              { dia: "2026-12-07", descricao: "TARIFA DE PROTESTO", valor: 8.17 },
            ],
          }
        : {
            sicoob: [
              {
                data_lancamento: "2026-12-07",
                descricao_bancaria_396: "CUSTAS DE CARTORIO",
                valor: 9.19,
                estado: "lancado",
              },
            ],
          };
    expect(apresentacaoBoleto(b, tarifas)).toMatchObject({
      emCartorio: true,
      origemCartorio: "custas",
      dataCustasCartorio: "2026-12-07",
    });
    for (const status of ["liquidado", "baixado", "cancelado", "erro"]) {
      expect(apresentacaoBoleto({ ...b, status }, tarifas).emCartorio).toBe(false);
    }
    for (const situacao of [
      "LIQUIDADO COMPE",
      "BAIXADO",
      "RETIRADO DO CARTORIO",
      "PROTESTO SUSTADO",
    ]) {
      expect(
        apresentacaoBoleto({ ...b, retorno: { situacao, situacaoBoleto: situacao } }, tarifas)
          .emCartorio,
      ).toBe(false);
    }
    expect(apresentacaoBoleto(b).emCartorio).toBe(false);
  });
}

for (const banco of ["sicredi", "sicoob"]) {
  test(`${banco}: cartório e sustação exibem suas próprias datas de referência`, () => {
    const b = {
      banco,
      status: "registrado",
      canal: "api",
      ambiente: "producao",
      nosso_numero: "600001720",
      data_emissao: "2026-11-17",
      retorno: { situacao: "VENCIDO", situacaoBoleto: "VENCIDO" },
    };
    const itens = [
      { dia: "2026-12-14", descricao: "CUSTAS", valor: 553.39 },
      { dia: "2026-12-07", descricao: "TARIFA DE PROTESTO", valor: 8.17 },
      { dia: "2026-12-07", descricao: "CUSTAS", valor: 9.19 },
      { dia: "2026-12-08", descricao: "TARIFA DE SUSTACAO", valor: 8.17 },
    ];
    const tarifas =
      banco === "sicredi"
        ? { sicredi: itens }
        : {
            sicoob: itens.map((i) => ({
              data_lancamento: i.dia,
              descricao_bancaria_396: i.descricao,
              valor: i.valor,
              estado: "lancado",
            })),
          };
    const a = apresentacaoBoleto(b, tarifas);
    expect(a).toMatchObject({
      mostrarCartorio: true,
      podeSustar: false,
      dataCustasCartorio: "2026-12-07",
      dataTarifaSustacao: "2026-12-08",
    });
    const html = renderToStaticMarkup(<IndicadoresCartorio apresentacao={a} />);
    expect(html).toContain("Cartório: 07/12/2026");
    expect(html).toContain("Sustação: 08/12/2026");
    expect(html).not.toContain("Em Cartório");
    expect(html).not.toContain("Data das custas");
    const retirado = apresentacaoBoleto(
      { ...b, retorno: { situacao: "PROTESTO SUSTADO", situacaoBoleto: "PROTESTO SUSTADO" } },
      tarifas,
    );
    expect(retirado.emCartorio).toBe(false);
    expect(retirado.dataTarifaSustacao).toBe("2026-12-08");
    expect(retirado.dataCustasCartorio).toBe("2026-12-07");
    for (const status of ["liquidado", "cancelado", "baixado"]) {
      expect(
        renderToStaticMarkup(
          <IndicadoresCartorio apresentacao={apresentacaoBoleto({ ...b, status }, tarifas)} />,
        ),
      ).toBe("");
    }
  });
}

for (const banco of ["sicredi", "sicoob"]) {
  test(`${banco}: baixa mostra data da tarifa identificada somente no ciclo encerrado`, () => {
    const b = {
      banco,
      status: "baixado",
      data_emissao: "2026-11-17",
      updated_at: "2026-12-10T12:00:00Z",
    };
    const f = (descricao: string, dia = "2026-12-08", valor = 1.02) =>
      banco === "sicredi"
        ? { sicredi: [{ dia, descricao, valor }] }
        : {
            sicoob: [
              { data_lancamento: dia, descricao_bancaria_396: descricao, valor, estado: "lancado" },
            ],
          };
    expect(apresentacaoBoleto(b, f("TARIFA DE BAIXA"))).toMatchObject({
      dataReferenciaBaixa: "2026-12-08",
      origemDataBaixa: "tarifa",
    });
    expect(
      apresentacaoBoleto({ ...b, status: "cancelado" }, f("TARIFA BAIXA / CANCELAMENTO"))
        .dataReferenciaBaixa,
    ).toBe("2026-12-08");
    for (const status of ["registrado", "pendente", "em_processamento", "liquidado"])
      expect(apresentacaoBoleto({ ...b, status }, f("TARIFA DE BAIXA")).dataReferenciaBaixa).toBe(
        "",
      );
    for (const descricao of [
      "TARIFA DE COBRANCA",
      "TARIFA DE SUSTACAO",
      "TARIFA BAIXA DE PROTESTO",
      "ESTORNO TARIFA DE BAIXA",
      "TARIFA BAIXA / LIQUIDACAO",
    ])
      expect(apresentacaoBoleto(b, f(descricao)).dataReferenciaBaixa).toBe("");
    expect(apresentacaoBoleto(b, f("TARIFA DE BAIXA", "2026-11-16")).dataReferenciaBaixa).toBe("");
    expect(apresentacaoBoleto(b, f("TARIFA DE BAIXA", "2026-02-30")).dataReferenciaBaixa).toBe("");
    expect(apresentacaoBoleto(b, f("TARIFA DE BAIXA", "2026-12-08", 0)).dataReferenciaBaixa).toBe(
      "",
    );
    expect(apresentacaoBoleto(b).dataReferenciaBaixa).toBe("");
  });
}
test("Sicoob: confirmação usa o dia local e não a solicitação ou atualização genérica", () => {
  const b = {
    banco: "sicoob",
    status: "baixado",
    data_emissao: "2026-11-17",
    operacoes_sicoob: [
      { id: "baixa", tipo: "baixar", estado: "confirmado", updated_at: "2026-12-09T01:00:00Z" },
    ],
  };
  expect(apresentacaoBoleto(b)).toMatchObject({
    dataReferenciaBaixa: "2026-12-08",
    origemDataBaixa: "confirmacao",
  });
  for (const estado of ["solicitado", "enviado", "incerto", "rejeitado"])
    expect(
      apresentacaoBoleto({ ...b, operacoes_sicoob: [{ ...b.operacoes_sicoob[0], estado }] })
        .dataReferenciaBaixa,
    ).toBe("");
  expect(
    apresentacaoBoleto({
      ...b,
      operacoes_sicoob: [
        { tipo: "baixar", estado: "confirmado", created_at: "2026-12-08T12:00:00Z" },
      ],
    }).dataReferenciaBaixa,
  ).toBe("");
});

for (const banco of ["sicredi", "sicoob"]) {
  test(`${banco}: data e hora somente para solicitação de baixa pendente`, () => {
    const created_at = "2026-12-11T12:00:00Z";
    const b = {
      banco,
      status: "registrado",
      sicoob_pendente_316: "op",
      retorno: {
        cancelamento_sicredi_pendente: true,
        resposta_baixa: { _solicitado_em_sistema: created_at },
      },
      operacoes_sicoob: [{ id: "op", tipo: "baixar", estado: "enviado", created_at }],
    };
    expect(apresentacaoBoleto(b).baixaSolicitadaEm).toBe(created_at);
    for (const status of ["baixado", "cancelado", "liquidado"]) {
      expect(apresentacaoBoleto({ ...b, status }).baixaSolicitadaEm).toBe("");
    }
    expect(
      apresentacaoBoleto({
        ...b,
        retorno: { cancelamento_sicredi_pendente: true },
        operacoes_sicoob: [],
      }).baixaSolicitadaEm,
    ).toBe("");
    expect(
      apresentacaoBoleto({ ...b, retorno: {}, sicoob_pendente_316: null }).baixaSolicitadaEm,
    ).toBe("");
  });
}

import { avisoPendencia } from "../src/lib/boleto-apresentacao";
import { ocorrenciasSicoob } from "../src/lib/ocorrencias-sicoob";
test("399: aviso somente enquanto houver baixa pendente, a partir de 30 minutos", () => {
  for (const b of [
    {
      banco: "sicoob",
      status: "registrado",
      sicoob_pendente_316: "op",
      operacoes_sicoob: [{ ...op, tipo: "baixar", estado: "enviado" }],
    },
    {
      banco: "sicredi",
      status: "registrado",
      retorno: {
        cancelamento_sicredi_pendente: true,
        resposta_baixa: { _solicitado_em_sistema: dia },
      },
    },
  ]) {
    const a = apresentacaoBoleto(b);
    expect(avisoPendencia(b, a, Date.parse(dia) + 1799999)).not.toContain("30 min");
    expect(avisoPendencia(b, a, Date.parse(dia) + 1800000)).toContain("30 min");
    expect(avisoPendencia({ ...b, status: "baixado" }, a, Date.parse(dia) + 1800001)).toBe("");
  }
});
test("399: não copia dados do pagador nem transforma histórico em confirmação", () => {
  const evento = { dataMovimento: "2026-12-14", descricao: "Pedido de baixa", pagador: "privado" };
  const itens = ocorrenciasSicoob({
    listaHistorico: [evento, evento, { descricao: "PIX 12345678" }],
  });
  expect(itens?.[0]).toEqual({ data: "2026-12-14", descricao: "Pedido de baixa" });
  expect(itens?.length).toBe(2);
  expect(JSON.stringify(itens)).not.toMatch(/privado|12345678/);
});
