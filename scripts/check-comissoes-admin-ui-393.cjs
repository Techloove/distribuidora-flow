// Navegador local, autenticação e dados fictícios; nenhuma chamada ao banco real.
const { chromium } = require("playwright"),
  assert = require("node:assert/strict"),
  fs = require("node:fs");
const { uid, center, rows, rpcs, id } = require("./fixtures/mobile-layout.cjs");
const base = process.env.MOBILE_BASE_URL ?? "http://127.0.0.1:5174";
if (!["localhost", "127.0.0.1"].includes(new URL(base).hostname))
  throw Error("Use somente servidor local");
(async () => {
  const browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  try {
    for (const [width, role, permitido] of [
      [1366, "gestor", false],
      [390, "admin", true],
      [768, "admin", true],
    ]) {
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        hasTouch: width < 1000,
        isMobile: width < 1000,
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
      await context.addInitScript((center) => localStorage.setItem("erp.centro", center), center);
      const outro = id(991);
      const consultas = { detalhe: 0, metas: 0, pagamentos: 0, proporcional: 0, ajustes: 0 };
      let falha = false;
      const gravacoes = [];
      let somenteAdmin = true;
      const alteracoes = [];
      const linha = {
        comissao_id: id(600),
        pedido_id: id(601),
        pedido_numero: 42,
        representante_id: id(40),
        representante: "Vendedor teste",
        cliente_id: id(20),
        cliente: "Cliente teste",
        centro_id: center,
        centro: "Ferragens",
        base_calculo: 100,
        percentual: 5,
        valor: 5,
        status: "prevista",
        data_competencia: "2026-11-20",
        mes: "2026-11",
        pagamento_id: null,
      };
      await context.route("**/*", async (route) => {
        const req = route.request(),
          u = new URL(req.url());
        if (["localhost", "127.0.0.1"].includes(u.hostname)) return route.continue();
        if (u.hostname !== "mobile-fixture.supabase.co") return route.abort();
        const nome = u.pathname.split("/").pop();
        let body = rows[nome] ?? [];
        if (u.pathname.includes("/rpc/"))
          body =
            rpcs[nome] ??
            (nome === "meus_centros" ? [center, outro] : nome.startsWith("pode_") ? true : []);
        if (nome === "minhas_permissoes")
          body = !somenteAdmin || role === "admin" ? ["comissoes_pagar"] : [];
        if (nome === "admin_regra_comissoes_393") body = somenteAdmin;
        if (nome === "admin_salvar_regra_comissoes_393") {
          const p = JSON.parse(req.postData());
          assert.equal(p._anterior, somenteAdmin);
          alteracoes.push(p);
          somenteAdmin = p._somente_admin;
          body = null;
        }
        if (nome === "prazo_padrao_loja_392") body = 15;
        if (nome === "pagar_comissoes") {
          gravacoes.push(JSON.parse(req.postData()));
          body = id(900);
        }
        if (nome === "user_roles") body = [{ role }];
        if (nome === "role_menus")
          body = [
            { role, path: "/comissoes" },
            { role, path: "/dashboard" },
            { role, path: "/pedidos" },
            { role, path: "/formas-pagamento" },
          ];
        if (nome === "centros")
          body = [
            { id: center, nome: "Ferragens" },
            { id: outro, nome: "Cimento" },
          ];
        if (nome === "vw_comissoes_detalhe") {
          consultas.detalhe++;
          if (falha)
            return route.fulfill({
              status: 500,
              contentType: "application/json",
              body: JSON.stringify({
                code: "57014",
                message: "canceling statement due to statement timeout",
              }),
            });
          body = u.searchParams.get("centro_id") === "eq." + outro ? [] : [linha];
        }
        if (nome === "vw_comissoes_resumo" || nome === "resumo_comissoes_loja_295") {
          consultas.metas++;
          body = [];
        }
        if (nome === "comissao_pagamentos") {
          consultas.pagamentos++;
          body = [];
        }
        if (nome === "vw_comissao_proporcional_217") {
          consultas.proporcional++;
          body = [];
        }
        if (nome === "comissao_ajustes") {
          consultas.ajustes++;
          body = [];
        }
        if (u.pathname === "/auth/v1/user") body = { id: uid, email: "teste@example.invalid" };
        if ((req.headers().accept ?? "").includes("vnd.pgrst.object"))
          body = Array.isArray(body) ? (body[0] ?? {}) : body;
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(body),
        });
      });
      const page = await context.newPage(),
        erros = [];
      page.on("pageerror", (e) => erros.push(e.message));
      await page.goto(base + "/comissoes", { waitUntil: "domcontentloaded" });
      const main = page.getByRole("main");
      await main.getByText("42", { exact: true }).waitFor();
      await main.getByRole("button", { name: "Selecionar todas elegíveis", exact: true }).click();
      const botao = main.getByRole("button", { name: "Pagar e gerar conta a pagar", exact: true });
      assert.equal(await botao.isEnabled(), permitido);
      if (permitido) {
        await botao.click();
        await page.getByRole("button", { name: "Confirmar pagamento", exact: true }).click();
        await page
          .getByText("Pagamento registrado e conta a pagar gerada", { exact: true })
          .waitFor();
        assert.equal(gravacoes.length, 1);
        assert.deepEqual(gravacoes[0]._comissao_ids, [linha.comissao_id]);
      } else {
        assert.equal(gravacoes.length, 0);
      }
      await page.goto(base + "/usuarios", { waitUntil: "networkidle" });
      if (role === "admin") {
        await page.getByRole("button", { name: "Restrições administrativas", exact: true }).click();
        const opcao = page.getByRole("checkbox", {
          name: /Pagamento e estorno de comissões somente por administradores/,
        });
        await opcao.waitFor();
        assert(await opcao.isChecked());
        await opcao.uncheck();
        await page.getByRole("button", { name: "Salvar restrição", exact: true }).click();
        await page.getByText("Restrição administrativa salva", { exact: true }).waitFor();
        assert.equal(somenteAdmin, false);
        assert.deepEqual(alteracoes[0], { _somente_admin: false, _anterior: true });
        await page
          .getByRole("button", { name: "Salvar restrição", exact: true })
          .waitFor({ state: "visible" });
        await page.waitForFunction(() =>
          Array.from(document.querySelectorAll("button")).some(
            (b) => b.textContent === "Salvar restrição" && b.disabled,
          ),
        );
        await opcao.check();
        await page.getByRole("button", { name: "Salvar restrição", exact: true }).click();
        await page.waitForFunction(() =>
          Array.from(document.querySelectorAll("button")).some(
            (b) => b.textContent === "Salvar restrição" && b.disabled,
          ),
        );
        assert.equal(somenteAdmin, true);
        assert.deepEqual(alteracoes[1], { _somente_admin: true, _anterior: false });
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1),
          false,
        );
      } else {
        assert.equal(
          await page
            .getByRole("button", { name: "Restrições administrativas", exact: true })
            .count(),
          0,
          "Gestor não recebe edição da restrição",
        );
      }
      assert.deepEqual(erros, []);
      await context.close();
    }
    console.log(
      "OK393 UI: Gestor bloqueado, administrador permitido, configuração ativada inicialmente, salvar/desativar/reativar com snapshot; celular e tablet sem estouro.",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
