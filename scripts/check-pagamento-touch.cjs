// Teste por toque: somente fixture local, sem banco ou gravação real de pedido.
const { chromium } = require("playwright");
const { rows, uid, center, rpcs } = require("./fixtures/mobile-layout.cjs");
const assert = require("node:assert/strict");
const base = "http://127.0.0.1:5174",
  preferences = new Map(),
  serverCalls = [];
rows.formas_pagamento = Array.from({ length: 45 }, (_, i) => ({
  id: "00000000-0000-4000-8000-" + String(700 + i).padStart(12, "0"),
  nome: `Condição ${String(i + 1).padStart(2, "0")} - boleto parcelado`,
  ativo: true,
}));
(async () => {
  const browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  try {
    async function create(userId = uid, width = 1366, touch = true) {
      const context = await browser.newContext({
        viewport: { width, height: touch ? (width >= 800 ? 1180 : 844) : 900 },
        hasTouch: touch,
        isMobile: touch,
      });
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
            return route.abort();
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

    for (const width of [390, 820]) {
      const { context, page } = await create(uid, width);
      page.setDefaultTimeout(15000);
      await page.goto(base + "/pedidos", { waitUntil: "networkidle" });
      await page.getByRole("button", { name: "Novo Pedido", exact: true }).click();
      const dialog = page.getByRole("dialog");
      const field = dialog.getByRole("combobox", { name: /Forma de pagamento/ });
      await field.click();
      const list = page.getByRole("listbox", { name: /Forma de pagamento/ });
      await list.waitFor();
      const before = await list.evaluate((e) => ({
        top: e.scrollTop,
        height: e.clientHeight,
        full: e.scrollHeight,
      }));
      const box = await list.boundingBox();
      const cdp = await context.newCDPSession(page);
      const x = box.x + box.width / 2,
        y = box.y + box.height - 25,
        distance = Math.min(180, box.height - 50);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      for (let i = 1; i <= 10; i++) {
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x, y: y - (distance * i) / 10 }],
        });
        await page.waitForTimeout(25);
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await page.waitForTimeout(300);
      const after = await list.evaluate((e) => e.scrollTop);
      console.log(JSON.stringify({ width, before, after }));
      await page.screenshot({ path: `/tmp/pagamento-touch-${width}.png` });
      assert(before.full > before.height, "lista precisa transbordar para testar rolagem");
      assert(after > before.top + 40, "gesto precisa rolar as opções");
      assert.equal(await field.inputValue(), "");
      await page.getByRole("option", { name: /Condição 20/ }).scrollIntoViewIfNeeded();
      await page.getByRole("option", { name: /Condição 20/ }).tap();
      assert.match(await field.inputValue(), /Condição 20/);
      await context.close();
    }
    const desktop = await create(uid, 1366, false);
    await desktop.page.goto(base + "/pedidos", { waitUntil: "networkidle" });
    await desktop.page.getByRole("button", { name: "Novo Pedido", exact: true }).click();
    const dialog = desktop.page.getByRole("dialog");
    const field = dialog.getByRole("combobox", { name: /Forma de pagamento/ });
    await field.click();
    const list = desktop.page.getByRole("listbox", { name: /Forma de pagamento/ });
    await list.hover();
    await desktop.page.mouse.wheel(0, 300);
    await desktop.page.waitForTimeout(300);
    assert((await list.evaluate((e) => e.scrollTop)) > 40, "roda do mouse deve rolar a lista");
    await field.fill("Condição 44");
    await field.press("ArrowDown");
    await field.press("Enter");
    assert.match(await field.inputValue(), /Condição 44/);
    await field.click();
    await field.press("Escape");
    assert.equal(await dialog.isVisible(), true, "Escape fecha somente a lista");
    await desktop.context.close();
    assert.equal(serverCalls.length, 0, "teste não deve enviar pedidos ou instruções ao servidor");
    console.log("OK: rolagem nativa por toque e seleção de pagamento em celular e tablet.");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
