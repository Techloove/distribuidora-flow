// Respostas fictícias; valida organização visual e não envia instruções aos bancos.
const { chromium } = require("playwright");
const { rows, uid, center, rpcs } = require("./fixtures/mobile-layout.cjs");
const assert = require("node:assert/strict");
const base = "http://127.0.0.1:5174";
const preferences = new Map(),
  serverCalls = [];
const original = { ...rows.boletos[0], linha_digitavel: "756" + "0".repeat(44) };
rows.boletos = [
  {
    ...original,
    id: "00000000-0000-4000-8000-000000000400",
    banco: "sicredi",
    nosso_numero: "600000101",
    status: "registrado",
    valor: 100,
  },
  {
    ...original,
    id: "sicoob-fixture",
    banco: "sicoob",
    nosso_numero: "3858",
    status: "registrado",
    valor: 300,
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
        if (table === "sicredi_auto_status_247")
          body = { ativo: true, pendencias: 1, pendencias_ids_400: [rows.boletos[0].id] };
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
      const alerta = page.getByRole("region", { name: "Consulta automática Sicredi" });
      const link = alerta.getByRole("link", { name: "Ver boleto" });
      await link.waitFor({ timeout: 10000 });
      assert((await link.getAttribute("href")).includes(rows.boletos[0].id));
      assert((await alerta.innerText()).includes("600000101"));
      assert(!(await alerta.innerText()).includes("3858"));
      for (const [numero, banco] of [
        ["600000101", "Sicredi"],
        ["3858", "Sicoob"],
      ]) {
        const row = page.locator("tr").filter({ has: page.getByText(numero, { exact: true }) });
        await row.getByRole("button", { name: "Opções", exact: true }).click();
        const painel = page.getByRole("region", { name: "Ações bancárias " + banco, exact: true });
        await painel.waitFor();
        for (const acao of [
          "Consultar boleto",
          "Alterar vencimento",
          "Desconto e abatimento",
          "Cancelar cobrança bancária",
        ]) {
          const botao = painel.getByRole("button", { name: acao, exact: true });
          assert.equal(await botao.count(), 1, `${banco}: ação única ${acao}`);
          assert.equal(await botao.isEnabled(), true);
        }
        await painel.getByRole("button", { name: "Consultar boletos", exact: true }).waitFor();
        await painel.getByRole("button", { name: "Copiar linha digitável", exact: true }).waitFor();
        await painel.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `/tmp/barra-${banco}-${width}.png` });
        if (width >= 1366) {
          const linhas = await painel
            .locator("button:visible")
            .evaluateAll((buttons) => buttons.map((b) => b.getBoundingClientRect().top));
          assert(
            Math.max(...linhas) - Math.min(...linhas) < 2,
            `${banco}: todos os botões devem caber na mesma linha no computador`,
          );
        }
        assert.match(
          await painel
            .getByRole("button", { name: "Cancelar cobrança bancária", exact: true })
            .getAttribute("class"),
          /text-destructive/,
        );
        assert(
          await painel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
          "painel sem rolagem horizontal",
        );
        await painel.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `/tmp/painel-${banco}-${width}.png` });
        if (banco === "Sicredi") {
          await painel
            .getByRole("button", { name: "Cancelar cobrança bancária", exact: true })
            .click();
          const dialog = page.getByRole("alertdialog");
          await dialog.getByText(/não registra pagamento/).waitFor();
          await dialog.getByRole("textbox").fill("");
          assert.equal(
            await dialog
              .getByRole("button", { name: "Sim, cancelar cobrança bancária", exact: true })
              .isDisabled(),
            true,
          );
          await dialog.getByRole("button", { name: "Voltar", exact: true }).click();
        }
        await row.getByRole("button", { name: "Fechar", exact: true }).click();
      }
      await link.click();
      await page.getByText(/Exibindo registros relacionados/).waitFor();
      await page.getByRole("heading", { name: "Boletos emitidos · 1", exact: true }).waitFor();
      await page.getByRole("button", { name: "Limpar", exact: true }).click();
      await page.waitForURL((url) => !url.searchParams.has("boleto"));
      await page.getByRole("heading", { name: "Boletos emitidos · 2", exact: true }).waitFor();
      if (width < 640)
        await page.getByRole("button", { name: "Mostrar filtros", exact: true }).click();
      await page.getByLabel("Busca (cliente/nº)", { exact: true }).fill("3858");
      await page.getByRole("heading", { name: "Boletos emitidos · 1", exact: true }).waitFor();
      await page.locator("tr").getByText("3858", { exact: true }).waitFor();
      assert.deepEqual(errors, []);
      assert.equal(
        serverCalls.length,
        0,
        "organizar/abrir o painel não consulta nem envia instruções bancárias",
      );
      await context.close();
    }
    console.log(
      "OK: painéis dos dois bancos, ações únicas, barra única com documentos, confirmação preservada e sem novas chamadas bancárias; desktop/celular sem overflow.",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
