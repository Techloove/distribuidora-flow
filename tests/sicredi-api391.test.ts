import { pdfFixtureSicredi } from "./fixtures/sicredi-pdf";
import { gerarBrCode } from "../src/lib/sicredi-cnab";
const qrFixture = gerarBrCode("pix-qrcode.sicredi.com.br/qr/v2/cobv/fixture");
import { afterAll, afterEach, beforeAll, expect, mock, test } from "bun:test";
import {
  conferenciaValoresSicredi,
  liquidacaoSicredi,
  linhaDigitavelSicredi,
  motivoRecusaSicredi,
} from "../src/lib/sicredi-api";
mock.module("@tanstack/react-start", () => ({
  createServerFn: () => {
    const b = {
      inputValidator: () => b,
      handler: (fn: (input: unknown) => unknown) => (input: unknown) => fn(input),
    };
    return b;
  },
}));
const {
  sicrediPdfBoleto,
  sicrediBaixarBoleto,
  sicrediConsultarBoleto,
  sicrediConferirValores,
  sicrediEmitirBoleto,
  sicrediConfirmarNossoNumero,
} = await import("../src/lib/sicredi.functions");
const originalFetch = globalThis.fetch;
const keys = ["EXT_SUPABASE_URL", "EXT_SUPABASE_ANON_KEY", "EXT_SUPABASE_SERVICE_ROLE_KEY"],
  previous = keys.map((k) => process.env[k]);
beforeAll(() => {
  process.env.EXT_SUPABASE_URL = "https://fixture.supabase.test";
  process.env.EXT_SUPABASE_ANON_KEY = "fixture-anon";
  process.env.EXT_SUPABASE_SERVICE_ROLE_KEY = "fixture-service";
});
afterEach(() => {
  globalThis.fetch = originalFetch;
});
afterAll(() =>
  keys.forEach((k, i) => {
    if (previous[i] === undefined) delete process.env[k];
    else process.env[k] = previous[i];
  }),
);
const id = "00000000-0000-4000-8000-000000000007",
  line = "74891121150039736789903123451001187340000000050",
  barcode = "748" + "1".repeat(41),
  date = "2026-11-30";
type Options = {
  boletoInacessivel?: boolean;
  pdfFalhas?: number;
  pdfStatus?: number;
  pdfMessage?: string;
  hibrido?: boolean;
  documentoSnapshot?: string;
  empresaDivergente?: boolean;
  semSnapshot?: boolean;
  pixInvalido?: boolean;
  papel?: string;
  negarBaixa?: boolean;
  sandbox?: boolean;
  legacyCounter?: boolean;
  markerFailed?: boolean;
  wrongLine?: boolean;
  retry?: boolean;
  recovery?: "found" | "missing" | "multiple" | "unavailable" | "wrong";
  timeout?: boolean;
  postStatus?: number;
  postBody?: unknown;
  payerName?: string;
  missingNosso?: boolean;
  badCep?: boolean;
  liquidado?: boolean;
  situacaoConsulta?: string;
  badSettlement?: boolean;
  invalidLine?: boolean;
  definitive?: boolean;
  configChanged?: boolean;
  persistFailed?: boolean;
  centroBloqueado?: boolean;
  statusLocal?: string;
  cancelamentoPendente?: boolean;
  bankBaixado?: boolean;
  cancelStatus?: number;
};
function backend(o: Options = {}) {
  const calls: {
    path: string;
    query: URLSearchParams;
    method: string;
    body: Record<string, unknown>;
    headers: Headers;
  }[] = [];
  const coop = o.sandbox ? "6789" : "0165",
    posto = o.sandbox ? "03" : "02",
    ben = o.sandbox ? "12345" : "00623",
    ambiente = o.sandbox ? "homologacao" : "producao";
  let reads = 0,
    pdfReads = 0;
  globalThis.fetch = mock(async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = new URL(String(input)),
      p = u.pathname,
      body = init?.body
        ? init.body instanceof URLSearchParams
          ? Object.fromEntries(init.body)
          : JSON.parse(String(init.body))
        : {};
    calls.push({
      path: p,
      query: u.searchParams,
      method: init?.method ?? "GET",
      body,
      headers: new Headers(init?.headers),
    });
    let out: unknown = [];
    if (p.endsWith("/boleto_acompanhamento_399")) return new Response(null, { status: 201 });
    if (p.endsWith("/saas_acesso_330")) out = true;
    else if (p === "/auth/v1/user") out = { id };
    else if (p.endsWith("/profiles")) out = [{ ativo: true }];
    else if (p.endsWith("/user_roles")) out = [{ role: o.papel ?? "financeiro" }];
    else if (p.endsWith("/autorizar_baixa_boleto_285") && o.negarBaixa)
      return new Response("{}", { status: 403 });
    else if (p.endsWith("/consumir_rate_limit")) out = true;
    else if (p.endsWith("/cobranca_centros"))
      out = [
        {
          banco: o.centroBloqueado ? "sicoob" : "sicredi",
          canal: o.centroBloqueado ? "pendente" : "api",
          ativo: !o.centroBloqueado,
        },
      ];
    else if (p.endsWith("/sicredi_config")) {
      reads++;
      out = [
        {
          api_key: "fixture-prod-key",
          sandbox_api_key: "fixture-sandbox-key",
          username: "006230165",
          password: "fixture-prod-password",
          cooperativa: "0165",
          posto: "02",
          codigo_beneficiario: "00623",
          ambiente: o.configChanged && reads > 1 ? "homologacao" : ambiente,
          tipo_cobranca: o.hibrido ? "HIBRIDO" : "NORMAL",
          validade_apos_vencimento: 90,
        },
      ];
    } else if (p.endsWith("/sicredi_token_reservar_224"))
      out = { access_token: "fixture-bank-token" };
    else if (p.endsWith("/vw_boletos_pendentes"))
      out = [
        {
          conta_receber_id: id,
          centro_id: id,
          razao_social: o.payerName ?? "Cliente teste",
          cnpj_cpf: "12345678000195",
          logradouro: "Rua Teste",
          cidade: "Vitória",
          uf: "ES",
          cep: o.badCep ? "123" : "29000000",
          saldo: 100,
          vencimento: date,
        },
      ];
    else if (p === "/rest/v1/boletos")
      out = o.boletoInacessivel
        ? []
        : [
            {
              id,
              banco: "sicredi",
              centro_id: id,
              nosso_numero: o.missingNosso ? null : "262000020",
              linha_digitavel: o.invalidLine ? "" : line,
              valor: 100,
              status: o.statusLocal ?? "registrado",
              retorno: o.cancelamentoPendente ? { cancelamento_sicredi_pendente: true } : {},
              canal: "api",
              ambiente,
              cooperativa: coop,
              posto,
              codigo_beneficiario: ben,
            },
          ];
    else if (p.endsWith("/preparar_boleto_sicredi_servidor"))
      out = {
        id,
        seu_numero: "1234567890",
        valor: 100,
        vencimento: date,
        tentativas: o.legacyCounter ? 1 : o.retry ? 2 : 1,
        sicredi_documento_365: o.documentoSnapshot,
        sicredi_tipo_emissao_364: o.semSnapshot ? null : o.hibrido ? "HIBRIDO" : "NORMAL",
        emissao_retentativa: o.retry,
        emissao_inconclusiva: !o.definitive,
        ambiente,
        cooperativa: coop,
        posto,
        codigo_beneficiario: ben,
      };
    else if (p.endsWith("/boletos/cadastrados")) {
      if (o.recovery === "missing") return new Response("{}", { status: 404 });
      if (o.recovery === "unavailable") return new Response("{}", { status: 503 });
      const item = {
        seuNumero: o.documentoSnapshot ?? "1234567890",
        ...(o.documentoSnapshot
          ? { idTituloEmpresa: o.empresaDivergente ? "9999999999" : "1234567890" }
          : {}),
        ...(o.hibrido ? { nossoNumero: "262000020" } : {}),
        valorNominal: o.recovery === "wrong" ? 101 : 100,
        pagador: { documento: "12345678000195" },
        linhaDigitavel: line,
        codigoBarras: barcode,
      };
      out = o.recovery === "multiple" ? [item, item] : [item];
    } else if (p.endsWith("/boletos/pdf")) {
      if (++pdfReads <= (o.pdfFalhas ?? 0))
        return new Response(
          JSON.stringify({
            message:
              o.pdfMessage ??
              "Boleto não localizado. Verifique os dados informados ou entre em contato com o Beneficiário.",
          }),
          { status: o.pdfStatus ?? 422 },
        );
      return new Response(new Uint8Array(await pdfFixtureSicredi()), {
        headers: { "Content-Type": "application/octet-stream" },
      });
    } else if (u.hostname === "api-parceiro.sicredi.com.br" && p.endsWith("/boletos")) {
      if (init?.method === "POST") {
        if (o.timeout) throw new Error("fixture-timeout");
        if (o.postStatus)
          return new Response(JSON.stringify(o.postBody ?? {}), { status: o.postStatus });
        out = {
          nossoNumero: "262000020",
          linhaDigitavel: line,
          codigoBarras: barcode,
          ...(o.hibrido && !o.pixInvalido ? { qrCode: qrFixture, txid: "a".repeat(32) } : {}),
        };
      } else
        out = {
          ...(o.hibrido
            ? { nossoNumero: "262000020", codigoQrCode: qrFixture, txId: "a".repeat(32) }
            : {}),
          situacao:
            o.situacaoConsulta ??
            (o.liquidado ? "LIQUIDADO" : o.bankBaixado ? "BAIXADO" : "REGISTRADO"),
          linhaDigitavel: o.wrongLine ? "748" + "1".repeat(44) : line,
          dataMovimento: "2026-10-14",
          dadosLiquidacao: o.badSettlement
            ? null
            : {
                valor: 107,
                juros: 5,
                multa: 2,
                desconto: 0,
                abatimento: 0,
                data: "2026-10-14T12:00:00Z",
              },
        };
    } else if (u.hostname === "api-parceiro.sicredi.com.br" && p.endsWith("/baixa")) {
      return new Response(
        JSON.stringify({ statusComando: "MOVIMENTO_ENVIADO", tipoMensagem: "BAIXA" }),
        { status: o.cancelStatus ?? 202 },
      );
    } else if (p.endsWith("/registrar_boleto_sicredi_servidor") && o.persistFailed)
      return new Response(
        JSON.stringify({ code: "P0001", message: "Titulo mudou depois do envio" }),
        { status: 400 },
      );
    else if (p.endsWith("/sicredi_marcar_emissao_224") && o.markerFailed)
      return new Response(
        JSON.stringify({ code: "P0001", message: "Falha no armazenamento seguro" }),
        { status: 400 },
      );
    else if (p.startsWith("/rest/v1/rpc/")) out = null;
    else throw new Error("Unexpected request " + p);
    return new Response(JSON.stringify(out));
  }) as typeof fetch;
  return calls;
}
const emitir = () => sicrediEmitirBoleto({ data: { contaId: id, accessToken: "fixture-jwt" } });
test("PDF usa linha digitável obrigatória e funciona para registro recuperado sem nosso número", async () => {
  const calls = backend({ missingNosso: true });
  const r = await sicrediPdfBoleto({ data: { boletoId: id, accessToken: "fixture-jwt" } });
  expect(atob(r.base64)).toStartWith("%PDF");
  const request = calls.find((c) => c.path.endsWith("/boletos/pdf"))!;
  expect(request.query.get("linhaDigitavel")).toBe(line);
  expect(request.query.has("nossoNumero")).toBe(false);
  backend({ invalidLine: true });
  await expect(
    sicrediPdfBoleto({ data: { boletoId: id, accessToken: "fixture-jwt" } }),
  ).rejects.toThrow("47 dígitos");
});
test("liquidação usa 107 reais e encargos reais do banco, sem baixa pelo nominal100", async () => {
  const calls = backend({ liquidado: true });
  const r = await sicrediConsultarBoleto({ data: { boletoId: id, accessToken: "fixture-jwt" } });
  expect(r.liquidado).toBe(true);
  expect(calls.find((c) => c.path.endsWith("/sicredi_liquidar_api_224"))?.body._dados).toEqual({
    data: "2026-10-14",
    valor: 107,
    juros: 5,
    multa: 2,
    desconto: 0,
    abatimento: 0,
  });
  expect(calls.some((c) => c.path.endsWith("/liquidar_boleto"))).toBe(false);
  expect(
    calls
      .find((c) => c.path.endsWith("/cobranca/boleto/v2/boletos"))
      ?.headers.get("data-movimento"),
  ).toBe("true");
});
test("liquidação incompleta não movimenta caixa e sandbox permanece simulação", async () => {
  let calls = backend({ liquidado: true, badSettlement: true });
  await expect(
    sicrediConsultarBoleto({ data: { boletoId: id, accessToken: "fixture-jwt" } }),
  ).rejects.toThrow("dados de liquidação");
  expect(calls.some((c) => c.path.endsWith("/sicredi_liquidar_api_224"))).toBe(false);
  calls = backend({ liquidado: true, sandbox: true });
  const r = await sicrediConsultarBoleto({ data: { boletoId: id, accessToken: "fixture-jwt" } });
  expect(r.liquidado).toBe(false);
  expect(r.situacao).toContain("simulação");
  expect(calls.some((c) => c.path.endsWith("/sicredi_liquidar_api_224"))).toBe(false);
});
test("sandbox emite com chave e identificadores próprios, preservando configuração real", async () => {
  const calls = backend({ sandbox: true });
  await emitir();
  const req = calls.find(
    (c) => c.method === "POST" && c.path === "/sb/cobranca/boleto/v1/boletos",
  )!;
  expect(req.headers.get("x-api-key")).toBe("fixture-sandbox-key");
  expect(req.headers.get("cooperativa")).toBe("6789");
  expect(req.headers.get("posto")).toBe("03");
  expect(req.body.codigoBeneficiario).toBe("12345");
  expect(req.body.tipoCobranca).toBe("NORMAL");
  expect(req.body).not.toHaveProperty("validadeAposVencimento");
  expect(calls.some((c) => c.path.endsWith("/sicredi_salvar_convenio_223"))).toBe(false);
});
test("registro inconclusivo encontrado é recuperado sem novo POST mesmo sem nossoNumero na resposta", async () => {
  const calls = backend({ retry: true, recovery: "found" });
  const r = await emitir();
  expect(r.recuperado).toBe(true);
  expect(r.linhaDigitavel).toBe(line);
  expect(calls.some((c) => c.method === "POST" && c.path === "/cobranca/boleto/v1/boletos")).toBe(
    false,
  );
  expect(
    calls.find((c) => c.path.endsWith("/registrar_boleto_sicredi_servidor"))?.body._linha_digitavel,
  ).toBe(line);
});
test("404 documentado libera reenvio somente após consulta por seuNumero", async () => {
  const calls = backend({ retry: true, recovery: "missing" });
  await emitir();
  const query = calls.findIndex((c) => c.path.endsWith("/boletos/cadastrados")),
    post = calls.findIndex((c) => c.method === "POST" && c.path === "/cobranca/boleto/v1/boletos");
  expect(query).toBeGreaterThan(0);
  expect(post).toBeGreaterThan(query);
});
test("resultado múltiplo, divergente ou indisponível impede reenvio", async () => {
  for (const recovery of ["multiple", "wrong", "unavailable"] as const) {
    const calls = backend({ retry: true, recovery });
    await expect(emitir()).rejects.toThrow();
    expect(calls.some((c) => c.method === "POST" && c.path === "/cobranca/boleto/v1/boletos")).toBe(
      false,
    );
  }
});
test("timeout e erro5xx mantêm emissão inconclusiva; rejeição422 admite correção", async () => {
  for (const options of [{ timeout: true }, { postStatus: 503 }] as const) {
    const calls = backend(options);
    await expect(emitir()).rejects.toThrow("inconclusiva");
    expect(calls.find((c) => c.path.endsWith("/sicredi_marcar_emissao_224"))?.body._estado).toBe(
      "inconclusivo",
    );
    expect(calls.some((c) => c.path.endsWith("/registrar_erro_boleto_sicredi_servidor"))).toBe(
      false,
    );
  }
  const calls = backend({ postStatus: 422 });
  await expect(emitir()).rejects.toThrow("recusou");
  expect(
    calls.some(
      (c) => c.path.endsWith("/sicredi_marcar_emissao_224") && c.body._estado === "rejeitado",
    ),
  ).toBe(true);
});
test("sandbox inconclusivo fica bloqueado e rejeição definitiva pode ser corrigida", async () => {
  let calls = backend({ sandbox: true, retry: true });
  await expect(emitir()).rejects.toThrow("não está documentada");
  expect(calls.some((c) => c.method === "POST" && c.path.endsWith("/boletos"))).toBe(false);
  calls = backend({ sandbox: true, retry: true, definitive: true });
  await emitir();
  expect(calls.some((c) => c.method === "POST" && c.path.endsWith("/boletos"))).toBe(true);
});
test("cadastro incompleto e configuração alterada impedem emissão externa", async () => {
  for (const options of [{ badCep: true }, { configChanged: true }] as const) {
    const calls = backend(options);
    await expect(emitir()).rejects.toThrow();
    expect(calls.some((c) => c.method === "POST" && c.path.endsWith("/boletos"))).toBe(false);
  }
});
test("aceitação bancária com falha local não confirma nem libera um novo envio", async () => {
  const calls = backend({ persistFailed: true });
  await expect(emitir()).rejects.toThrow("Titulo mudou");
  expect(
    calls.some(
      (c) => c.path.endsWith("/sicredi_marcar_emissao_224") && c.body._estado === "confirmado",
    ),
  ).toBe(false);
});
test("valores e datas bancárias inválidas são rejeitados sem normalizar centavos silenciosamente", () => {
  expect(() =>
    liquidacaoSicredi({ dadosLiquidacao: { valor: 1.001, data: "2026-02-30" } }),
  ).toThrow();
  expect(() =>
    liquidacaoSicredi({
      dataMovimento: "2026-02-30",
      dadosLiquidacao: { valor: 100, data: "2026-10-14" },
    }),
  ).toThrow("movimento inválida");
  expect(() => linhaDigitavelSicredi("001" + "1".repeat(44))).toThrow();
  expect(
    liquidacaoSicredi({
      dadosLiquidacao: { valor: "95.00", desconto: 3, abatimento: 2, data: "2026-10-15T01:00:00Z" },
    }).data,
  ).toBe("2026-10-14");
});

test("reserva legada sem contador também consulta o banco antes de reenviar", async () => {
  const calls = backend({ retry: true, legacyCounter: true, recovery: "found" });
  await emitir();
  expect(calls.some((c) => c.path.endsWith("/boletos/cadastrados"))).toBe(true);
  expect(calls.some((c) => c.method === "POST" && c.path === "/cobranca/boleto/v1/boletos")).toBe(
    false,
  );
});
test("falha ao marcar envio antes do POST não permite chamada externa", async () => {
  const calls = backend({ definitive: true, retry: true, markerFailed: true });
  await expect(emitir()).rejects.toThrow("armazenamento seguro");
  expect(calls.some((c) => c.method === "POST" && c.path === "/cobranca/boleto/v1/boletos")).toBe(
    false,
  );
});

test("nosso número de registro recuperado é confirmado pela linha digitável no banco", async () => {
  const calls = backend({ missingNosso: true });
  await sicrediConfirmarNossoNumero({
    data: { boletoId: id, nossoNumero: "262000020", accessToken: "fixture-jwt" },
  });
  expect(calls.find((c) => c.path.endsWith("/sicredi_vincular_numero_224"))?.body).toEqual({
    _actor: id,
    _boleto: id,
    _nosso: "262000020",
    _linha: line,
  });
});
test("nosso número de outro boleto não substitui identificação recuperada", async () => {
  const calls = backend({ missingNosso: true, wrongLine: true });
  await expect(
    sicrediConfirmarNossoNumero({
      data: { boletoId: id, nossoNumero: "262000021", accessToken: "fixture-jwt" },
    }),
  ).rejects.toThrow("outro boleto");
  expect(calls.some((c) => c.path.endsWith("/sicredi_vincular_numero_224"))).toBe(false);
});

test("centro Sicoob não usa o Sicredi nem autentica ou reserva emissão", async () => {
  const calls = backend({ centroBloqueado: true });
  await expect(
    sicrediEmitirBoleto({ data: { contaId: id, accessToken: "fixture-jwt" } }),
  ).rejects.toThrow("não habilitado");
  expect(
    calls.some(
      (c) =>
        c.path.endsWith("/preparar_boleto_sicredi_servidor") ||
        c.path.endsWith("/sicredi_token_reservar_224") ||
        c.path.includes("/cobranca/boleto/"),
    ),
  ).toBe(false);
});

test("recusa400 mostra e persiste o motivo de validação sem expor credenciais", async () => {
  const calls = backend({
    postStatus: 400,
    postBody: {
      message: "Data de vencimento inválida. Chave fixture-prod-key",
      headers: { password: "fixture-prod-password" },
    },
  });
  await expect(emitir()).rejects.toThrow("Data de vencimento inválida");
  const saved = String(
    calls.find((c) => c.path.endsWith("/registrar_erro_boleto_sicredi_servidor"))?.body._erro,
  );
  expect(saved).toContain("Data de vencimento inválida");
  expect(saved).not.toContain("fixture-prod-key");
  expect(saved).not.toContain("fixture-prod-password");
  expect(
    calls.find(
      (c) => c.path.endsWith("/sicredi_marcar_emissao_224") && c.body._estado === "rejeitado",
    ),
  ).toBeDefined();
});
test("diagnóstico da recusa aceita mensagens estruturadas e ignora corpo bruto ou dados desconhecidos", () => {
  expect(
    motivoRecusaSicredi(
      JSON.stringify({
        errors: [{ message: "CEP inválido" }, { mensagem: "Nome obrigatório" }],
        payload: { password: "segredo" },
      }),
    ),
  ).toBe("CEP inválido · Nome obrigatório");
  expect(motivoRecusaSicredi("<html>segredo</html>")).toBeNull();
  expect(motivoRecusaSicredi(JSON.stringify({ payload: { password: "segredo" } }))).toBeNull();
  expect(
    motivoRecusaSicredi(JSON.stringify({ message: "password=segredo Bearer token-secreto" })),
  ).not.toContain("segredo");
});

test("registro limita nome do pagador a40 caracteres sem alterar a razão social do cadastro", async () => {
  const nome = "BLUNCK MATERIAIS DE CONSTRUCAO E SERVICOS LTDA";
  const calls = backend({ sandbox: true, payerName: `  ${nome}  ` });
  await emitir();
  const req = calls.find(
    (c) => c.method === "POST" && c.path === "/sb/cobranca/boleto/v1/boletos",
  )!;
  expect(req.body.pagador).toMatchObject({
    nome: nome.slice(0, 40).trimEnd(),
    documento: "12345678000195",
  });
  expect(String((req.body.pagador as Record<string, unknown>).nome).length).toBeLessThanOrEqual(40);
  expect(calls.some((c) => c.method !== "GET" && c.path.endsWith("/clientes"))).toBe(false);
  const shortCalls = backend({ payerName: "  Cliente   teste  " });
  await emitir();
  expect(
    shortCalls.find((c) => c.method === "POST" && c.path === "/cobranca/boleto/v1/boletos")?.body
      .pagador,
  ).toMatchObject({ nome: "Cliente teste" });
});

test("cancelamento envia pedido de baixa e preserva registrado até confirmação bancária", async () => {
  const calls = backend({ papel: "admin" });
  expect(
    await sicrediBaixarBoleto({
      data: {
        boletoId: id,
        accessToken: "fixture-user",
        motivo: "Pedido cancelado pelo administrador",
      },
    }),
  ).toEqual({ ok: true, solicitado: true });
  expect(calls.filter((c) => c.path.endsWith("/baixa"))).toHaveLength(1);
  expect(calls.find((c) => c.path.endsWith("/baixa"))?.method).toBe("PATCH");
  expect(calls.find((c) => c.path.endsWith("/baixa"))?.headers.get("codigoBeneficiario")).toBe(
    "00623",
  );
  const sync = calls.find((c) => c.path.endsWith("/sicredi_registrar_pedido_baixa_281"));
  expect(sync?.body["_status"]).toBeUndefined();
  expect(sync?.body["_retorno"]).toMatchObject({
    _solicitado_em_sistema: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
    resposta_bancaria: { statusComando: "MOVIMENTO_ENVIADO", tipoMensagem: "BAIXA" },
  });
  expect(calls.find((c) => c.path.endsWith("/boleto_acompanhamento_399"))?.body).toMatchObject({
    boleto_id: id,
    evento: "baixar",
    http: 202,
  });
  expect(calls.some((c) => /receber_titulo|liquidar_api|lancar_movimento/.test(c.path))).toBe(
    false,
  );
});
test("cancelamento bloqueia boleto liquidado, baixado, pendente ou com solicitação em andamento antes do banco", async () => {
  for (const option of [
    { statusLocal: "liquidado" },
    { statusLocal: "baixado" },
    { statusLocal: "pendente" },
    { cancelamentoPendente: true },
  ]) {
    const calls = backend({ ...option, papel: "admin" });
    await expect(
      sicrediBaixarBoleto({
        data: {
          boletoId: id,
          accessToken: "fixture-user",
          motivo: "Pedido cancelado pelo administrador",
        },
      }),
    ).rejects.toThrow();
    expect(calls.some((c) => c.path.endsWith("/baixa"))).toBe(false);
  }
});
test("recusa do banco não marca cancelamento ou baixa local", async () => {
  const calls = backend({ cancelStatus: 422, papel: "admin" });
  await expect(
    sicrediBaixarBoleto({
      data: {
        boletoId: id,
        accessToken: "fixture-user",
        motivo: "Pedido cancelado pelo administrador",
      },
    }),
  ).rejects.toThrow("recusado");
  expect(calls.some((c) => c.path.endsWith("/sicredi_registrar_pedido_baixa_281"))).toBe(false);
});
test("baixa exige administrador, motivo e autorização antes de enviar ao banco", async () => {
  for (const option of [
    { papel: "financeiro" },
    { papel: "gestor" },
    { papel: "admin", negarBaixa: true },
  ]) {
    const calls = backend(option);
    await expect(
      sicrediBaixarBoleto({
        data: {
          boletoId: id,
          accessToken: "fixture-user",
          motivo: "Pedido cancelado pelo administrador",
        },
      }),
    ).rejects.toThrow();
    expect(calls.some((c) => c.path.endsWith("/baixa"))).toBe(false);
  }
  const calls = backend({ papel: "admin" });
  await expect(
    sicrediBaixarBoleto({ data: { boletoId: id, accessToken: "fixture-user", motivo: "curto" } }),
  ).rejects.toThrow("motivo");
  expect(calls.some((c) => c.path.endsWith("/baixa"))).toBe(false);
});
test("consulta preserva pedido em andamento e só registra baixado quando o banco confirmar", async () => {
  for (const confirmado of [false, true]) {
    const calls = backend({ cancelamentoPendente: true, bankBaixado: confirmado });
    await sicrediConsultarBoleto({ data: { boletoId: id, accessToken: "fixture-user" } });
    const sync = calls.find((c) => c.path.endsWith("/sincronizar_boleto_sicredi_servidor"));
    expect(sync?.body["_status"]).toBe(confirmado ? "baixado" : "registrado");
    if (!confirmado)
      expect(sync?.body["_retorno"]).toMatchObject({ cancelamento_sicredi_pendente: true });
  }
});

test("manual e automático aceitam LIQUIDADO COMPE com os mesmos dados validados", async () => {
  const calls = backend({ situacaoConsulta: "LIQUIDADO COMPE" });
  const r = await sicrediConsultarBoleto({ data: { boletoId: id, accessToken: "fixture-jwt" } });
  expect(r.liquidado).toBe(true);
  expect(r.situacao).toBe("liquidado compe");
  expect(
    calls.find((c) => c.path.endsWith("/sicredi_liquidar_api_224"))?.body._dados,
  ).toMatchObject({ data: "2026-10-14", valor: 107 });
});

test("híbrido envia modalidade, conserva Pix do banco e não envia carência", async () => {
  const calls = backend({ hibrido: true });
  await sicrediEmitirBoleto({ data: { accessToken: "fixture-jwt", contaId: id } });
  expect(JSON.stringify(calls)).toContain("HIBRIDO");
  expect(JSON.stringify(calls)).toContain(qrFixture);
  expect(JSON.stringify(calls)).not.toContain("dataInicioMulta");
});
test("híbrido sem QR bancário fica inconclusivo, sem registrar sucesso", async () => {
  const calls = backend({ hibrido: true, pixInvalido: true });
  await expect(
    sicrediEmitirBoleto({ data: { accessToken: "fixture-jwt", contaId: id } }),
  ).rejects.toThrow("sem Pix válido");
  expect(JSON.stringify(calls)).not.toContain("registrar_boleto_sicredi_servidor");
});

test("híbrido recupera QR pela consulta individual sem repetir o POST", async () => {
  const calls = backend({ hibrido: true, retry: true, recovery: "found" });
  const result = await emitir();
  expect(result.qrCode).toBe(qrFixture);
  expect(
    calls.filter((c) => c.method === "POST" && c.path === "/cobranca/boleto/v1/boletos"),
  ).toHaveLength(0);
  expect(
    calls.some(
      (c) => c.path === "/cobranca/boleto/v2/boletos" && c.query.get("nossoNumero") === "262000020",
    ),
  ).toBe(true);
});
test("pagamento Pix usa a mesma liquidação validada do Sicredi", async () => {
  const calls = backend({ situacaoConsulta: "LIQUIDADO PIX" });
  await sicrediConsultarBoleto({ data: { accessToken: "fixture-jwt", boletoId: id } });
  expect(
    calls.find((c) => c.path.endsWith("/sicredi_liquidar_api_224"))?.body._dados,
  ).toMatchObject({ valor: 107, juros: 5, multa: 2 });
});

test("normal continua emitindo antes da instalação da nova fase, híbrido exige reserva da modalidade", async () => {
  backend({ semSnapshot: true });
  await expect(emitir()).resolves.toHaveProperty("nossoNumero");
  const calls = backend({ semSnapshot: true, hibrido: true });
  await expect(emitir()).rejects.toThrow("fase364");
  expect(calls.some((c) => c.method === "POST" && c.path === "/cobranca/boleto/v1/boletos")).toBe(
    false,
  );
});

test("PDF recém-registrado não localizado é buscado novamente sem reenviar a cobrança", async () => {
  const calls = backend({ pdfFalhas: 1 });
  const result = await sicrediPdfBoleto({ data: { boletoId: id, accessToken: "fixture-jwt" } });
  expect(atob(result.base64)).toStartWith("%PDF-");
  const pdf = calls.filter((c) => c.path.endsWith("/boletos/pdf"));
  expect(pdf).toHaveLength(2);
  expect(pdf.every((c) => c.method === "GET" && c.query.get("linhaDigitavel") === line)).toBe(true);
  expect(
    calls.some(
      (c) =>
        c.path.endsWith("/preparar_boleto_sicredi_servidor") ||
        (c.method === "POST" && c.path === "/cobranca/boleto/v1/boletos"),
    ),
  ).toBe(false);
});
test("PDF persistentemente indisponível limita consultas e orienta sem expor JSON bancário", async () => {
  const calls = backend({ pdfFalhas: 99 });
  await expect(
    sicrediPdfBoleto({ data: { boletoId: id, accessToken: "fixture-jwt" } }),
  ).rejects.toThrow("sem emitir outro boleto");
  expect(calls.filter((c) => c.path.endsWith("/boletos/pdf"))).toHaveLength(3);
}, 10000);
test("outras recusas do PDF não são repetidas nem expõem resposta bruta", async () => {
  for (const option of [
    { pdfStatus: 403 },
    { pdfStatus: 422, pdfMessage: "Beneficiário inválido. fixture-private" },
  ]) {
    const calls = backend({ pdfFalhas: 99, ...option });
    await expect(
      sicrediPdfBoleto({ data: { boletoId: id, accessToken: "fixture-jwt" } }),
    ).rejects.toThrow(`HTTP ${option.pdfStatus}`);
    expect(calls.filter((c) => c.path.endsWith("/boletos/pdf"))).toHaveLength(1);
  }
});

test("híbrido novo envia documento/parcela impresso e separa chave de recuperação", async () => {
  const calls = backend({ hibrido: true, documentoSnapshot: "TextePix/1" });
  await emitir();
  const request = calls.find(
    (c) => c.method === "POST" && c.path === "/cobranca/boleto/v1/boletos",
  )!;
  expect(request.body).toMatchObject({
    tipoCobranca: "HIBRIDO",
    seuNumero: "TextePix/1",
    idTituloEmpresa: "1234567890",
  });
  expect(
    calls.find((c) => c.path.endsWith("/registrar_boleto_sicredi_servidor"))?.body._seu_numero,
  ).toBe("1234567890");
});
test("híbrido novo recupera pelo idTituloEmpresa e confere o documento", async () => {
  const calls = backend({
    hibrido: true,
    documentoSnapshot: "TextePix/1",
    retry: true,
    recovery: "found",
  });
  await emitir();
  const consulta = calls.find((c) => c.path.endsWith("/boletos/cadastrados"))!;
  expect(consulta.query.get("idTituloEmpresa")).toBe("1234567890");
  expect(consulta.query.has("seuNumero")).toBe(false);
  expect(calls.some((c) => c.method === "POST" && c.path === "/cobranca/boleto/v1/boletos")).toBe(
    false,
  );
  backend({
    hibrido: true,
    documentoSnapshot: "TextePix/1",
    retry: true,
    recovery: "found",
    empresaDivergente: true,
  });
  await expect(emitir()).rejects.toThrow("diverge");
});
test("normal e tentativas híbridas antigas conservam identificação e consulta anteriores", async () => {
  const normal = backend();
  await emitir();
  const request = normal.find(
    (c) => c.method === "POST" && c.path === "/cobranca/boleto/v1/boletos",
  )!;
  expect(request.body.seuNumero).toBe("1234567890");
  expect(request.body).not.toHaveProperty("idTituloEmpresa");
  const old = backend({ hibrido: true, retry: true, recovery: "found" });
  await emitir();
  const consulta = old.find((c) => c.path.endsWith("/boletos/cadastrados"))!;
  expect(consulta.query.get("seuNumero")).toBe("1234567890");
  expect(consulta.query.has("idTituloEmpresa")).toBe(false);
});

test("identificação contraditória no aceite não confirma documento híbrido incorreto", async () => {
  const calls = backend({
    hibrido: true,
    documentoSnapshot: "TextePix/1",
    postStatus: 201,
    postBody: {
      nossoNumero: "262000020",
      linhaDigitavel: line,
      codigoBarras: barcode,
      seuNumero: "OUTRO/1",
    },
  });
  await expect(emitir()).rejects.toThrow("dados completos");
  expect(calls.some((c) => c.path.endsWith("/registrar_boleto_sicredi_servidor"))).toBe(false);
  expect(
    calls.some(
      (c) => c.path.endsWith("/sicredi_marcar_emissao_224") && c.body._estado === "inconclusivo",
    ),
  ).toBe(true);
});

test("conferência ao vivo não liquida nem sincroniza mesmo com retorno LIQUIDADO", async () => {
  const calls = backend({ liquidado: true });
  const r = await sicrediConferirValores({ data: { boletoId: id, accessToken: "fixture-jwt" } });
  expect(r).toMatchObject({ nominal: 100, recebido: 107, esperado: 107, diferenca: 0 });
  expect(
    calls.some((c) =>
      /sicredi_liquidar|sincronizar_sicredi|receber_titulo|liquidar_boleto/.test(c.path),
    ),
  ).toBe(false);
});
test("conferência preserva ausência de liquidação e mostra divergência sem descontar tarifa", () => {
  expect(conferenciaValoresSicredi({ situacao: "VENCIDO" }, 1358.93)).toMatchObject({
    recebido: null,
    esperado: null,
    diferenca: null,
  });
  expect(
    conferenciaValoresSicredi(
      { situacao: "LIQUIDADO", dadosLiquidacao: { valor: 1357.3, data: "2026-12-02" } },
      1358.93,
    ),
  ).toMatchObject({ esperado: 1358.93, diferenca: -1.63 });
});
test("conferência ao vivo mantém leitura sob RLS", async () => {
  const calls = backend({ boletoInacessivel: true });
  await expect(
    sicrediConferirValores({ data: { boletoId: id, accessToken: "fixture-jwt" } }),
  ).rejects.toThrow();
  expect(calls.some((c) => c.path.includes("/cobranca/"))).toBe(false);
});

test("valores exibidos no extrato do pedido43 revelam diferença de um centavo", () => {
  const r = conferenciaValoresSicredi(
    {
      situacao: "LIQUIDADO COMPE",
      dadosLiquidacao: { valor: 1401.95, juros: 15.84, multa: 27.17, data: "2026-12-02" },
    },
    1358.93,
  );
  expect(r).toMatchObject({ esperado: 1401.94, diferenca: 0.01, dataLiquidacao: "2026-12-02" });
});
