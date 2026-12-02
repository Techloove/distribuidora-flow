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
      if (table === "admin_permissoes_usuario_386")
        body = { papeis: ["representante"], menus: ["/pedidos"], padrao: [], excecoes: {} };
      if (table === "admin_salvar_permissoes_usuario_386") {
        calls.push({ save: JSON.parse(req.postData()) });
        body = null;
      }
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
    console.log(
      "OK: papéis e exceções individuais, salvar override com snapshot e layout 1366/768/390 sem estouro ou erros.",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
