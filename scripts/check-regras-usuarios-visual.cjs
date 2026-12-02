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
(async () => {
  const browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  async function create(width = 1366, role = "admin") {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    const calls = [];
    let amplo = true;
    await context.addInitScript(() => {
      const original = window.setInterval;
      window.setInterval = (callback, delay, ...args) =>
        original(callback, delay === 30000 ? 1000 : delay, ...args);
    });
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
      let body = rows[table] ?? [];
      if (table === "clientes")
        body = [cliente, { id: id(22), codigo: "200", razao_social: "Novo Cliente" }];
      if (table === "pessoas") body = [pessoa];
      if (table === "centros")
        body = [
          { id: center, codigo: "1", nome: "Ferragens" },
          { id: id(11), codigo: "2", nome: "Cimentos" },
        ];
      if (table === "user_roles") body = [{ user_id: uid, role }];
      if (table === "profiles") body = [{ ...rows.profiles[0], nome: "Representante de teste" }];
      if (table === "permissoes")
        body = [
          {
            codigo: "pedidos_dispensar_limite",
            nome: "Vender acima do limite de crédito",
            grupo: "Liberações comerciais",
            modulo: "/pedidos",
            descricao: "Dispensa somente o limite",
          },
        ];
      if (table === "role_permissoes") body = [];
      // Mesmo com o módulo atribuído, representante não recebe permissão de gestão.
      if (table === "role_menus" && role === "representante")
        body = [
          { role, path: "/pedidos" },
          { role, path: "/pessoas" },
          { role, path: "/dashboard" },
        ];
      if (u.pathname.includes("/rpc/"))
        body =
          table === "meus_centros"
            ? [center]
            : Object.hasOwn(rpcs, table)
              ? rpcs[table]
              : table.startsWith("pode_")
                ? true
                : [];
      if (role === "representante" && table === "minhas_permissoes")
        body = [
          "pedidos_criar",
          "pedidos_itens_editar",
          "pedidos_confirmar",
          "pedidos_orcamentos",
          ...(amplo ? ["representantes_vendas_outros_ver"] : []),
        ];
      if (role === "representante" && table === "pedidos") {
        const atual = {
          ...rows.pedidos[0],
          data_pedido: new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }),
        };
        body = amplo
          ? [
              atual,
              {
                ...atual,
                id: id(61),
                numero: 12345679,
                cliente_id: id(22),
                representante_id: id(41),
              },
            ]
          : [atual];
      }
      if (table === "clientes_dos_pedidos_387")
        body = [cliente, { id: id(22), codigo: "200", razao_social: "Novo Cliente" }];
      if (table === "admin_permissoes_usuario_386")
        body = { papeis: ["representante"], menus: ["/pedidos"], padrao: [], excecoes: {} };
      if (table === "admin_salvar_permissoes_usuario_386") {
        calls.push({ save: JSON.parse(req.postData()) });
        body = null;
      }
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
    return {
      context,
      page,
      calls,
      errors,
      setAmplo: (v) => {
        amplo = v;
      },
    };
  }
  try {
    for (const width of [1366, 768, 390]) {
      const { context, page, calls, errors } = await create(width);
      await page.goto(base + "/usuarios", { waitUntil: "networkidle" });
      await page.getByRole("button", { name: "Papéis e regras do grupo", exact: true }).click();
      await page.getByText("Padrão de acesso por papel", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Exceções por usuário", exact: true }).click();
      await page.getByRole("combobox", { name: "Usuário para configurar" }).click();
      await page.getByRole("option", { name: "Representante de teste" }).click();
      const regra = page.getByLabel("Exceção: Vender acima do limite de crédito", { exact: true });
      await regra.waitFor();
      assert.equal(await regra.inputValue(), "herdar");
      await regra.selectOption("true");
      await page.getByText("Resultado: permitido", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Salvar exceções do usuário", exact: true }).click();
      await page.getByText("Exceções individuais atualizadas", { exact: true }).waitFor();
      const save = calls.find((c) => c.save)?.save;
      assert.equal(save._excecoes.pedidos_dispensar_limite, true);
      assert.deepEqual(save._anterior, {});
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1),
        false,
        "Página sem rolagem lateral",
      );
      assert.deepEqual(errors, []);
      await page.screenshot({ path: `/tmp/regras-usuarios-${width}.png`, fullPage: true });
      await context.close();
    }
    const teste = await create(1366, "representante");
    await teste.page.goto(base + "/pedidos", { waitUntil: "networkidle" });
    try {
      await teste.page.getByText("#12345679", { exact: true }).waitFor();
    } catch (e) {
      fs.writeFileSync(
        "/tmp/conferencia-visual-debug.json",
        JSON.stringify({
          calls: teste.calls,
          errors: teste.errors,
          text: await teste.page.locator("body").innerText(),
        }),
      );
      throw e;
    }
    const antes = teste.calls.filter((c) => c.table === "pedidos").length;
    teste.setAmplo(false);
    await teste.page.getByText("#12345679", { exact: true }).waitFor({ state: "hidden" });
    assert(
      teste.calls.filter((c) => c.table === "pedidos").length > antes,
      "Mudança de permissão refaz leitura no servidor, sem sair da tela",
    );
    assert.deepEqual(teste.errors, []);
    await teste.context.close();
    console.log(
      "OK: papéis, exceções individuais, gravação com snapshot, layouts 1366/768/390 e revogação de carteira com nova consulta sem sair da tela.",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
