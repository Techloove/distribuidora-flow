// Somente servidor local e respostas fictícias; sem acesso bancário real.
const { chromium } = require("playwright");
const { rows, uid, center, rpcs } = require("./fixtures/mobile-layout.cjs");
const assert = require("node:assert/strict");
const base = "http://127.0.0.1:5174";
const preferences = new Map(),
  serverCalls = [];
Object.assign(rows.boletos[0], {
  status: "registrado",
  vencimento: "2026-01-01",
  retorno: { situacao: "VENCIDO" },
});
rows.sicredi_tarifas_api_280 = [
  {
    boleto_id: rows.boletos[0].id,
    data_lancamento: "2026-12-07",
    centro_id: center,
    tarifa_total: 9.19,
    debitos: [{ descricao: "CUSTAS", valor: 9.19 }],
  },
];
rows.sicredi_tarifas_api_280.push({
  boleto_id: rows.boletos[0].id,
  data_lancamento: "2026-12-08",
  centro_id: center,
  tarifa_total: 8.17,
  debitos: [{ descricao: "TARIFA DE SUSTACAO", valor: 8.17 }],
});
rows.boleto_ocorrencias_cartorio_398 = [
  {
    id: "00000000-0000-4000-8000-000000008001",
    titulo_id: rows.vw_titulos_receber[0].id,
    boleto_id: rows.boletos[0].id,
    banco: "sicredi",
    tipo: "cartorio",
    data_referencia: "2026-12-07",
    descricao: "CUSTAS",
    boleto: { nosso_numero: rows.boletos[0].nosso_numero },
  },
  {
    id: "00000000-0000-4000-8000-000000008002",
    titulo_id: rows.vw_titulos_receber[0].id,
    boleto_id: rows.boletos[0].id,
    banco: "sicredi",
    tipo: "sustacao",
    data_referencia: "2026-12-08",
    descricao: "TARIFA DE SUSTACAO",
    boleto: { nosso_numero: rows.boletos[0].nosso_numero },
  },
];
const baixado = {
  ...rows.boletos[0],
  id: "00000000-0000-4000-8000-000000000091",
  conta_receber_id: "00000000-0000-4000-8000-000000000081",
  nosso_numero: "600000139",
  status: "baixado",
  retorno: { situacao: "BAIXADO" },
};
rows.boletos.push(baixado);
rows.boletos.push({
  ...baixado,
  id: "00000000-0000-4000-8000-000000000092",
  nosso_numero: "600000140",
  status: "registrado",
  retorno: {
    cancelamento_sicredi_pendente: true,
    resposta_baixa: { _solicitado_em_sistema: "2026-12-11T12:00:00Z" },
  },
});

rows.sicredi_tarifas_api_280.push({
  boleto_id: baixado.id,
  data_lancamento: "2026-12-08",
  centro_id: center,
  tarifa_total: 1.02,
  debitos: [{ descricao: "TARIFA DE BAIXA", valor: 1.02 }],
});
rows.vw_titulos_receber[0].status_efetivo = "vencido";
(async () => {
  const browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  try {
    async function create(userId = uid, width = 1366) {
      const context = await browser.newContext({ viewport: { width, height: 900 } });
      await context.addInitScript(
        ({ userId }) =>
          localStorage.setItem(
            "sb-mobile-fixture-auth-token",
            JSON.stringify({
              access_token: "fixture-token",
              refresh_token: "fixture-refresh",
              expires_at: Math.floor(Date.now() / 1000) + 7200,
              expires_in: 7200,
              token_type: "bearer",
              user: {
                id: userId,
                email: "teste@example.invalid",
                aud: "authenticated",
                role: "authenticated",
                app_metadata: {},
                user_metadata: {},
                created_at: "2026-01-01T00:00:00Z",
              },
            }),
          ),
        { userId },
      );
      await context.route("**/*", async (route) => {
        const req = route.request(),
          u = new URL(req.url());
        if (["127.0.0.1", "localhost"].includes(u.hostname)) {
          if (req.method() === "POST" && u.pathname.includes("_server")) {
            serverCalls.push({ url: u.pathname, data: req.postData() });
            return route.fulfill({
              json: {
                result: {
                  nominal: 1358.93,
                  recebido: null,
                  juros: null,
                  multa: null,
                  desconto: null,
                  abatimento: null,
                  esperado: null,
                  diferenca: null,
                  dataLiquidacao: null,
                  situacao: "EM CARTORIO",
                  nossoNumero: "600000791",
                  ambiente: "producao",
                  consultadoEm: "2026-12-03T12:00:00Z",
                  pendencias: ["Sicredi não informou dados de liquidação nesta consulta."],
                },
                context: {},
              },
            });
          }
          return route.continue();
        }
        if (u.hostname !== "mobile-fixture.supabase.co") return route.abort();
        const table = u.pathname.split("/").pop();
        let body = rows[table] ?? [];
        if (table === "profiles") body = rows.profiles.map((v) => ({ ...v, id: userId }));
        if (u.pathname.includes("/rpc/"))
          body =
            table === "meus_centros"
              ? [center]
              : Object.hasOwn(rpcs, table)
                ? rpcs[table]
                : table.startsWith("pode_")
                  ? true
                  : [];
        if (u.pathname === "/auth/v1/user") body = { id: userId, email: "teste@example.invalid" };
        if (table === "preferencias_colunas") {
          if (req.method() === "POST") {
            const v = JSON.parse(req.postData());
            preferences.set(v.usuario_id + "|" + v.tela, v);
            body = v;
          } else body = [...preferences.values()];
        }
        if (Array.isArray(body) && !u.pathname.includes("/rpc/")) {
          body = body.filter((r) =>
            [...u.searchParams].every(
              ([k, v]) => !v.startsWith("eq.") || !(k in r) || String(r[k]) === v.slice(3),
            ),
          );
          if (u.searchParams.has("limit"))
            body = body.slice(0, Number(u.searchParams.get("limit")));
        }
        if ((req.headers().accept ?? "").includes("vnd.pgrst.object"))
          body = Array.isArray(body) ? (body[0] ?? null) : body;
        return route.fulfill({
          status: 200,
          headers: {
            "content-type": "application/json",
            "access-control-allow-origin": "*",
            "content-range": "0-0/1",
          },
          body: JSON.stringify(body),
        });
      });
      return { context, page: await context.newPage() };
    }

    for (const width of [1366, 390]) {
      const { context, page } = await create(uid, width);
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(base + "/boletos", { waitUntil: "networkidle" });
      if (width < 640)
        await page.getByRole("button", { name: "Mostrar filtros", exact: true }).click();
      await page.getByRole("combobox", { name: "Situação do boleto", exact: true }).click();
      await page
        .locator('div[role="option"]')
        .filter({ hasText: /^Todos$/ })
        .click();
      const solicitado = page
        .locator('td[data-label="Situação"]')
        .filter({ has: page.getByText("Solicitado", { exact: true }) });
      await solicitado.getByText("11/12/2026, 09:00:00", { exact: true }).waitFor();
      const baixa = page
        .locator('td[data-label="Situação"]')
        .filter({ has: page.getByText("Baixado", { exact: true }) });

      await baixa.getByText("08/12/2026", { exact: true }).waitFor();
      const posStatus = await baixa.getByText("Baixado", { exact: true }).boundingBox();
      const posData = await baixa.getByText("08/12/2026", { exact: true }).boundingBox();
      assert(posData.y >= posStatus.y + posStatus.height - 1, "data deve ficar abaixo de Baixado");
      await baixa.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `/tmp/baixa-data-${width}.png` });
      const cell = page.locator('td[data-label="Situação"]').first();
      await cell.getByText("Cartório: 07/12/2026", { exact: true }).waitFor();
      await cell.getByText("Sustação: 08/12/2026", { exact: true }).waitFor();
      await cell.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `/tmp/cartorio-data-${width}.png` });
      const vencido = await cell.getByText("Vencido", { exact: true }).boundingBox();
      const cartorio = await cell.getByText("Cartório: 07/12/2026", { exact: true }).boundingBox();
      assert(cartorio.y >= vencido.y + vencido.height - 1);
      await page.getByRole("button", { name: "Opções", exact: true }).first().click();
      await page.getByRole("button", { name: "Conferir valores no banco", exact: true }).click();
      const dialog = page.getByRole("dialog");
      await page.waitForTimeout(1500);
      await dialog.getByText("Situação no banco: EM CARTORIO", { exact: true }).waitFor();
      assert((await dialog.boundingBox()).width <= width);
      await page.screenshot({ path: `/tmp/boletos174-${width}.png` });
      assert.deepEqual(errors, []);
      await page.keyboard.press("Escape");
      await page.goto(base + "/receber?titulo=" + rows.vw_titulos_receber[0].id, {
        waitUntil: "networkidle",
      });
      await page
        .locator('td[data-label="Situação"]')
        .first()
        .getByText("Cartório: 07/12/2026", { exact: true })
        .waitFor();
      await page.locator('td[data-label="Situação"]').first().scrollIntoViewIfNeeded();
      await page.screenshot({ path: `/tmp/cartorio-receber-${width}.png` });
      rows.vw_titulos_receber[0].status_efetivo = "pago";
      rows.vw_titulos_receber[0].valor_pago = rows.vw_titulos_receber[0].valor;
      rows.vw_titulos_receber[0].saldo = 0;
      await page.reload({ waitUntil: "networkidle" });
      await page.locator('td[data-label="Situação"]').first().waitFor();
      assert.equal(
        await page
          .locator('td[data-label="Situação"]')
          .first()
          .getByText("Cartório: 07/12/2026", { exact: true })
          .count(),
        0,
      );
      await page.getByRole("button", { name: "Opções", exact: true }).first().click();
      await page.getByRole("button", { name: "Histórico", exact: true }).click();
      const historico = page.getByRole("dialog", { name: "Histórico da parcela" });
      await historico.getByRole("heading", { name: "Cartório", exact: true }).waitFor();
      await historico.getByRole("heading", { name: "Sustação", exact: true }).waitFor();
      await historico.getByText("08/12/2026", { exact: true }).waitFor();
      await page.screenshot({ path: `/tmp/cartorio-historico-${width}.png` });
      rows.vw_titulos_receber[0].status_efetivo = "vencido";
      rows.vw_titulos_receber[0].valor_pago = 0;
      rows.vw_titulos_receber[0].saldo = rows.vw_titulos_receber[0].valor;
      await context.close();
    }
    assert.equal(serverCalls.length, 2);
    console.log(
      "OK: Cartório/Sustação com datas nas duas telas; histórico consultável com título pago em 1366px e 390px.",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
