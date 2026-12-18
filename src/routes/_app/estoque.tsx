import { normalizarBuscaSelecao } from "@/lib/busca-selecao";
import { textoProdutoEstoque } from "@/lib/busca-estoque";
import { indexarPrimeiro } from "@/lib/indices-listas";
import { useListaPaginada } from "@/components/ui/lista-paginada";
import { estoqueMinimoExibido } from "@/lib/formatacao";
import { SeletorProdutoEstoque } from "@/components/seletor-produto-estoque";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { lerPaginas } from "@/lib/paginacao";
import { DepositosInventario } from "@/components/depositos-inventario";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Loader2, Printer } from "lucide-react";
import { useCallback, useMemo, useState, useEffect } from "react";
import { toast } from "sonner";

import { ErpLayout } from "@/components/erp-layout";
import { FilterBar, FilterSelect, FilterText } from "@/components/filter-bar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useCentroValido } from "@/lib/centros-acesso";
import { useSupabase } from "@/lib/supabase-provider";

export const Route = createFileRoute("/_app/estoque")({
  head: () => ({
    meta: [
      { title: "Estoque e movimentações — ERP Distribuidora" },
      {
        name: "description",
        content:
          "Saldos por produto, alertas de estoque mínimo e lançamento de entradas, saídas e ajustes de inventário.",
      },
      { property: "og:title", content: "Estoque e movimentações — ERP Distribuidora" },
      { property: "og:description", content: "Saldos, alertas e histórico de movimentos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: EstoquePage,
});

type Row = Record<string, unknown>;

function EstoquePage() {
  const { client, roles, user } = useSupabase();
  const {
    centro,
    lista: lojas,
    isLoading: centrosCarregando,
    error: centrosErro,
  } = useCentroValido();
  const [aba, setAba] = useState("movimentar");
  const queryClient = useQueryClient();
  const [filtros, setFiltros] = useState<Record<string, string>>({});
  const setF = (k: string, v: string) => setFiltros((s) => ({ ...s, [k]: v }));
  const [form, setForm] = useState({
    produto_id: "",
    tipo: "entrada",
    quantidade: "1",
    observacao: "",
  });

  const canStock =
    roles.includes("admin") ||
    roles.includes("gestor") ||
    roles.includes("estoque") ||
    roles.includes("expedicao");

  const perfil = roles.slice().sort().join(",");
  const produtos = useQuery({
    queryKey: ["produtos", "estoque", user?.id, perfil],
    staleTime: 60_000,
    enabled: !!client && !!centro,
    queryFn: async ({ signal }) => {
      return await lerPaginas<Row>((inicio, fim) =>
        client!
          .from("produtos_consulta_324")
          .select("id,codigo,descricao,unidade")
          .order("id")
          .range(inicio, fim)
          .abortSignal(signal),
      );
    },
  });

  const disponibilidade = useQuery({
    queryKey: ["estoque_disponivel", "loja", centro, user?.id, perfil],
    enabled: !!client && !!centro,
    queryFn: async ({ signal }) =>
      await lerPaginas<Row>((inicio, fim) =>
        client!
          .rpc("saldos_estoque_loja_271", { _centro: centro })
          .order("produto_id")
          .range(inicio, fim)
          .abortSignal(signal),
      ),
  });
  const minimos = useQuery({
    queryKey: ["estoque-minimos-379", centro, user?.id, perfil],
    enabled: !!client && !!centro && aba === "saldos",
    staleTime: 60_000,
    refetchInterval: aba === "saldos" ? 60_000 : false,
    queryFn: ({ signal }) =>
      lerPaginas<Row>((inicio, fim) =>
        client!
          .rpc("estoque_minimos_loja_379", { _centro: centro })
          .order("produto_id")
          .range(inicio, fim)
          .abortSignal(signal),
      ),
  });
  const minimosPorProduto = useMemo(
    () => new Map((minimos.data ?? []).map((r) => [String(r["produto_id"]), r])),
    [minimos.data],
  );
  const produtosDaLoja = useMemo(() => {
    const ids = new Set((disponibilidade.data ?? []).map((r) => String(r["produto_id"])));
    return (produtos.data ?? [])
      .filter((p) => ids.has(String(p["id"])))
      .map<Row>((p) => ({
        ...p,
        estoque_minimo: minimosPorProduto.get(String(p["id"]))?.["estoque_minimo"],
      }));
  }, [produtos.data, disponibilidade.data, minimosPorProduto]);
  useEffect(() => {
    setForm((f) => ({ ...f, produto_id: "", quantidade: "1", observacao: "" }));
  }, [centro]);
  const reservasPorProduto = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const r of disponibilidade.data ?? []) {
      const id = String(r["produto_id"]);
      mapa.set(id, (mapa.get(id) ?? 0) + Number(r["reservado"] ?? 0));
    }
    return mapa;
  }, [disponibilidade.data]);
  const reservadoProduto = (produto: unknown) => reservasPorProduto.get(String(produto));
  const movimentos = useQuery({
    queryKey: ["estoque_movimentos", centro, user?.id, perfil],
    enabled: !!client && !!centro && aba === "historico",
    queryFn: async ({ signal }) => {
      let q = client!
        .from("estoque_movimentos")
        .select("id,created_at,produto_id,tipo,quantidade,origem")
        .order("created_at", { ascending: false })
        .limit(80);
      if (centro) q = q.eq("centro_id", centro);
      const { data, error } = await q.abortSignal(signal);
      if (error) throw new Error(error.message);
      return (data ?? []) as Row[];
    },
  });

  const lancar = useMutation({
    mutationFn: async () => {
      if (!form.produto_id || !produtosDaLoja.some((p) => p["id"] === form.produto_id))
        throw new Error("Selecione um produto da loja atual");
      const qtd = Number(form.quantidade);
      if (
        form.quantidade === "" ||
        !Number.isFinite(qtd) ||
        (form.tipo === "ajuste" ? qtd < 0 : qtd <= 0)
      )
        throw new Error(
          form.tipo === "ajuste"
            ? "Informe o saldo final, zero ou maior"
            : "Informe uma quantidade maior que zero",
        );
      if (!centro) throw new Error("Selecione uma loja para movimentar o estoque");
      if (!disponibilidade.data || disponibilidade.isError || disponibilidade.isFetching)
        throw new Error("Aguarde a consulta atualizada do saldo da loja");
      const { error } =
        form.tipo === "ajuste"
          ? await client!.rpc("ajustar_saldo_estoque_374", {
              _produto_id: form.produto_id,
              _centro_id: centro,
              _saldo_final: qtd,
              _saldo_esperado: saldoProduto(form.produto_id),
              _observacao: form.observacao || null,
            })
          : await client!.rpc("lancar_movimento_estoque", {
              _produto_id: form.produto_id,
              _centro_id: centro,
              _tipo: form.tipo,
              _quantidade: qtd,
              _custo_unitario: null,
              _origem: "manual",
              _documento_id: null,
              _observacao: form.observacao || null,
            });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Movimento lançado");
      setForm((f) => ({ ...f, quantidade: "", observacao: "" }));
      for (const key of ["estoque_disponivel", "estoque_movimentos", "produtos", "deposito_saldos"])
        void queryClient.invalidateQueries({ queryKey: [key] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const mapaSaldos = useMemo(
    () =>
      new Map(
        (disponibilidade.data ?? []).map((r) => [String(r["produto_id"]), Number(r["fisico"])]),
      ),
    [disponibilidade.data],
  );
  const saldoProduto = useCallback((id: unknown) => mapaSaldos.get(String(id)) ?? 0, [mapaSaldos]);

  const produtosPorId = useMemo(
    () => indexarPrimeiro(produtos.data ?? [], (p) => p["id"]),
    [produtos.data],
  );
  const produtoName = useCallback(
    (id: unknown) => String(produtosPorId.get(id)?.["descricao"] ?? "—"),
    [produtosPorId],
  );

  const textosProdutos = useMemo(
    () => new Map((produtos.data ?? []).map((p) => [p["id"], textoProdutoEstoque(p)])),
    [produtos.data],
  );
  const produtosFiltrados = useMemo(() => {
    let list = produtosDaLoja;
    const f = filtros;
    const termo = normalizarBuscaSelecao(f["busca"] ?? "");
    if (termo) list = list.filter((p) => textosProdutos.get(p["id"])?.includes(termo));
    if (f["somenteAbaixo"] === "1") {
      list = list.filter((p) => saldoProduto(p["id"]) <= Number(p["estoque_minimo"] ?? 0));
    }
    return list;
  }, [produtosDaLoja, filtros, saldoProduto, textosProdutos]);

  const movimentosFiltrados = useMemo(() => {
    let list = movimentos.data ?? [];
    const f = filtros;
    if (f["tipo"]) list = list.filter((m) => String(m["tipo"]) === f["tipo"]);
    if (f["de"]) list = list.filter((m) => String(m["created_at"] ?? "").slice(0, 10) >= f["de"]!);
    if (f["ate"])
      list = list.filter((m) => String(m["created_at"] ?? "").slice(0, 10) <= f["ate"]!);
    const termo = normalizarBuscaSelecao(f["busca"] ?? "");
    if (termo) list = list.filter((m) => textosProdutos.get(m["produto_id"])?.includes(termo));
    return list;
  }, [movimentos.data, filtros, textosProdutos]);
  const pagina = useListaPaginada(produtosFiltrados, [centro, filtros]);

  return (
    <ErpLayout
      title="Estoque"
      description="Cada loja movimenta o próprio estoque no depósito vinculado a ela."
      actions={
        aba === "saldos" || aba === "historico" ? (
          <Button variant="secondary" onClick={() => window.print()}>
            <Printer className="size-4" />
            {aba === "saldos" ? "Imprimir saldos" : "Imprimir histórico"}
          </Button>
        ) : undefined
      }
    >
      <div className="space-y-6">
        {disponibilidade.error && (
          <p role="alert" className="text-sm text-destructive">
            Não foi possível consultar o estoque da loja. Confira a fase271 no Supabase e atualize a
            página.
          </p>
        )}
        <Tabs value={aba} onValueChange={setAba} className="space-y-5">
          <TabsList
            className="h-auto w-full flex-wrap justify-start gap-1"
            aria-label="Opções de estoque"
          >
            <TabsTrigger value="movimentar">Movimentar</TabsTrigger>
            <TabsTrigger value="saldos">Consultar saldos</TabsTrigger>
            <TabsTrigger value="historico">Histórico</TabsTrigger>
            <TabsTrigger value="depositos">Depósitos e inventário</TabsTrigger>
          </TabsList>
          <TabsContent value="movimentar" className="space-y-4">
            {!centro && (
              <p className="rounded-lg border p-3 text-sm">
                Selecione a loja para consultar e movimentar o estoque dela.
              </p>
            )}
            <form
              className="mx-auto max-w-3xl space-y-5 rounded-xl border bg-card p-5"
              onSubmit={(e) => {
                e.preventDefault();
                if (!lancar.isPending) lancar.mutate();
              }}
            >
              <div>
                <h2 className="text-lg font-semibold">Movimentar estoque</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {lojas.find((l) => l.id === centro)?.nome ?? "Selecione a loja no topo"} · Escolha
                  o produto e a quantidade.
                </p>
              </div>
              <fieldset disabled={!canStock || !centro || lancar.isPending} className="space-y-5">
                <div className="space-y-2">
                  <Label>O que deseja fazer?</Label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { tipo: "entrada", nome: "Entrada" },
                      { tipo: "saida", nome: "Saída" },
                      { tipo: "ajuste", nome: "Ajuste" },
                    ].map((t) => (
                      <Button
                        key={t.tipo}
                        type="button"
                        variant={form.tipo === t.tipo ? "default" : "outline"}
                        aria-pressed={form.tipo === t.tipo}
                        onClick={() => setForm((f) => ({ ...f, tipo: t.tipo, quantidade: "" }))}
                      >
                        {t.nome}
                      </Button>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {form.tipo === "entrada"
                      ? "Acrescenta produtos ao saldo físico."
                      : form.tipo === "saida"
                        ? "Retira produtos do saldo físico. Pedidos confirmados já baixam estoque; não lance a mesma saída novamente."
                        : "Define o saldo físico final. Informe a quantidade total que deve ficar no estoque, inclusive zero."}
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="estoque-produto">Produto</Label>
                  <SeletorProdutoEstoque
                    id="estoque-produto"
                    produtos={produtosDaLoja}
                    value={form.produto_id}
                    onChange={(produto_id) => setForm((f) => ({ ...f, produto_id }))}
                    disabled={
                      !centro ||
                      disponibilidade.isPending ||
                      disponibilidade.isError ||
                      produtos.isPending ||
                      produtos.isError ||
                      lancar.isPending
                    }
                  />
                </div>
                {form.produto_id && (
                  <div className="grid grid-cols-3 gap-3 rounded-lg bg-muted/40 p-3 text-sm">
                    {[
                      { nome: "Saldo físico", valor: saldoProduto(form.produto_id) },
                      { nome: "Reservado", valor: reservadoProduto(form.produto_id) ?? 0 },
                      {
                        nome: "Disponível",
                        valor:
                          saldoProduto(form.produto_id) - (reservadoProduto(form.produto_id) ?? 0),
                      },
                    ].map((s) => (
                      <div key={s.nome}>
                        <p className="text-xs text-muted-foreground">{s.nome}</p>
                        <p className="font-semibold">
                          {disponibilidade.isPending || disponibilidade.isError ? "—" : s.valor}{" "}
                          {String(produtosPorId.get(form.produto_id)?.["unidade"] ?? "")}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="estoque-quantidade">
                      Quantidade{" "}
                      {form.tipo === "entrada"
                        ? "a adicionar"
                        : form.tipo === "saida"
                          ? "a retirar"
                          : "final em estoque"}
                    </Label>
                    <Input
                      id="estoque-quantidade"
                      type="number"
                      min={form.tipo === "ajuste" ? "0" : "0.001"}
                      step="0.001"
                      required
                      value={form.quantidade}
                      onChange={(e) => setForm((f) => ({ ...f, quantidade: e.target.value }))}
                    />
                  </div>
                </div>
                {form.produto_id &&
                  form.quantidade !== "" &&
                  Number.isFinite(Number(form.quantidade)) && (
                    <div
                      role="status"
                      className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-sm"
                    >
                      <p className="text-muted-foreground">
                        Saldo físico após{" "}
                        {form.tipo === "ajuste"
                          ? "o ajuste"
                          : form.tipo === "entrada"
                            ? "a entrada"
                            : "a saída"}
                      </p>
                      <p className="text-lg font-semibold">
                        {(form.tipo === "ajuste"
                          ? Number(form.quantidade)
                          : saldoProduto(form.produto_id) +
                            (form.tipo === "saida" ? -1 : 1) * Number(form.quantidade)
                        ).toLocaleString("pt-BR", { maximumFractionDigits: 3 })}{" "}
                        {String(produtosPorId.get(form.produto_id)?.["unidade"] ?? "")}
                      </p>
                    </div>
                  )}
                <div className="space-y-2">
                  <Label htmlFor="estoque-observacao">Observação (opcional)</Label>
                  <Textarea
                    id="estoque-observacao"
                    value={form.observacao}
                    onChange={(e) => setForm((f) => ({ ...f, observacao: e.target.value }))}
                    placeholder="Ex.: reposição recebida, avaria ou contagem do estoque"
                    rows={2}
                  />
                </div>
                <Button
                  className="w-full sm:w-auto"
                  type="submit"
                  disabled={
                    !canStock ||
                    !centro ||
                    !form.produto_id ||
                    !Number.isFinite(Number(form.quantidade)) ||
                    form.quantidade === "" ||
                    (form.tipo === "ajuste"
                      ? Number(form.quantidade) < 0
                      : Number(form.quantidade) <= 0) ||
                    disponibilidade.isFetching ||
                    lancar.isPending ||
                    centrosCarregando ||
                    disponibilidade.isError ||
                    !disponibilidade.data
                  }
                >
                  {lancar.isPending && <Loader2 className="size-4 animate-spin" />}
                  {lancar.isPending
                    ? "Registrando..."
                    : form.tipo === "entrada"
                      ? "Registrar entrada"
                      : form.tipo === "saida"
                        ? "Registrar saída"
                        : "Registrar ajuste"}
                </Button>
                {form.quantidade !== "" &&
                  (!Number.isFinite(Number(form.quantidade)) ||
                    (form.tipo === "ajuste"
                      ? Number(form.quantidade) < 0
                      : Number(form.quantidade) <= 0)) && (
                    <p role="status" className="text-xs text-destructive">
                      {form.tipo === "ajuste"
                        ? "Informe o saldo final, zero ou maior."
                        : "Informe uma quantidade maior que zero."}
                    </p>
                  )}
                {!form.produto_id && (
                  <p className="text-xs text-muted-foreground">
                    Selecione um produto para continuar.
                  </p>
                )}
              </fieldset>
              {!canStock && (
                <p className="text-sm text-muted-foreground">
                  Seu perfil permite consultar o estoque. Lançamentos exigem permissão de estoque,
                  expedição, gestor ou administrador.
                </p>
              )}
              {(produtos.error || centrosErro) && (
                <p role="alert" className="text-sm text-destructive">
                  {(produtos.error ?? centrosErro)?.message}
                </p>
              )}
            </form>
          </TabsContent>
          <TabsContent value="saldos" className="space-y-4">
            <FilterBar onClear={() => setFiltros({})}>
              <FilterText
                label="Buscar produto"
                value={filtros["busca"] ?? ""}
                onChange={(v) => setF("busca", v)}
              />
              <FilterSelect
                label="Estoque"
                value={filtros["somenteAbaixo"] ?? ""}
                onChange={(v) => setF("somenteAbaixo", v)}
                options={[{ value: "1", label: "Abaixo do mínimo" }]}
                allLabel="Todos os produtos"
              />
            </FilterBar>{" "}
            <div className="print-area">
              <h2 className="mb-2 text-sm font-semibold text-foreground">
                Estoque da loja por produto
              </h2>
              <p className="mb-3 text-sm text-muted-foreground">
                Mínimo automático: média dos últimos{" "}
                {String(minimos.data?.[0]?.["periodo_dias"] ?? "—")} dias ×{" "}
                {String(minimos.data?.[0]?.["cobertura_dias"] ?? "—")} dias de cobertura. Ajuste os
                períodos em Lojas → Regras da loja. Produtos sem vendas no período têm mínimo zero.
              </p>
              <div className="rounded-lg border border-border bg-card">
                {pagina.controles}
                {produtos.isLoading ||
                disponibilidade.isLoading ||
                minimos.isLoading ||
                centrosCarregando ? (
                  <div className="py-10 text-center text-sm text-muted-foreground">
                    Carregando...
                  </div>
                ) : produtos.isError ||
                  disponibilidade.isError ||
                  minimos.isError ||
                  centrosErro ? (
                  <p role="alert" className="p-6 text-sm text-destructive">
                    {
                      (produtos.error ?? disponibilidade.error ?? minimos.error ?? centrosErro)
                        ?.message
                    }
                  </p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Produto</TableHead>
                        <TableHead>Un.</TableHead>
                        <TableHead className="text-right">Físico</TableHead>
                        <TableHead className="text-right">Reservado</TableHead>
                        <TableHead className="text-right">Disponível</TableHead>
                        <TableHead className="text-right">Mínimo</TableHead>
                        <TableHead>Situação</TableHead>
                        {canStock && (
                          <TableHead>
                            <span className="sr-only">Ações</span>
                          </TableHead>
                        )}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {pagina.itens.map((p) => {
                        const saldo = saldoProduto(p["id"]);
                        const baixo = saldo <= Number(p["estoque_minimo"] ?? 0);
                        return (
                          <TableRow key={String(p["id"])}>
                            <TableCell>{String(p["descricao"])}</TableCell>
                            <TableCell>{String(p["unidade"] ?? "UN")}</TableCell>
                            <TableCell className="text-right">{saldoProduto(p["id"])}</TableCell>
                            <TableCell className="text-right">
                              {disponibilidade.isError
                                ? "Indisponível"
                                : (reservadoProduto(p["id"]) ?? "…")}
                            </TableCell>
                            <TableCell className="text-right">
                              {disponibilidade.isError
                                ? "Indisponível"
                                : disponibilidade.data
                                  ? saldo - (reservadoProduto(p["id"]) ?? 0)
                                  : "…"}
                            </TableCell>
                            <TableCell className="text-right">
                              {estoqueMinimoExibido(p["estoque_minimo"])}
                            </TableCell>
                            <TableCell
                              className={baixo ? "text-destructive" : "text-muted-foreground"}
                            >
                              {baixo ? "repor" : "ok"}
                            </TableCell>
                            {canStock && (
                              <TableCell>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => {
                                    setForm((f) => ({ ...f, produto_id: String(p["id"]) }));
                                    setAba("movimentar");
                                  }}
                                >
                                  Movimentar
                                </Button>
                              </TableCell>
                            )}
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                )}
              </div>
            </div>
          </TabsContent>
          <TabsContent value="historico" className="space-y-4">
            <FilterBar onClear={() => setFiltros({})}>
              <FilterText
                label="Busca (código ou descrição)"
                value={filtros["busca"] ?? ""}
                onChange={(v) => setF("busca", v)}
              />
              <FilterSelect
                label="Tipo de movimento"
                value={filtros["tipo"] ?? ""}
                onChange={(v) => setF("tipo", v)}
                options={[
                  { value: "entrada", label: "Entrada" },
                  { value: "saida", label: "Saída" },
                  { value: "ajuste", label: "Ajuste" },
                ]}
              />
              <FilterText
                label="Data de"
                type="date"
                value={filtros["de"] ?? ""}
                onChange={(v) => setF("de", v)}
              />
              <FilterText
                label="Data até"
                type="date"
                value={filtros["ate"] ?? ""}
                onChange={(v) => setF("ate", v)}
              />
            </FilterBar>
            <div className="print-area">
              <h2 className="mb-2 text-sm font-semibold text-foreground">Últimos movimentos</h2>
              <div className="rounded-lg border border-border bg-card">
                {movimentos.isLoading || produtos.isLoading ? (
                  <div className="py-10 text-center text-sm text-muted-foreground">
                    Carregando...
                  </div>
                ) : movimentos.isError || produtos.isError ? (
                  <div className="p-6 text-sm text-destructive">
                    {(movimentos.error ?? produtos.error)?.message}
                    <p className="mt-2 text-xs text-muted-foreground">
                      Tente atualizar a página. Se o problema continuar, solicite a conferência do
                      acesso e da versão do banco ao administrador.
                    </p>
                  </div>
                ) : movimentosFiltrados.length === 0 ? (
                  <p className="py-10 text-center text-sm text-muted-foreground">
                    Nenhum movimento registrado.
                  </p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Data</TableHead>
                        <TableHead>Produto</TableHead>
                        <TableHead>Tipo</TableHead>
                        <TableHead className="text-right">Qtd</TableHead>
                        <TableHead>Origem</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {movimentosFiltrados.map((m) => (
                        <TableRow key={String(m["id"])}>
                          <TableCell>
                            {new Date(String(m["created_at"])).toLocaleString("pt-BR", {
                              timeZone: "America/Sao_Paulo",
                            })}
                          </TableCell>
                          <TableCell>{produtoName(m["produto_id"])}</TableCell>
                          <TableCell>{String(m["tipo"])}</TableCell>
                          <TableCell className="text-right">{String(m["quantidade"])}</TableCell>
                          <TableCell>{String(m["origem"])}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </div>
            </div>
          </TabsContent>
          <TabsContent value="depositos">
            {centro && disponibilidade.isSuccess ? (
              <DepositosInventario key={centro} centro={centro} produtos={produtosDaLoja} />
            ) : (
              <p className="rounded-lg border p-4 text-sm">
                {!centro
                  ? "Selecione a loja para abrir o depósito correspondente."
                  : disponibilidade.isError
                    ? "Aplique a fase271 no Supabase e atualize a página para operar o depósito da loja."
                    : "Consultando o estoque da loja..."}
              </p>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </ErpLayout>
  );
}
