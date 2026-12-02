// Navegador local, sessão e eventos fictícios. Nenhuma escrita em banco real.
const { chromium } = require("playwright");
const { rows, uid, center, rpcs } = require("./fixtures/mobile-layout.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const base = process.env.MOBILE_BASE_URL ?? "http://127.0.0.1:5174";
if (!["127.0.0.1", "localhost"].includes(new URL(base).hostname))
  throw Error("Use apenas servidor local de teste.");
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const cliente = { id: id(20), codigo: "150", razao_social: "Cliente Exemplo", pessoa_id: id(21) };
const pessoa = { id: id(21), codigo: "197", razao_social: "Cliente Exemplo" };
const events = Array.from({ length: 251 }, (_, i) => ({
  id: id(1000 + i),
  tabela: "pedidos",
  registro_id: id(60),
  acao: i === 0 ? "update_campos" : "insert_campos",
  user_id: uid,
  responsavel: "Administrador de teste",
  created_at: new Date(Date.UTC(2026, 11, 2, 12, 0, 0) - i * 1000).toISOString(),
  detalhe:
    i === 0
      ? {
          antes: {
            cliente_id: id(20),
            centro_id: center,
            produto_id: id(50),
            preco: 10,
            status: "digitacao",
            id: id(60),
          },
          depois: {
            cliente_id: id(22),
            centro_id: id(11),
            produto_id: id(50),
            preco: 12,
            status: "confirmado",
            id: id(60),
          },
        }
      : {
          antes: {},
          depois: {
            numero: 188 + i,
            cliente_id: id(20),
            centro_id: center,
            valor: 25,
            observacoes: i === 250 ? "LOCALIZAR ANTIGO" : "Documento de teste",
            created_by: null,
          },
        },
}));
const out = "/tmp/caparao-auditoria";
fs.mkdirSync(out, { recursive: true });
(async () => {
  const browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  async function create(width = 1366, role = "admin", legado = false) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    const calls = [];
    await context.addInitScript(
      ({ uid }) =>
        localStorage.setItem(
          "sb-mobile-fixture-auth-token",
          JSON.stringify({
            access_token: "fixture-token",
            refresh_token: "fixture-refresh",
            expires_at: Math.floor(Date.now() / 1000) + 7200,
            expires_in: 7200,
            token_type: "bearer",
            user: {
              id: uid,
              email: "teste@example.invalid",
              aud: "authenticated",
              role: "authenticated",
              app_metadata: {},
              user_metadata: {},
              created_at: "2026-01-01T00:00:00Z",
            },
          }),
        ),
      { uid },
    );
    await context.route("**/*", async (route) => {
      const req = route.request(),
        u = new URL(req.url());
      if (["localhost", "127.0.0.1"].includes(u.hostname)) return route.continue();
      if (u.hostname !== "mobile-fixture.supabase.co") return route.abort();
      const table = u.pathname.split("/").pop();
      calls.push({ table, method: req.method(), query: u.searchParams.toString() });
      if (legado && table === "auditoria_consulta_382")
        return route.fulfill({ status: 404, json: { code: "PGRST205", message: "view missing" } });
      let body = rows[table] ?? [];
      if (table === "clientes")
        body = [cliente, { id: id(22), codigo: "200", razao_social: "Novo Cliente" }];
      if (table === "pessoas") body = [pessoa];
      if (table === "centros")
        body = [
          { id: center, codigo: "1", nome: "Ferragens" },
          { id: id(11), codigo: "2", nome: "Cimentos" },
        ];
      if (table === "user_roles") body = [{ role }];
      // Mesmo com o módulo atribuído, representante não recebe permissão de gestão.
      if (table === "role_menus" && role === "representante")
        body = [
          { role, path: "/auditoria" },
          { role, path: "/dashboard" },
        ];
      if (table === "auditoria" || table === "auditoria_consulta_382") {
        body = events.filter((r) => {
          if (u.searchParams.has("tabela") && u.searchParams.get("tabela") !== `eq.${r.tabela}`)
            return false;
          const tipo = r.acao === "update_campos" ? "alteracao" : "criacao";
          if (u.searchParams.has("tipo") && u.searchParams.get("tipo") !== `eq.${tipo}`)
            return false;
          const busca = u.searchParams.get("busca");
          if (
            busca &&
            !JSON.stringify(r)
              .toLowerCase()
              .includes(busca.slice(7, -1).replace(/\\([%_\\])/g, "$1"))
          )
            return false;
          return true;
        });
      }
      if (u.pathname.includes("/rpc/"))
        body =
          table === "meus_centros"
            ? [center]
            : Object.hasOwn(rpcs, table)
              ? rpcs[table]
              : table.startsWith("pode_")
                ? true
                : [];
      if (table === "auditoria_registro_384")
        body = { rows: events.slice(0, 1), proxima: false, encontrado: true };
      if (u.pathname === "/auth/v1/user") body = { id: uid, email: "teste@example.invalid" };
      if (Array.isArray(body) && !u.pathname.includes("/rpc/")) {
        const ids = u.searchParams.get("id");
        if (ids?.startsWith("in.")) {
          const values = ids.slice(4, -1).split(",");
          body = body.filter((r) => values.includes(r.id));
        }
        for (const [k, v] of u.searchParams)
          if (v.startsWith("eq."))
            body = body.filter((r) => !(k in r) || String(r[k]) === v.slice(3));
        const offset = Number(u.searchParams.get("offset") ?? 0),
          limit = Number(u.searchParams.get("limit") ?? body.length);
        body = body.slice(offset, offset + limit);
      }
      if ((req.headers().accept ?? "").includes("vnd.pgrst.object"))
        body = Array.isArray(body) ? (body[0] ?? null) : body;
      return route.fulfill({ status: 200, json: body });
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    return { context, page, calls, errors };
  }
  try {
    const { context, page, calls, errors } = await create();
    await page.goto(base + "/auditoria", { waitUntil: "networkidle" });
    await page.locator("article").first().waitFor();
    assert.equal(await page.locator("article").count(), 50);
    assert.equal(
      calls.filter((c) => ["clientes", "pessoas", "produtos_consulta_324"].includes(c.table))
        .length,
      0,
      "Referências só ao abrir detalhes",
    );
    await page.getByRole("button", { name: "Ver detalhes", exact: true }).first().click();
    let dialog = page.getByRole("dialog");
    await dialog.getByText("197 · Cliente Exemplo", { exact: true }).waitFor();
    await dialog.getByText("2 · Cimentos", { exact: true }).waitFor();
    assert.equal(await dialog.getByText("Loja", { exact: true }).count(), 1);
    assert.equal(
      await dialog.getByText("Produto", { exact: true }).count(),
      0,
      "Produto inalterado não aparece na comparação",
    );
    assert.ok((await dialog.innerText()).replace(/\u00a0/g, " ").includes("R$ 12,00"));
    assert.ok(!(await dialog.innerText()).includes(id(22)), "UUID recolhido em dados técnicos");
    await dialog.getByLabel(/Localizar campo/).fill("preço");
    assert.equal(await dialog.locator("section").count(), 1);
    await dialog.screenshot({ path: out + "/desktop-detalhes.png" });
    await dialog.getByText("Dados técnicos · códigos e registro original", { exact: true }).click();
    assert.ok((await dialog.innerText()).includes(id(22)));
    await dialog.getByRole("button", { name: "Fechar", exact: true }).click();
    const first = await page.locator("article").first().innerText();
    await page.getByRole("button", { name: "Próxima", exact: true }).click();
    await page.getByText("Página 2 · 50 evento(s)", { exact: true }).waitFor();
    assert.notEqual(await page.locator("article").first().innerText(), first);
    await page.getByLabel("Buscar no histórico", { exact: true }).fill("LOCALIZAR ANTIGO");
    await page.getByText("Página 1 · 1 evento(s)", { exact: true }).waitFor();
    assert.equal(await page.locator("article").count(), 1);
    assert.ok((await page.locator("article").innerText()).includes("438"));
    assert.ok(
      calls.filter((c) => c.table.startsWith("auditoria")).every((c) => c.method === "GET"),
    );
    assert.deepEqual(errors, []);
    await page.getByRole("button", { name: "Limpar", exact: true }).click();
    await page.getByText("Página 1 · 50 evento(s)", { exact: true }).waitFor();
    await page.getByLabel("Número do pedido", { exact: true }).fill("188");
    assert.equal(calls.filter((c) => c.table === "auditoria_registro_384").length, 0);
    await page.getByRole("button", { name: "Consultar registro", exact: true }).click();
    await page.getByText("Consultando: Pedido · 188", { exact: true }).waitFor();
    await page.getByText("Página 1 · 1 evento(s)", { exact: true }).waitFor();
    await page.getByLabel("Consultar histórico de", { exact: true }).selectOption("receber");
    await page.getByLabel("Documento financeiro", { exact: true }).fill("SN10/1");
    await page.getByRole("button", { name: "Consultar registro", exact: true }).click();
    await page.getByText("Consultando: Contas a receber · SN10/1", { exact: true }).waitFor();
    await page.getByText("Página 1 · 1 evento(s)", { exact: true }).waitFor();
    await page.getByLabel("Consultar histórico de", { exact: true }).selectOption("cliente");
    await page.getByLabel("Código do cliente", { exact: true }).fill("197");
    await page.getByRole("button", { name: "Consultar registro", exact: true }).click();
    await page.getByText("Consultando: Cliente · 197", { exact: true }).waitFor();
    await page.getByText("Página 1 · 1 evento(s)", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Limpar registro", exact: true }).click();
    await page.getByText("Página 1 · 50 evento(s)", { exact: true }).waitFor();
    await context.close();
    for (const width of [390, 768]) {
      const t = await create(width);
      await t.page.goto(base + "/auditoria", { waitUntil: "networkidle" });
      await t.page.getByRole("button", { name: "Ver detalhes", exact: true }).first().click();
      const d = t.page.getByRole("dialog");
      await d.getByText("197 · Cliente Exemplo", { exact: true }).waitFor();
      assert.ok(
        await d.evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
        `Sem rolagem horizontal no diálogo ${width}`,
      );
      assert.ok(
        await t.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        `Sem transbordamento na página ${width}`,
      );
      await d.screenshot({ path: `${out}/detalhes-${width}.png` });
      assert.deepEqual(t.errors, []);
      await t.context.close();
    }
    const legacy = await create(1366, "admin", true);
    await legacy.page.goto(base + "/auditoria", { waitUntil: "networkidle" });
    await legacy.page.getByText(/A visualização já está disponível/).waitFor();
    assert.equal(await legacy.page.locator("article").count(), 50);
    await legacy.page.getByLabel("Buscar no histórico", { exact: true }).fill("teste");
    await legacy.page
      .getByText("Nenhum evento encontrado neste filtro.", { exact: true })
      .waitFor();
    assert.equal(await legacy.page.locator("article").count(), 0);
    await legacy.context.close();
    const rep = await create(1366, "representante");
    await rep.page.goto(base + "/auditoria", { waitUntil: "networkidle" });
    await rep.page
      .getByText("Seu perfil não tem permissão para consultar a auditoria.", { exact: true })
      .waitFor();
    assert.equal(rep.calls.filter((c) => c.table.startsWith("auditoria")).length, 0);
    await rep.context.close();
    console.log(
      "OK: desktop/tablet/celular sem transbordamento, nomes e código unificado, comparação real, busca além de 200 eventos, paginação, referências sob demanda, compatibilidade sem SQL, nenhum comando de escrita e representante bloqueado.",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
