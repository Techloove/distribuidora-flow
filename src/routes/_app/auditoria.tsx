import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ArrowRight, Clock3, Eye, Loader2, Printer, RefreshCw, UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import { ErpLayout } from "@/components/erp-layout";
import { FilterBar, FilterSelect, FilterText } from "@/components/filter-bar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useSupabase } from "@/lib/supabase-provider";
import { dataHoraBr } from "@/lib/formatacao";
import {
  acaoAuditoria,
  campoTecnicoAuditoria,
  chaveReferenciaAuditoria,
  detalhesAuditoria,
  MODULOS_AUDITORIA,
  moduloAuditoria,
  nomeReferenciaAuditoria,
  objetoAuditoria,
  referenciasEventoAuditoria,
  REFERENCIAS_AUDITORIA,
  rotuloAuditoria,
  textoValorAuditoria,
  tipoAuditoria,
  uuidAuditoria,
  TIPOS_AUDITORIA,
  type EventoAuditoria,
} from "@/lib/auditoria-apresentacao";

export const Route = createFileRoute("/_app/auditoria")({
  head: () => ({
    meta: [
      { title: "Auditoria — ERP Distribuidora" },
      {
        name: "description",
        content:
          "Consulte quem criou, alterou ou excluiu registros e compare os valores antes e depois.",
      },
    ],
  }),
  component: AuditoriaPage,
});
const TAMANHO = 50;
const COLUNAS = "id,tabela,registro_id,acao,detalhe,user_id,created_at";
const CORES = {
  criacao: "border-emerald-200 bg-emerald-50 text-emerald-900",
  alteracao: "border-blue-200 bg-blue-50 text-blue-900",
  exclusao: "border-red-200 bg-red-50 text-red-900",
  operacao: "border-slate-200 bg-slate-50 text-slate-900",
};
type Filtros = { busca?: string; tabela?: string; tipo?: string; de?: string; ate?: string };
const limparBusca = (v: string) => v.trim().replace(/[\\%_]/g, (c) => `\\${c}`);
function AuditoriaPage() {
  const { client, canManage, user } = useSupabase();
  const [filtros, setFiltros] = useState<Filtros>({});
  const [consulta, setConsulta] = useState({ filtros: {} as Filtros, pagina: 0 });
  const [registroDigitado, setRegistroDigitado] = useState({ tipo: "pedido", codigo: "" });
  const [registro, setRegistro] = useState<{ tipo: string; codigo: string } | null>(null);
  const tiposRegistro: Record<string, string> = {
    pedido: "Pedido",
    cliente: "Cliente",
    receber: "Contas a receber",
    pagar: "Contas a pagar",
  };
  const [evento, setEvento] = useState<EventoAuditoria | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setConsulta({ filtros, pagina: 0 }), 350);
    return () => clearTimeout(timer);
  }, [filtros]);
  const f = consulta.filtros;
  const datasInvalidas = !!(f.de && f.ate && f.de > f.ate);
  const logs = useQuery({
    queryKey: ["auditoria-visual", user?.id, consulta, registro],
    enabled: !!client && canManage && !datasInvalidas,
    queryFn: async ({ signal }) => {
      if (registro) {
        const { data, error } = await client!
          .rpc("auditoria_registro_384", {
            _tipo: registro.tipo,
            _codigo: registro.codigo,
            _pagina: consulta.pagina,
            _filtros: f,
          })
          .abortSignal(signal);
        if (error) {
          if (["PGRST202", "42883"].includes(error.code))
            throw new Error(
              "Aplique db/fase384_auditoria_por_registro.sql no Supabase para consultar a trilha por registro.",
            );
          throw new Error(error.message);
        }
        const resultado = data as {
          rows: EventoAuditoria[];
          proxima: boolean;
          encontrado: boolean;
        };
        return {
          rows: resultado.rows,
          proxima: resultado.proxima,
          legado: false,
          encontrado: resultado.encontrado,
        };
      }
      const ler = async (legado: boolean) => {
        let q = client!
          .from(legado ? "auditoria" : "auditoria_consulta_382")
          .select(legado ? COLUNAS : `${COLUNAS},responsavel`)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false });
        if (f.tabela) q = q.eq("tabela", f.tabela);
        if (f.tipo) {
          const acoes = [
            "insert",
            "insert_campos",
            "update",
            "update_campos",
            "delete",
            "delete_campos",
          ];
          if (!legado) q = q.eq("tipo", f.tipo);
          else if (f.tipo === "operacao") q = q.not("acao", "in", `(${acoes.join(",")})`);
          else
            q = q.in(
              "acao",
              f.tipo === "criacao"
                ? acoes.slice(0, 2)
                : f.tipo === "alteracao"
                  ? acoes.slice(2, 4)
                  : acoes.slice(4),
            );
        }
        if (f.de) q = q.gte("created_at", `${f.de}T00:00:00-03:00`);
        if (f.ate) q = q.lte("created_at", `${f.ate}T23:59:59.999999-03:00`);
        if (!legado && f.busca?.trim())
          q = q.ilike("busca", `%${limparBusca(f.busca.toLowerCase())}%`);
        return q
          .range(consulta.pagina * TAMANHO, (consulta.pagina + 1) * TAMANHO)
          .abortSignal(signal);
      };
      let result = await ler(false);
      const legado = ["PGRST205", "42P01"].includes(result.error?.code ?? "");
      if (legado) {
        // Sem a view instalada não simula uma busca global filtrando só esta página.
        if (f.busca?.trim()) return { rows: [] as EventoAuditoria[], proxima: false, legado: true };
        result = await ler(true);
      }
      if (result.error) throw new Error(result.error.message);
      const data = (result.data ?? []) as unknown as EventoAuditoria[];
      const rows = data.slice(0, TAMANHO);
      if (legado) {
        const ids = [...new Set(rows.map((r) => r.user_id).filter((v): v is string => !!v))];
        if (ids.length) {
          const { data: profiles } = await client!
            .from("profiles")
            .select("id,nome")
            .in("id", ids)
            .abortSignal(signal);
          const nomes = new Map((profiles ?? []).map((p) => [String(p.id), String(p.nome)]));
          rows.forEach((r) => {
            r.responsavel = nomes.get(r.user_id ?? "") ?? null;
          });
        }
      }
      return { rows, proxima: data.length > TAMANHO, legado };
    },
  });
  const rows = logs.data?.rows ?? [];
  const setF = (k: string, v: string) => setFiltros((s) => ({ ...s, [k]: v }));
  return (
    <ErpLayout
      title="Auditoria"
      description="Entenda quem fez cada ação e confira o que mudou. Consulta disponível para administradores e gestores."
      actions={
        canManage ? (
          <>
            <Button
              variant="secondary"
              disabled={logs.isFetching}
              onClick={() => void logs.refetch()}
            >
              <RefreshCw className="size-4" /> Atualizar
            </Button>
            <Button variant="secondary" onClick={() => window.print()}>
              <Printer className="size-4" /> Imprimir página
            </Button>
          </>
        ) : undefined
      }
    >
      {!canManage ? (
        <p className="rounded-lg border bg-card p-6 text-sm">
          Seu perfil não tem permissão para consultar a auditoria.
        </p>
      ) : (
        <div className="space-y-4">
          <form
            className="no-print rounded-xl border bg-card p-4 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!registroDigitado.codigo.trim()) return;
              setConsulta((s) => ({ ...s, pagina: 0 }));
              setRegistro({ tipo: registroDigitado.tipo, codigo: registroDigitado.codigo.trim() });
            }}
          >
            <h2 className="font-semibold">Histórico de um registro</h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[180px_1fr_auto_auto] sm:items-end">
              <label className="space-y-1 text-sm">
                <span>Consultar histórico de</span>
                <select
                  aria-label="Consultar histórico de"
                  className="h-10 w-full rounded-xl border bg-background px-3"
                  value={registroDigitado.tipo}
                  onChange={(e) => setRegistroDigitado((s) => ({ ...s, tipo: e.target.value }))}
                >
                  {Object.entries(tiposRegistro).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-sm">
                <span>
                  {registroDigitado.tipo === "pedido"
                    ? "Número do pedido"
                    : registroDigitado.tipo === "cliente"
                      ? "Código do cliente"
                      : "Documento financeiro"}
                </span>
                <Input
                  required
                  maxLength={100}
                  value={registroDigitado.codigo}
                  placeholder={
                    registroDigitado.tipo === "pedido"
                      ? "Ex.: 188"
                      : registroDigitado.tipo === "cliente"
                        ? "Ex.: 197"
                        : "Ex.: SN10 ou SN10/1"
                  }
                  onChange={(e) => setRegistroDigitado((s) => ({ ...s, codigo: e.target.value }))}
                />
              </label>
              <Button type="submit" disabled={logs.isFetching}>
                Consultar registro
              </Button>
              {registro && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setRegistro(null);
                    setConsulta((s) => ({ ...s, pagina: 0 }));
                  }}
                >
                  Limpar registro
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Reúne os eventos registrados do cadastro e dos documentos vinculados, inclusive itens
              e lançamentos financeiros. Os filtros abaixo continuam aplicados. Documentos
              financeiros sem a parcela consultam todas as parcelas com o mesmo documento.
            </p>
            {registro && (
              <p role="status" className="text-sm font-medium">
                Consultando: {tiposRegistro[registro.tipo]} · {registro.codigo}
              </p>
            )}
            {registro && logs.data && "encontrado" in logs.data && !logs.data.encontrado && (
              <p className="text-sm text-muted-foreground">
                Registro não localizado pelo código informado nos cadastros acessíveis ou no
                histórico disponível.
              </p>
            )}
          </form>
          <FilterBar onClear={() => setFiltros({})}>
            <FilterText
              label="Buscar no histórico"
              value={filtros.busca ?? ""}
              onChange={(v) => setF("busca", v)}
            />
            <FilterSelect
              label="Módulo"
              value={filtros.tabela ?? ""}
              onChange={(v) => setF("tabela", v)}
              options={Object.entries({
                ...MODULOS_AUDITORIA,
                ...Object.fromEntries(rows.map((r) => [r.tabela, moduloAuditoria(r.tabela)])),
              })
                .map(([value, label]) => ({ value, label }))
                .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"))}
            />
            <FilterSelect
              label="Tipo de evento"
              value={filtros.tipo ?? ""}
              onChange={(v) => setF("tipo", v)}
              options={Object.entries(TIPOS_AUDITORIA).map(([value, label]) => ({ value, label }))}
            />
            <FilterText
              label="De"
              type="date"
              value={filtros.de ?? ""}
              onChange={(v) => setF("de", v)}
            />
            <FilterText
              label="Até"
              type="date"
              value={filtros.ate ?? ""}
              onChange={(v) => setF("ate", v)}
            />
          </FilterBar>
          <p className="text-xs text-muted-foreground">
            Busque por responsável ou conteúdo gravado no evento: nome, número de documento ou
            código. Os filtros consultam o histórico completo, com até 50 eventos por página.
          </p>
          {logs.data?.legado && (
            <p
              role="status"
              className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
            >
              A visualização já está disponível. Para habilitar a busca em todo o histórico, aplique{" "}
              <code>db/fase382_auditoria_consulta.sql</code> no Supabase. Enquanto isso, navegue
              pelas páginas e use os filtros de módulo, tipo e data.
            </p>
          )}
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4" aria-label="Resumo desta página">
            {Object.entries(TIPOS_AUDITORIA).map(([tipo, label]) => (
              <div
                key={tipo}
                className={`rounded-xl border p-3 ${CORES[tipo as keyof typeof CORES]}`}
              >
                <p className="text-xs">{label} · nesta página</p>
                <p className="text-xl font-semibold">
                  {logs.isLoading || logs.isError || datasInvalidas
                    ? "—"
                    : rows.filter((r) => tipoAuditoria(r.acao) === tipo).length}
                </p>
              </div>
            ))}
          </div>
          <div className="print-area space-y-3">
            {datasInvalidas ? (
              <p role="alert" className="p-4 text-sm text-destructive">
                A data final deve ser igual ou posterior à inicial.
              </p>
            ) : logs.isLoading ? (
              <p role="status" className="flex items-center justify-center gap-2 p-12 text-sm">
                <Loader2 className="size-4 animate-spin" /> Carregando histórico...
              </p>
            ) : logs.isError ? (
              <p role="alert" className="rounded-lg border p-4 text-sm text-destructive">
                Não foi possível consultar a auditoria: {(logs.error as Error).message}
              </p>
            ) : !rows.length ? (
              <p className="rounded-lg border bg-card p-10 text-center text-sm text-muted-foreground">
                Nenhum evento encontrado neste filtro.
              </p>
            ) : (
              rows.map((r) => {
                const tipo = tipoAuditoria(r.acao);
                const detalhe = detalhesAuditoria(r.detalhe);
                const campos = detalhe.alteracoes.filter((c) => !campoTecnicoAuditoria(c.campo));
                return (
                  <article key={r.id} className="min-w-0 rounded-xl border bg-card p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full border px-2 py-1 text-xs font-medium ${CORES[tipo]}`}
                          >
                            {TIPOS_AUDITORIA[tipo]}
                          </span>
                          <span className="text-sm font-medium">{moduloAuditoria(r.tabela)}</span>
                        </div>
                        <h2 className="break-words font-semibold">
                          {acaoAuditoria(r.acao)}
                          {identificacaoHistorica(r) ? ` · ${identificacaoHistorica(r)}` : ""}
                        </h2>
                        <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1">
                            <UserRound className="size-3.5" />
                            {responsavel(r)}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock3 className="size-3.5" />
                            {dataHoraBr(r.created_at)}
                          </span>
                        </p>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                          {campos
                            .filter(
                              (c) =>
                                !uuidAuditoria(c.antes) &&
                                !uuidAuditoria(c.depois) &&
                                typeof (c.depois ?? c.antes) !== "object",
                            )
                            .slice(0, 2)
                            .map((c) => (
                              <p key={c.campo} className="min-w-0 break-words">
                                <span className="font-medium">{rotuloAuditoria(c.campo)}: </span>
                                {tipo !== "criacao" && (
                                  <span className="text-muted-foreground">
                                    {textoValorAuditoria(c.antes, c.campo)}
                                    {tipo !== "exclusao" ? " → " : ""}
                                  </span>
                                )}
                                {tipo !== "exclusao" && (
                                  <span>{textoValorAuditoria(c.depois, c.campo)}</span>
                                )}
                              </p>
                            ))}
                        </div>
                        {campos.length > 0 && (
                          <p className="text-xs text-muted-foreground">
                            {campos.length} campo(s):{" "}
                            {campos
                              .slice(0, 4)
                              .map((c) => rotuloAuditoria(c.campo))
                              .join(", ")}
                            {campos.length > 4 ? "…" : ""}
                          </p>
                        )}
                      </div>
                      <Button
                        variant="secondary"
                        className="no-print shrink-0"
                        onClick={() => setEvento(r)}
                      >
                        <Eye className="size-4" /> Ver detalhes
                      </Button>
                    </div>
                  </article>
                );
              })
            )}
          </div>
          <div className="no-print flex flex-wrap items-center justify-between gap-3 text-sm">
            <p className="text-muted-foreground">
              Página {consulta.pagina + 1} · {rows.length} evento(s)
            </p>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                disabled={!consulta.pagina || logs.isFetching}
                onClick={() => setConsulta((s) => ({ ...s, pagina: s.pagina - 1 }))}
              >
                Anterior
              </Button>
              <Button
                variant="secondary"
                disabled={!logs.data?.proxima || logs.isFetching || datasInvalidas}
                onClick={() => setConsulta((s) => ({ ...s, pagina: s.pagina + 1 }))}
              >
                Próxima
              </Button>
            </div>
          </div>
          <Dialog
            open={!!evento}
            onOpenChange={(open) => {
              if (!open) setEvento(null);
            }}
          >
            <DialogContent className="max-w-5xl">
              {evento && <DetalheEvento key={evento.id} evento={evento} />}
            </DialogContent>
          </Dialog>
        </div>
      )}
    </ErpLayout>
  );
}
function responsavel(evento: EventoAuditoria) {
  return (
    evento.responsavel ||
    (evento.user_id ? "Usuário não disponível" : "Sistema / responsável não registrado")
  );
}
function identificacaoHistorica(evento: EventoAuditoria) {
  const d = objetoAuditoria(evento.detalhe);
  const snapshot = {
    ...objetoAuditoria(d["antes"] ?? d["anterior"]),
    ...objetoAuditoria(d["depois"] ?? d["novo"]),
  };
  const numero = snapshot["numero"] ?? snapshot["codigo"] ?? snapshot["documento"];
  return numero != null ? String(numero) : "";
}
function DetalheEvento({ evento }: { evento: EventoAuditoria }) {
  const { client, user } = useSupabase();
  const [buscaCampo, setBuscaCampo] = useState("");
  const detalhe = detalhesAuditoria(evento.detalhe);
  const tipo = tipoAuditoria(evento.acao);
  const refs = useQuery({
    queryKey: ["auditoria-referencias", user?.id, evento.id],
    enabled: !!client,
    staleTime: 60_000,
    queryFn: async () => {
      const nomes = new Map<string, string>();
      const pendentes: string[] = [];
      const clientesUnificados: Record<string, unknown>[] = [];
      // Apenas as referências do evento aberto, sem carregar cadastros inteiros.
      await Promise.all(
        [...referenciasEventoAuditoria(evento)].map(async ([grupo, ids]) => {
          const config = REFERENCIAS_AUDITORIA[grupo]!;
          const lista = [...ids];
          for (let i = 0; i < lista.length; i += 100) {
            const { data, error } = await client!
              .from(config.tabela)
              .select(config.campos)
              .in("id", lista.slice(i, i + 100));
            if (error) {
              pendentes.push(config.titulo);
              continue;
            }
            for (const row of (data ?? []) as unknown as Record<string, unknown>[]) {
              nomes.set(`${grupo}:${row["id"]}`, nomeReferenciaAuditoria(grupo, row));
              if (grupo === "clientes" && uuidAuditoria(row["pessoa_id"]))
                clientesUnificados.push(row);
            }
          }
        }),
      );
      // O código do cadastro unificado prevalece sobre o antigo código do cliente.
      const pessoas = [...new Set(clientesUnificados.map((c) => String(c["pessoa_id"])))];
      for (let i = 0; i < pessoas.length; i += 100) {
        const { data, error } = await client!
          .from("pessoas")
          .select("id,codigo,razao_social")
          .in("id", pessoas.slice(i, i + 100));
        if (error) {
          pendentes.push("Cadastro unificado");
          continue;
        }
        for (const p of data ?? []) {
          for (const c of clientesUnificados.filter((c) => c["pessoa_id"] === p.id))
            nomes.set(`clientes:${c["id"]}`, nomeReferenciaAuditoria("clientes", p));
        }
      }
      return { nomes, pendentes: [...new Set(pendentes)] };
    },
  });
  const campos = detalhe.alteracoes.filter((c) => !campoTecnicoAuditoria(c.campo));
  const visiveis = campos.filter((c) =>
    rotuloAuditoria(c.campo)
      .toLocaleLowerCase("pt-BR")
      .includes(buscaCampo.toLocaleLowerCase("pt-BR")),
  );
  const informacoes = Object.entries(detalhe.informacoes).filter(
    ([campo]) => !campoTecnicoAuditoria(campo),
  );
  const tituloRegistro = refs.data?.nomes.get(`${evento.tabela}:${evento.registro_id}`);
  const valor = (v: unknown, campo: string) => (
    <ValorAuditoria valor={v} campo={campo} tabela={evento.tabela} nomes={refs.data?.nomes} />
  );
  return (
    <>
      <DialogHeader>
        <DialogTitle>{acaoAuditoria(evento.acao)}</DialogTitle>
        <DialogDescription>
          {moduloAuditoria(evento.tabela)}
          {tituloRegistro
            ? ` · ${tituloRegistro}`
            : identificacaoHistorica(evento)
              ? ` · ${identificacaoHistorica(evento)}`
              : ""}
          <br />
          {responsavel(evento)} · {dataHoraBr(evento.created_at)}
        </DialogDescription>
      </DialogHeader>
      <p className="text-xs text-muted-foreground">
        Os valores abaixo são os que ficaram gravados no evento. Nomes de registros vinculados são
        consultados no cadastro atual, respeitando suas permissões.
      </p>
      {refs.isFetching && (
        <p role="status" className="text-xs text-muted-foreground">
          Identificando registros vinculados...
        </p>
      )}
      {refs.data?.pendentes.length ? (
        <p role="status" className="text-xs text-amber-800">
          Não foi possível consultar alguns nomes: {refs.data.pendentes.join(", ")}. O histórico
          original foi preservado em Dados técnicos.
        </p>
      ) : null}
      {campos.length > 0 && (
        <>
          <label className="space-y-1 text-sm">
            <span>Localizar campo ({campos.length})</span>
            <Input
              placeholder="Ex.: cliente, valor, vencimento"
              value={buscaCampo}
              onChange={(e) => setBuscaCampo(e.target.value)}
            />
          </label>
          <div className="space-y-2" aria-label="Comparação dos valores">
            {visiveis.map((c) => (
              <section key={c.campo} className="min-w-0 rounded-lg border p-3">
                <h3 className="mb-2 text-sm font-semibold">{rotuloAuditoria(c.campo)}</h3>
                <div
                  className={
                    tipo === "criacao" || tipo === "exclusao"
                      ? "min-w-0"
                      : "grid min-w-0 gap-2 sm:grid-cols-[1fr_auto_1fr]"
                  }
                >
                  {tipo !== "criacao" && (
                    <div className="min-w-0 rounded-md bg-muted/50 p-2">
                      <p className="mb-1 text-xs text-muted-foreground">
                        {tipo === "exclusao" ? "Valor antes da exclusão" : "Antes"}
                      </p>
                      {valor(c.antes, c.campo)}
                    </div>
                  )}
                  {tipo !== "criacao" && tipo !== "exclusao" && (
                    <ArrowRight className="hidden size-4 self-center text-muted-foreground sm:block" />
                  )}
                  {tipo !== "exclusao" && (
                    <div className="min-w-0 rounded-md border border-primary/15 bg-primary/5 p-2">
                      <p className="mb-1 text-xs text-muted-foreground">
                        {tipo === "criacao" ? "Valor cadastrado" : "Depois"}
                      </p>
                      {valor(c.depois, c.campo)}
                    </div>
                  )}
                </div>
              </section>
            ))}
            {!visiveis.length && (
              <p className="text-sm text-muted-foreground">Nenhum campo com esse nome.</p>
            )}
          </div>
        </>
      )}
      {informacoes.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-semibold">Informações da operação</h3>
          <dl className="grid min-w-0 gap-3 sm:grid-cols-2">
            {informacoes.map(([campo, v]) => (
              <div key={campo} className="min-w-0 rounded-lg border p-3">
                <dt className="mb-1 text-xs font-medium text-muted-foreground">
                  {rotuloAuditoria(campo)}
                </dt>
                <dd>{valor(v, campo)}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {!campos.length && !informacoes.length && (
        <p className="text-sm text-muted-foreground">
          Este evento não contém comparação de campos. Os dados disponíveis estão preservados
          abaixo.
        </p>
      )}
      <details className="min-w-0 rounded-lg border p-3">
        <summary className="cursor-pointer text-sm font-medium">
          Dados técnicos · códigos e registro original
        </summary>
        <p className="my-2 text-xs text-muted-foreground">
          Identificadores internos para conferência. Não alteram o histórico.
        </p>
        <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-all text-xs">
          {JSON.stringify(evento, null, 2)}
        </pre>
      </details>
    </>
  );
}
function ValorAuditoria({
  valor,
  campo,
  tabela,
  nomes,
  nivel = 0,
}: {
  valor: unknown;
  campo: string;
  tabela?: string;
  nomes?: Map<string, string> | undefined;
  nivel?: number;
}) {
  const chave = chaveReferenciaAuditoria(campo, valor, tabela);
  if (chave && nomes?.has(chave))
    return <span className="break-words text-sm">{nomes.get(chave)}</span>;
  if (valor && typeof valor === "object") {
    const entradas = Array.isArray(valor)
      ? valor.map((v, i) => [String(i + 1), v] as const)
      : Object.entries(valor);
    if (!entradas.length)
      return <span className="text-sm text-muted-foreground">Sem registros</span>;
    if (nivel >= 6)
      return (
        <span className="text-sm text-muted-foreground">
          Consulte o conteúdo completo em Dados técnicos.
        </span>
      );
    return (
      <details className="min-w-0">
        <summary className="cursor-pointer text-sm">
          {Array.isArray(valor) ? `${valor.length} registro(s)` : "Ver dados complementares"}
        </summary>
        <dl className="mt-2 space-y-2 border-l pl-3">
          {entradas.map(([k, v]) => (
            <div key={k} className="min-w-0">
              <dt className="text-xs font-medium text-muted-foreground">
                {Array.isArray(valor) ? `Registro ${k}` : rotuloAuditoria(k)}
              </dt>
              <dd>
                <ValorAuditoria valor={v} campo={k} nomes={nomes} nivel={nivel + 1} />
              </dd>
            </div>
          ))}
        </dl>
      </details>
    );
  }
  return <span className="break-words text-sm">{textoValorAuditoria(valor, campo)}</span>;
}
