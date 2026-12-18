import { indexarPrimeiro } from "@/lib/indices-listas";
import { SearchSelect } from "@/components/ui/search-select";
import { dataBr } from "@/lib/formatacao";
import { getModalidade } from "@/lib/modalidade-store";
import { Table } from "@/components/ui/table";
import { ReferenciaRegistro } from "@/components/referencia-registro";
import { RegistroEntrega } from "@/components/rotinas-distribuidora";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Printer } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { usePermissoesRotinas } from "@/lib/permissoes-rotinas";
import { lerPaginas } from "@/lib/paginacao";
import { ImprimirPedidos } from "@/components/imprimir-pedidos";
import { FilterBar, FilterSelect, FilterText } from "@/components/filter-bar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { filtrarCentro } from "@/lib/centro-store";
import { useCentroValido } from "@/lib/centros-acesso";
import { useSupabaseAnalitico as useSupabase } from "@/lib/supabase-provider";

type Row = Record<string, unknown>;

const statuses = ["todos", "pendente", "separacao", "em_rota", "entregue", "cancelada"] as const;

const statusTone = (s: string) => {
  const v = s.toLowerCase();
  if (v.startsWith("cancel")) return "bg-destructive/10 text-destructive";
  if (v === "entregue") return "bg-primary/15 text-primary";
  if (v === "em_rota") return "bg-emerald-500/15 text-emerald-600";
  if (v === "separacao") return "bg-amber-500/15 text-amber-600";
  return "bg-secondary text-secondary-foreground";
};

export function RomaneiosEntrega() {
  const { client, roles, user } = useSupabase();
  const permissoes = usePermissoesRotinas();
  const escopo = [user?.id, roles.slice().sort().join(",")];
  const { centro, isLoading: centrosCarregando, error: centrosErro } = useCentroValido();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<(typeof statuses)[number]>("todos");
  const [editing, setEditing] = useState<Row | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [filtros, setFiltros] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const setF = (k: string, v: string) => setFiltros((s) => ({ ...s, [k]: v }));

  const canShip = permissoes.pode("entregas_operar");
  useEffect(() => {
    setEditing(null);
    setSelected(null);
  }, [centro, user?.id, canShip]);

  const expedicoes = useQuery({
    queryKey: [...["expedicoes", ...escopo, centro], getModalidade()],
    refetchInterval: 30_000,
    enabled: !!client && canShip && !centrosCarregando && !centrosErro,
    queryFn: async () => {
      let q = client!.from("expedicoes").select("*");
      if (centro) q = q.eq("centro_id", centro);
      return lerPaginas<Row>((inicio, fim) =>
        q.order("numero", { ascending: false }).order("id").range(inicio, fim),
      );
    },
  });

  const pedidos = useQuery({
    queryKey: [...["pedidos", "romaneios", ...escopo, centro], getModalidade()],
    enabled: !!client && canShip && !centrosCarregando && !centrosErro,
    queryFn: async () => {
      let q = client!.from("pedidos").select("id, numero, cliente_id, status");
      if (centro) q = q.eq("centro_id", centro);
      return lerPaginas<Row>((inicio, fim) => q.order("id").range(inicio, fim));
    },
  });

  const clientes = useQuery({
    queryKey: [...["clientes", "romaneios", ...escopo, centro], getModalidade()],
    enabled: !!client && canShip && !centrosCarregando && !centrosErro,
    queryFn: async () => {
      return lerPaginas<Row>((inicio, fim) =>
        client!.from("clientes").select("id, razao_social").order("id").range(inicio, fim),
      );
    },
  });

  const transportadoras = useQuery({
    queryKey: [...["transportadoras", "romaneios", ...escopo, centro], getModalidade()],
    enabled: !!client && canShip && !centrosCarregando && !centrosErro,
    queryFn: async () => {
      const { data, error } = await client!
        .from("transportadoras")
        .select("id, razao_social")
        .order("razao_social");
      if (error) throw new Error(error.message);
      return (data ?? []) as Row[];
    },
  });

  const rotas = useQuery({
    queryKey: [...["rotas", "romaneios", ...escopo, centro], getModalidade()],
    enabled: !!client && canShip && !centrosCarregando && !centrosErro,
    queryFn: async () => {
      const { data, error } = await client!
        .from("rotas")
        .select("id, nome")
        .eq("ativo", true)
        .order("nome");
      if (error) throw new Error(error.message);
      return (data ?? []) as Row[];
    },
  });

  const pedidosPorId = useMemo(
    () => indexarPrimeiro(pedidos.data ?? [], (p) => p["id"]),
    [pedidos.data],
  );
  const clientesPorId = useMemo(
    () => indexarPrimeiro(clientes.data ?? [], (c) => c["id"]),
    [clientes.data],
  );
  const transportadorasPorId = useMemo(
    () => indexarPrimeiro(transportadoras.data ?? [], (t) => t["id"]),
    [transportadoras.data],
  );
  const pedidoLabel = useCallback(
    (id: unknown) => {
      const p = pedidosPorId.get(id);
      if (!p) return "—";
      const cli = clientesPorId.get(p["cliente_id"]);
      return `#${String(p["numero"])} · ${String(cli?.["razao_social"] ?? "—")}`;
    },
    [pedidosPorId, clientesPorId],
  );

  const rows = useMemo(() => {
    let list = filtrarCentro(expedicoes.data ?? [], centro);
    if (status !== "todos") list = list.filter((r) => r["status"] === status);
    const f = filtros;
    if (f["rota"]) list = list.filter((r) => String(r["rota_id"] ?? "") === f["rota"]);
    if (f["de"]) list = list.filter((r) => String(r["previsao_entrega"] ?? "") >= f["de"]!);
    if (f["ate"]) list = list.filter((r) => String(r["previsao_entrega"] ?? "") <= f["ate"]!);
    const termo = (f["busca"] ?? "").trim().toLowerCase();
    if (termo) {
      list = list.filter((r) => pedidoLabel(r["pedido_id"]).toLowerCase().includes(termo));
    }
    return list;
  }, [expedicoes.data, status, centro, filtros, pedidoLabel]);

  const totals = useMemo(() => {
    const list = expedicoes.data ?? [];
    return {
      pendentes: list.filter((r) => r["status"] === "pendente").length,
      rota: list.filter((r) => r["status"] === "em_rota").length,
      entregues: list.filter((r) => r["status"] === "entregue").length,
    };
  }, [expedicoes.data]);

  const salvar = useMutation({
    mutationFn: async () => {
      const { error } = await client!.rpc("atualizar_dados_expedicao", {
        _id: editing!["id"] as string,
        _transportadora_id: form["transportadora_id"] || null,
        _motorista: form["motorista"] || null,
        _placa: form["placa"] || null,
        _previsao_entrega: form["previsao_entrega"] || null,
        _volumes: Number(form["volumes"] || 1),
        _peso_kg: Number(form["peso_kg"] || 0),
        _rota_id: form["rota_id"] || null,
        _romaneio: form["romaneio"] || null,
        _observacoes: form["observacoes"] || null,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Dados de transporte salvos");
      setEditing(null);
      queryClient.invalidateQueries({ queryKey: ["expedicoes"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const transportadoraLabel = (id: unknown) =>
    String(transportadorasPorId.get(id)?.["razao_social"] ?? "—");

  function openEdit(r: Row) {
    setEditing(r);
    setForm({
      transportadora_id: String(r["transportadora_id"] ?? ""),
      motorista: String(r["motorista"] ?? ""),
      placa: String(r["placa"] ?? ""),
      previsao_entrega: String(r["previsao_entrega"] ?? ""),
      volumes: String(r["volumes"] ?? 1),
      peso_kg: String(r["peso_kg"] ?? 0),
      rota_id: String(r["rota_id"] ?? ""),
      observacoes: String(r["observacoes"] ?? ""),
      romaneio: String(r["romaneio"] ?? ""),
    });
  }

  if (!canShip)
    return (
      <p role="status">
        {permissoes.carregando
          ? "Verificando acesso…"
          : "Sem permissão para consultar os romaneios."}
      </p>
    );
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Consulte os romaneios, dados de transporte e histórico de ocorrências. O despacho é feito em
        Cargas de entrega e o recebimento na aba Entregas.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => window.print()}>
          <Printer className="size-4" /> Imprimir lista
        </Button>
        <ImprimirPedidos
          pedidoIds={rows.map((r) => String(r["pedido_id"]))}
          label="Imprimir pedidos"
        />
      </div>
      <div className="space-y-4">
        {centrosErro && (
          <p role="alert" className="text-destructive">
            {centrosErro.message}
          </p>
        )}
        <FilterBar onClear={() => setFiltros({})}>
          <FilterText
            label="Busca (nº pedido/cliente)"
            value={filtros["busca"] ?? ""}
            onChange={(v) => setF("busca", v)}
          />
          <FilterSelect
            label="Rota"
            value={filtros["rota"] ?? ""}
            onChange={(v) => setF("rota", v)}
            options={(rotas.data ?? []).map((r) => ({
              value: String(r["id"]),
              label: String(r["nome"]),
            }))}
          />
          <FilterText
            label="Previsão de"
            type="date"
            value={filtros["de"] ?? ""}
            onChange={(v) => setF("de", v)}
          />
          <FilterText
            label="Previsão até"
            type="date"
            value={filtros["ate"] ?? ""}
            onChange={(v) => setF("ate", v)}
          />
        </FilterBar>

        <div className="grid grid-cols-3 gap-2 sm:max-w-xl">
          {[
            { label: "Aguardando separação", value: String(totals.pendentes) },
            { label: "Em rota", value: String(totals.rota) },
            { label: "Entregues", value: String(totals.entregues) },
          ].map((k) => (
            <div key={k.label} className="rounded-lg border border-border bg-card px-3 py-2">
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{k.label}</p>
              <p className="truncate text-sm font-semibold">{k.value}</p>
            </div>
          ))}
        </div>

        <div className="no-print flex flex-wrap gap-1.5">
          {statuses.map((s) => (
            <button
              key={s}
              onClick={() => setStatus(s)}
              className={`rounded-full px-2.5 py-1 text-[11px] capitalize transition-colors ${
                status === s
                  ? "bg-primary text-primary-foreground"
                  : s === "todos"
                    ? "bg-muted text-muted-foreground hover:bg-accent"
                    : `${statusTone(s)} hover:opacity-80`
              }`}
            >
              {s.replace(/_/g, " ")} (
              {s === "todos"
                ? (expedicoes.data ?? []).length
                : (expedicoes.data ?? []).filter((r) => r["status"] === s).length}
              )
            </button>
          ))}
        </div>

        <p className="text-xs text-muted-foreground">{rows.length} romaneio(s) no filtro</p>

        <div className="print-area overflow-x-auto rounded-lg border border-border bg-card">
          {expedicoes.isLoading ? (
            <div className="space-y-2 p-3">
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} className="h-10 animate-pulse rounded-md bg-muted" />
              ))}
            </div>
          ) : expedicoes.isError ? (
            <div className="p-6 text-sm text-destructive">
              {(expedicoes.error as Error).message}
              <p className="mt-2 text-xs text-muted-foreground">
                Rode <code>db/fase4_logistica_relatorios.sql</code> no SQL Editor do Supabase.
              </p>
            </div>
          ) : rows.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted-foreground">
              Nenhuma expedição neste filtro. Confirme um pedido para gerar o romaneio.
            </p>
          ) : (
            <Table className="mobile-cards w-full min-w-[900px] text-sm">
              <thead className="border-b border-border bg-muted/40 text-[11px] uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 text-left font-medium">Romaneio</th>
                  <th className="px-4 py-2 text-left font-medium">Pedido</th>
                  <th className="px-4 py-2 text-left font-medium">Transportadora</th>
                  <th className="px-4 py-2 text-left font-medium">Previsão</th>
                  <th className="px-4 py-2 text-left font-medium">Status</th>
                  <th className="no-print px-4 py-2 text-right font-medium">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((r) => {
                  const ativo = selected === String(r["id"]);
                  return (
                    <tr
                      key={String(r["id"])}
                      onClick={() => setSelected(String(r["id"]))}
                      className={`cursor-pointer border-l-2 transition-colors ${
                        ativo
                          ? "border-l-primary bg-accent"
                          : "border-l-transparent hover:border-l-primary/40 hover:bg-accent/50"
                      }`}
                    >
                      <td data-label="Romaneio" className="px-4 py-2.5 font-semibold">
                        #{String(r["numero"])}
                      </td>
                      <td data-label="Pedido" className="max-w-[320px] truncate px-4 py-2.5">
                        <ReferenciaRegistro tipo="pedido" id={r["pedido_id"]}>
                          #{String(pedidosPorId.get(r["pedido_id"])?.["numero"] ?? "—")}
                        </ReferenciaRegistro>
                        {" · "}
                        <ReferenciaRegistro tipo="clientePedido" id={r["pedido_id"]}>
                          {pedidoLabel(r["pedido_id"]).split(" · ").slice(1).join(" · ") || "—"}
                        </ReferenciaRegistro>
                      </td>
                      <td data-label="Transportadora" className="px-4 py-2.5">
                        {transportadoraLabel(r["transportadora_id"])}
                      </td>
                      <td data-label="Previsão" className="px-4 py-2.5">
                        {dataBr(r["previsao_entrega"])}
                      </td>
                      <td data-label="Status" className="px-4 py-2.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] capitalize ${statusTone(String(r["status"]))}`}
                        >
                          {String(r["status"]).replace(/_/g, " ")}
                        </span>
                      </td>
                      <td data-label="Ações" className="no-print space-x-2 px-4 py-2.5 text-right">
                        <ImprimirPedidos pedidoIds={[String(r["pedido_id"])]} compact />
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={
                            !canShip || r["status"] === "entregue" || r["status"] === "cancelada"
                          }
                          onClick={(e) => {
                            e.stopPropagation();
                            openEdit(r);
                          }}
                        >
                          Transporte
                        </Button>
                        {canShip && <RegistroEntrega expedicao={r} />}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </div>

        {!canShip ? (
          <p className="text-xs text-muted-foreground">
            A consulta e os dados de transporte dependem da permissão de Entregas.
          </p>
        ) : null}
      </div>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Dados de transporte</DialogTitle>
            <DialogDescription>
              Romaneio #{String(editing?.["numero"] ?? "")} — transportadora, motorista e volumes.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Transportadora</Label>
              <SearchSelect
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={form["transportadora_id"] ?? ""}
                onChange={(e) => setForm({ ...form, transportadora_id: e.target.value })}
              >
                <option value="">—</option>
                {(transportadoras.data ?? []).map((t) => (
                  <option key={String(t["id"])} value={String(t["id"])}>
                    {String(t["razao_social"])}
                  </option>
                ))}
              </SearchSelect>
            </div>
            <div className="space-y-1.5">
              <Label>Rota</Label>
              <SearchSelect
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={form["rota_id"] ?? ""}
                onChange={(e) => setForm({ ...form, rota_id: e.target.value })}
              >
                <option value="">—</option>
                {(rotas.data ?? []).map((r) => (
                  <option key={String(r["id"])} value={String(r["id"])}>
                    {String(r["nome"])}
                  </option>
                ))}
              </SearchSelect>
            </div>
            <div className="space-y-1.5">
              <Label>Nº do romaneio</Label>
              <Input
                value={form["romaneio"] ?? ""}
                onChange={(e) => setForm({ ...form, romaneio: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Motorista</Label>
              <Input
                value={form["motorista"] ?? ""}
                onChange={(e) => setForm({ ...form, motorista: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Placa</Label>
              <Input
                value={form["placa"] ?? ""}
                onChange={(e) => setForm({ ...form, placa: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Previsão de entrega</Label>
              <Input
                type="date"
                value={form["previsao_entrega"] ?? ""}
                onChange={(e) => setForm({ ...form, previsao_entrega: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Volumes</Label>
              <Input
                type="number"
                value={form["volumes"] ?? ""}
                onChange={(e) => setForm({ ...form, volumes: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Peso (kg)</Label>
              <Input
                type="number"
                step="0.001"
                value={form["peso_kg"] ?? ""}
                onChange={(e) => setForm({ ...form, peso_kg: e.target.value })}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Observações</Label>
              <Input
                value={form["observacoes"] ?? ""}
                onChange={(e) => setForm({ ...form, observacoes: e.target.value })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>
              Cancelar
            </Button>
            <Button onClick={() => salvar.mutate()} disabled={salvar.isPending}>
              {salvar.isPending ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
