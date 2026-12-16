// Somente dados fictícios e servidor local; não consulta bancos ou produção.
const { chromium } = require("playwright");
const { rows, uid, center, rpcs } = require("./fixtures/mobile-layout.cjs");
const assert = require("node:assert/strict");
const base = "http://127.0.0.1:5174";
const preferences = new Map(),
  serverCalls = [];
const original = { ...rows.boletos[0], vencimento: "2020-01-01" };
const pedido = (rep, rota, forma, dia) => ({
  status: "confirmado",
  representante_id: rep,
  representantes: { nome: rep === "r1" ? "ANA" : "BRUNO" },
  rota_id: rota,
  rotas: { nome: rota === "rt1" ? "CENTRO" : "INTERIOR" },
  forma_pagamento_id: forma,
  formas_pagamento: { nome: forma === "f1" ? "BOLETO 30 DIAS" : "BOLETO 60 DIAS" },
  data_pedido: dia,
});
rows.boletos = [
  {
    ...original,
    id: "b1",
    nosso_numero: "600000101",
    status: "registrado",
    valor: 100,
    pedidos: pedido("r1", "rt1", "f1", "2026-11-30"),
  },
  {
    ...original,
    id: "b2",
    nosso_numero: "600000102",
    status: "liquidado",
    valor: 200,
    valor_liquidado: 200,
    pedidos: pedido("r1", "rt1", "f1", "2026-11-30"),
  },
  {
    ...original,
    id: "b3",
    nosso_numero: "600000103",
    status: "registrado",
    valor: 300,
    pedidos: pedido("r2", "rt2", "f2", "2026-12-01"),
  },
  {
    ...original,
    id: "b4",
    vencimento: "2099-12-31",
    nosso_numero: "600000104",
    status: "registrado",
    valor: 50,
    pedidos: null,
  },
];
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

    for (const width of [1366, 768, 390]) {
      const { context, page } = await create(uid, width);
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const consultas = [];
      page.on("request", (req) => {
        const u = new URL(req.url());
        if (u.pathname.endsWith("/boletos") && u.searchParams.has("select"))
          consultas.push(u.searchParams);
      });
      await page.goto(base + "/boletos", { waitUntil: "networkidle" });
      if (width < 640)
        await page.getByRole("button", { name: "Mostrar filtros", exact: true }).click();
      async function selecionar(campo, opcao) {
        await page.getByRole("combobox", { name: campo, exact: true }).click();
        await page
          .locator('div[role="option"]')
          .filter({ hasText: new RegExp("^" + opcao + "$") })
          .click();
      }
      const contagem = (n) =>
        page.getByRole("heading", { name: "Boletos emitidos · " + n, exact: true });
      await contagem(2).waitFor();
      assert.equal(
        await page.getByRole("button", { name: /Boletos vencidos/ }).getAttribute("aria-pressed"),
        "true",
      );
      assert.equal(consultas[0].get("status"), "in.(registrado,vencido)");
      assert(consultas[0].getAll("or").some((v) => v.includes("vencimento.lt.")));
      assert(!consultas[1].get("select").includes("historico_condicoes"));
      assert.match(
        await page.getByRole("button", { name: /Boletos registrados/ }).innerText(),
        /450,00/,
      );
      await selecionar("Representante", "ANA");
      await contagem(1).waitFor();
      const abertos = page.getByRole("button", { name: /Boletos registrados/ });
      const pagos = page.getByRole("button", { name: /Boletos liquidados/ });
      assert.match(await abertos.innerText(), /100,00/);
      assert.match(await pagos.innerText(), /200,00/);
      await pagos.click();
      await contagem(1).waitFor();
      await page
        .locator('td[data-label="Boleto / parcela"]')
        .getByText("600000102", { exact: true })
        .waitFor();
      await selecionar("Representante", "BRUNO");
      await contagem(0).waitFor();
      assert.match(await abertos.innerText(), /300,00/);
      await abertos.click();
      await contagem(1).waitFor();
      await selecionar("Rota do pedido", "CENTRO");
      await contagem(0).waitFor();
      await selecionar("Rota do pedido", "INTERIOR");
      await selecionar("Forma de pagamento do pedido", "BOLETO 60 DIAS");
      await contagem(1).waitFor();
      await page.getByLabel("Data do pedido de", { exact: true }).fill("2026-12-02");
      await contagem(0).waitFor();
      await page.getByLabel("Data do pedido de", { exact: true }).fill("2026-12-01");
      await page.getByLabel("Data do pedido até", { exact: true }).fill("2026-12-01");
      await contagem(1).waitFor();
      await page.getByRole("button", { name: "Limpar", exact: true }).click();
      await contagem(2).waitFor();
      assert.equal(
        await page.getByRole("button", { name: /Boletos vencidos/ }).getAttribute("aria-pressed"),
        "true",
      );
      await page
        .getByRole("combobox", { name: "Representante", exact: true })
        .scrollIntoViewIfNeeded();
      await page.screenshot({ path: `/tmp/filtros-boletos-${width}.png` });
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log(
      "OK: filtros de representante, rota, forma e cartões combinados em 1366px, 768px e 390px; limpar restaura lista.",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
