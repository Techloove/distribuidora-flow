import { useListaPaginada } from "@/components/ui/lista-paginada";
import { usePermissoesRotinas } from "@/lib/permissoes-rotinas";
import { tabelaLeituraCadastro } from "@/lib/produtos-acesso";
import { dataBr as dataPadrao } from "@/lib/formatacao";
import {
  correspondeBuscaPreparada,
  prepararTextoBusca,
  prepararTermoBusca,
  type TextoBuscaPreparado,
} from "@/lib/busca-selecao";
import { SearchSelect } from "@/components/ui/search-select";
import { getModalidade } from "@/lib/modalidade-store";
import { brl } from "@/lib/formatacao";
import { useColumnPreferences } from "@/lib/use-column-preferences";
import { cn } from "@/lib/utils";
import { lerPaginas } from "@/lib/paginacao";
import { StatusBadge } from "@/components/status-badge";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Columns3,
  Loader2,
  Pencil,
  Plus,
  Printer,
  Trash2,
} from "lucide-react";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { FilterBar, FilterSelect, FilterText } from "@/components/filter-bar";
import { useCentro } from "@/lib/centro-store";
import { useSupabaseAnalitico as useSupabase } from "@/lib/supabase-provider";

export type FieldType =
  "text" | "email" | "number" | "date" | "select" | "checkbox" | "multicheck" | "ref";

const collator = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });

export type CrudField = {
  sortValue?: (row: Row) => number | string | null;
  name: string;
  label: string;
  type?: FieldType;
  options?: { value: string; label: string }[];
  /** Colunas booleanas exibidas como grupo de caixas de seleção (type: "multicheck"). */
  checks?: { name: string; label: string }[];
  /** Seleção de registro relacionado (type: "ref"). */
  /** emptyLabel: texto da opção vazia (ex.: "Todos os centros"). */
  ref?: { table: string; labelField: string; emptyLabel?: string };
  required?: boolean;
  step?: string;
  /** Valor monetário: exibição BRL com duas casas; armazenamento continua numérico. */
  currency?: boolean;
  inTable?: boolean;
  /** Largura no formulário: 1 = 1/4 da linha, 2 = linha inteira, padrão = metade. */
  span?: 1 | 2;
  /** Campo editável que não é gravado no banco (ex.: markup calculado). */
  virtual?: boolean;
  /** Campo gerado pelo banco (ex.: código sequencial): somente leitura e não enviado. */
  auto?: boolean;
  /** Gravado normalmente, mas não exibido na grade do formulário (ex.: preenchido por um bloco próprio). */
  hiddenInForm?: boolean;
  /** Só exibe no formulário quando este campo do form estiver marcado. */
  showIf?: string;
  /** Regra livre de exibição no formulário. */
  showWhen?: (form: Record<string, string | boolean>) => boolean;
  /** Título de seção exibido antes deste campo no formulário. */
  section?: string;
  /** Bloco próprio exibido logo depois deste campo (largura total). */
  after?: (ctx: {
    form: Record<string, string | boolean>;
    editing: Record<string, unknown> | null;
    patch: (values: Record<string, string | boolean>) => void;
    openRow: (row: Record<string, unknown>) => void;
  }) => React.ReactNode;
  /** Sugestões vindas de um cadastro padrão, sem trocar o valor textual salvo. */
  lookup?: string;
  /** Gera filtro de seleção com os valores existentes na lista. */
  filter?: boolean;
  renderValue?: (row: Row) => React.ReactNode;
};

/** Sugestões textuais vindas de um cadastro padrão. */
function LookupList({ id, table }: { id: string; table: string }) {
  const { client, user } = useSupabase();
  const query = useQuery({
    queryKey: ["lookup", table, user?.id, getModalidade()],
    staleTime: 60_000,
    enabled: !!client,
    queryFn: async () => {
      const { data, error } = await client!
        .from(table)
        .select("nome, ativo")
        .eq("ativo", true)
        .order("nome");
      if (error) throw new Error(error.message);
      return (data ?? []) as { nome: string }[];
    },
  });

  const nomes = Array.from(new Set((query.data ?? []).map((row) => row.nome).filter(Boolean)));
  return (
    <datalist id={id}>
      {nomes.map((nome) => (
        <option key={nome} value={nome} />
      ))}
    </datalist>
  );
}

/** Opções de um campo de referência (FK). */
function useRefOptions(field: CrudField) {
  const { client, user } = useSupabase();
  const ref = field.ref;
  return useQuery({
    queryKey: [...["ref", ref?.table, ref?.labelField, user?.id], getModalidade()],
    enabled: !!client && !!ref,
    staleTime: 60_000,
    queryFn: async () => {
      const extras = ["clientes", "fornecedores", "pessoas"].includes(ref!.table)
        ? ["codigo", "nome_fantasia", "cnpj_cpf"]
        : ref!.table === "produtos"
          ? ["codigo", "ean", "sku"]
          : ref!.table === "representantes"
            ? ["codigo"]
            : [];
      const colunas = [...new Set(["id", ref!.labelField, ...extras])].join(",");
      return lerPaginas<Record<string, unknown>>((inicio, fim) =>
        client!
          .from(ref!.table)
          .select(colunas)
          .order(ref!.labelField)
          .order("id")
          .range(inicio, fim)
          .returns<Record<string, unknown>[]>(),
      );
    },
  });
}

/** Nome legível de um registro relacionado, exibido na grade. */
const referenciasPorLista = new WeakMap<Row[], Map<string, Row>>();
function RefLabel({ field, value }: { field: CrudField; value: unknown }) {
  const options = useRefOptions(field);
  if (value === null || value === undefined || value === "")
    return <>{field.ref?.emptyLabel ?? "—"}</>;
  const lista = options.data;
  let porId = lista && referenciasPorLista.get(lista);
  if (lista && !porId) {
    porId = new Map();
    for (const r of lista) {
      const id = String(r["id"]);
      if (!porId.has(id)) porId.set(id, r);
    }
    referenciasPorLista.set(lista, porId);
  }
  const row = porId?.get(String(value));
  return <>{row ? String(row[field.ref!.labelField] ?? "—") : options.isLoading ? "…" : "—"}</>;
}

function RefSelect({
  field,
  value,
  onChange,
  disabled = false,
}: {
  field: CrudField;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  const options = useRefOptions(field);
  return (
    <SearchSelect
      id={field.name}
      value={value}
      disabled={disabled || options.isPending || options.isError}
      onChange={(e) => onChange(e.target.value)}
      className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
    >
      <option value="">{field.ref?.emptyLabel ?? "—"}</option>
      {(options.data ?? []).map((o) => (
        <option
          key={String(o["id"])}
          value={String(o["id"])}
          data-search={[o["codigo"], o["nome_fantasia"], o["cnpj_cpf"], o["ean"], o["sku"]]
            .filter(Boolean)
            .join(" ")}
        >
          {String(o[field.ref!.labelField] ?? "")}
        </option>
      ))}
    </SearchSelect>
  );
}

export type Row = Record<string, unknown>;

const CRUD_PROTECTED_TABLES = new Set([
  "pedidos",
  "pedido_itens",
  "compras",
  "compra_itens",
  "estoque_movimentos",
  "estoque_saldos",
  "transferencias_estoque",
  "transferencias_estoque_itens",
  "contas_receber",
  "contas_pagar",
  "comissoes",
  "movimentos_financeiros",
  "transferencias",
  "boletos",
  "creditos_clientes",
  "creditos_clientes_aplicacoes",
  "expedicoes",
  "pedido_separacoes",
  "cargas",
  "carga_pedidos",
  "estornos_financeiros",
  "auditoria",
  "pedido_operacoes",
  "devolucao_operacoes",
  "comissao_pagamentos",
  "comissao_pagamento_itens",
  "sicredi_config",
  "user_roles",
]);

export function CrudPage({
  table,
  fields,
  orderBy,
  emptyLabel,
  searchColumns,
  onFieldChange,
  decorate,
  inlineEdit,
  onInlineSave,
  saveExisting,
  extraForm,
  extraFormTop,
  extraFormEnd,
  readOnly = false,
  uppercase = false,
  initialEditId,
  viewField,
  initialFilters,
  readAll = false,
  defaultValues,
  formSections,
}: {
  formSections?: {
    id: string;
    label: string;
    fields: string[];
    extra?: boolean;
    /** Bloco extra de consulta: mantém abas/paginação habilitadas no modo visualizar. */
    readOnlyExtra?: boolean;
  }[];
  table: string;
  fields: CrudField[];
  orderBy: string;
  emptyLabel: string;
  searchColumns: string[];
  /** Recalcula outros campos quando um campo muda (ex.: markup ↔ preço de venda). */
  onFieldChange?: (
    name: string,
    value: string,
    form: Record<string, string | boolean>,
  ) => Record<string, string | boolean> | void;
  /** Acrescenta colunas calculadas às linhas (ex.: promoção vigente do produto). */
  decorate?: (rows: Row[]) => Row[];
  /** Campos editáveis direto na listagem. */
  inlineEdit?: string[];
  /** Converte a edição inline no patch gravado (ex.: markup ↔ preço de venda). */
  onInlineSave?: (row: Row, name: string, value: string) => Record<string, unknown>;
  /** Salvamento especializado de registros existentes, mantendo autorização da rotina. */
  saveExisting?: (payload: Record<string, unknown>, editing: Row) => Promise<void>;
  /** Blocos extras dentro do formulário (ex.: comissão do representante). */
  extraForm?: (ctx: {
    sectionId?: string | undefined;
    form: Record<string, string | boolean>;
    editing: Row | null;
    /** Preenche campos do formulário sem gravar (ex.: consulta cadastral). */
    patch: (values: Record<string, string | boolean>) => void;
    /** Abre o formulário de um registro já existente. */
    openRow: (row: Row) => void;
  }) => React.ReactNode;
  /** Exibe o bloco extra antes dos campos (ex.: escolher tipo de pessoa e pesquisar o documento). */
  extraFormTop?: boolean;
  /** Bloco extra exibido depois de todos os campos. */
  extraFormEnd?: (ctx: {
    form: Record<string, string | boolean>;
    editing: Row | null;
    patch: (values: Record<string, string | boolean>) => void;
    openRow: (row: Row) => void;
  }) => React.ReactNode;
  /** Modo somente leitura: impede criar, editar, excluir e salvar. */
  readOnly?: boolean;
  /** Textos digitados e gravados em MAIÚSCULO (exceto e-mail). */
  uppercase?: boolean;
  /** Coluna que abre consulta; vínculos iniciais também começam em consulta. */
  viewField?: string;
  initialEditId?: string | undefined;
  initialFilters?: Record<string, string> | undefined;
  /** Pagina a leitura completa antes de aplicar os filtros locais. */
  readAll?: boolean;
  defaultValues?: Record<string, string | boolean>;
}) {
  const isUpperField = (f: CrudField) => !f.type || f.type === "text";
  const { client, user, canManage, roles } = useSupabase();
  const tituloFormulario = useRef<HTMLHeadingElement>(null);
  const { centro } = useCentro();
  const queryClient = useQueryClient();
  const effectiveReadOnly = readOnly === true;
  const directWriteBlocked = effectiveReadOnly || !canManage || CRUD_PROTECTED_TABLES.has(table);

  function assertDirectWriteAllowed() {
    if (effectiveReadOnly || !canManage)
      throw new Error("Seu perfil permite somente consultar este cadastro.");
    if (CRUD_PROTECTED_TABLES.has(table)) {
      throw new Error(`A tabela ${table} exige operação controlada por RPC.`);
    }
  }
  const [open, setOpen] = useState(false);
  const [viewing, setViewing] = useState(false);
  const formReadOnly = directWriteBlocked || viewing;
  const [formSection, setFormSection] = useState(0);
  const activeSection = formSections?.[formSection];
  const [editing, setEditing] = useState<Row | null>(null);
  const editingId = editing?.["id"];
  useEffect(() => {
    setFormSection(0);
  }, [open, editingId]);
  const [form, setForm] = useState<Record<string, string | boolean>>({});
  const [search, setSearch] = useState("");
  const [filtros, setFiltros] = useState<Record<string, string>>(initialFilters ?? {});
  const setF = (k: string, v: string) => setFiltros((s) => ({ ...s, [k]: v }));

  const escopoPermissoes = usePermissoesRotinas();
  const query = useQuery({
    queryKey: [
      ...(readAll ? [table, "lista-completa"] : [table]),
      user?.id,
      roles.join(","),
      escopoPermissoes.assinatura,
      getModalidade(),
    ],
    enabled: !!client && !escopoPermissoes.carregando,
    queryFn: async ({ signal }) => {
      if (readAll)
        return lerPaginas<Row>((inicio, fim) =>
          client!
            .from(tabelaLeituraCadastro(table))
            .select("*")
            .order(orderBy)
            .order("id")
            .range(inicio, fim)
            .abortSignal(signal),
        );
      const { data, error } = await client!
        .from(tabelaLeituraCadastro(table))
        .select("*")
        .order(orderBy)
        .abortSignal(signal);
      if (error) throw new Error(error.message);
      return (data ?? []) as Row[];
    },
  });

  /** Campos que geram filtro automático (seleções, caixas e datas exibidas na tabela). */
  const filterFields = useMemo(
    () =>
      fields.filter(
        (f) =>
          f.filter !== false &&
          ((f.type === "select" && (f.options ?? []).length > 0) ||
            f.type === "checkbox" ||
            f.type === "date" ||
            f.filter ||
            (f.type === "multicheck" && (f.checks ?? []).length > 0)),
      ),
    [fields],
  );

  const preparados = useMemo(() => {
    const dados = query.data ?? [];
    const list = decorate ? decorate(dados) : dados;
    const indice = new WeakMap<Row, TextoBuscaPreparado[]>();
    return {
      list,
      textos: (row: Row) => {
        let textos = indice.get(row);
        if (!textos) {
          textos = searchColumns.map((col) => prepararTextoBusca(String(row[col] ?? "")));
          indice.set(row, textos);
        }
        return textos;
      },
    };
  }, [query.data, decorate, searchColumns]);
  const rows = useMemo(() => {
    let list = preparados.list;
    if (table === "formas_pagamento" && !roles.includes("admin"))
      list = list.filter((r) => !r["com_entrada_404"]);
    if (table !== "produtos" && centro && list.some((r) => "centro_id" in r)) {
      list = list.filter(
        (r) => r["centro_id"] === centro || (!r["centro_id"] && r["loja_pendente"] !== true),
      );
    }

    for (const f of filterFields) {
      if (f.type === "date") {
        const de = filtros[`${f.name}__de`];
        const ate = filtros[`${f.name}__ate`];
        if (de) list = list.filter((r) => String(r[f.name] ?? "") >= de);
        if (ate) list = list.filter((r) => String(r[f.name] ?? "") <= ate);
        continue;
      }
      if (f.type === "multicheck") {
        const papel = filtros[f.name];
        if (papel) list = list.filter((r) => Boolean(r[papel]));
        continue;
      }
      const value = filtros[f.name];
      if (!value) continue;
      if (f.type === "checkbox") {
        list = list.filter((r) => String(Boolean(r[f.name])) === value);
      } else {
        list = list.filter((r) => String(r[f.name] ?? "") === value);
      }
    }
    const term = search.trim().toLowerCase();
    if (!term) return list;
    const busca = prepararTermoBusca(term);
    return list.filter((row) =>
      preparados.textos(row).some((texto) => correspondeBuscaPreparada(texto, busca)),
    );
  }, [preparados, search, centro, filterFields, filtros, table, roles]);

  function openCreate() {
    setViewing(false);
    setEditing(null);
    const next: Record<string, string | boolean> = {};
    for (const f of fields) {
      if (f.type === "multicheck") {
        for (const c of f.checks ?? []) next[c.name] = false;
      } else {
        next[f.name] = f.type === "checkbox" ? true : "";
      }
    }
    setForm({ ...next, ...defaultValues });
    setOpen(true);
  }

  const openEdit = useCallback(
    (row: Row, consulta = false) => {
      setViewing(consulta);
      setEditing(row);
      const next: Record<string, string | boolean> = {};
      for (const f of fields) {
        if (f.type === "multicheck") {
          for (const c of f.checks ?? []) next[c.name] = Boolean(row[c.name]);
        } else {
          next[f.name] = f.type === "checkbox" ? Boolean(row[f.name]) : String(row[f.name] ?? "");
        }
      }
      setForm(next);
      setOpen(true);
    },
    [fields],
  );

  const abertoInicial = useRef("");
  const registroInicial = useQuery({
    queryKey: [table, "editar-registro", user?.id, initialEditId, escopoPermissoes.assinatura],
    enabled: !!client && !!initialEditId,
    queryFn: async () => {
      const { data, error } = await client!
        .from(tabelaLeituraCadastro(table))
        .select("*")
        .eq("id", initialEditId!)
        .maybeSingle();
      if (error) throw new Error("Não foi possível abrir o cadastro solicitado.");
      if (!data) throw new Error("Cadastro não encontrado ou sem acesso.");
      return data as Row;
    },
  });
  useEffect(() => {
    if (!initialEditId) {
      abertoInicial.current = "";
      return;
    }
    if (abertoInicial.current === initialEditId) return;
    if (registroInicial.data) {
      abertoInicial.current = initialEditId;
      openEdit(registroInicial.data, !!viewField);
    } else if (registroInicial.isError) {
      abertoInicial.current = initialEditId;
      toast.error(registroInicial.error.message);
    }
  }, [
    initialEditId,
    registroInicial.data,
    registroInicial.isError,
    registroInicial.error,
    viewField,
    openEdit,
  ]);

  function traduzErro(message: string) {
    if (/row-level security|violates row-level/i.test(message)) {
      return "Seu usuário não tem permissão para gravar aqui. É necessário o papel admin ou gestor (tela Usuários e papéis).";
    }
    if (/duplicate key|already exists/i.test(message)) {
      return "Já existe um registro com esse código/documento.";
    }
    if (/permission denied/i.test(message)) {
      return "Permissão negada pelo banco de dados. Verifique se o SQL das fases foi executado por completo.";
    }
    if (/violates foreign key/i.test(message)) {
      return "Há um vínculo inválido: selecione um registro relacionado existente.";
    }
    if (/not-null|null value in column/i.test(message)) {
      const col = message.match(/column "([^"]+)"/)?.[1];
      const label = fields.find((f) => f.name === col)?.label ?? col;
      return label
        ? `Preencha o campo obrigatório: ${label}.`
        : "Preencha todos os campos obrigatórios.";
    }
    return message;
  }

  const save = useMutation({
    mutationFn: async () => {
      if (viewing) throw new Error("Clique em Alterar dados antes de salvar este cadastro.");
      assertDirectWriteAllowed();
      const payload: Record<string, unknown> = {};
      for (const field of fields) {
        if (field.auto || field.virtual) continue;
        if (field.type === "multicheck") {
          for (const c of field.checks ?? []) payload[c.name] = Boolean(form[c.name]);
          continue;
        }
        const raw = form[field.name];
        if (field.type === "checkbox") {
          payload[field.name] = Boolean(raw);
        } else if (field.type === "number") {
          const txt = String(raw ?? "")
            .trim()
            .replace(/\./g, "")
            .replace(",", ".");
          const n = txt === "" ? NaN : Number(/,/.test(String(raw)) ? txt : String(raw).trim());
          // vazio/inválido: não envia (o banco aplica o padrão, ex. 0)
          if (Number.isNaN(n)) {
            if (editing) payload[field.name] = null;
            continue;
          }
          payload[field.name] = n;
        } else {
          if (raw === "" || raw == null) {
            if (editing) payload[field.name] = null;
            continue;
          }
          payload[field.name] = uppercase && isUpperField(field) ? String(raw).toUpperCase() : raw;
        }
      }

      // Formas sem entrada continuam editáveis antes da instalação da fase 404.
      if (table === "formas_pagamento") {
        if (!payload["com_entrada_404"] && !editing?.["com_entrada_404"])
          delete payload["com_entrada_404"];
        if (payload["com_entrada_404"] && Number(payload["parcelas_padrao"]) > 35)
          throw new Error("Com entrada, informe até 35 parcelas para o saldo.");
      }
      if (editing && saveExisting) {
        await saveExisting(payload, editing);
      } else if (editing) {
        const { error } = await client!
          .from(table)
          .update(payload)
          .eq("id", editing["id"] as string)
          .select("id")
          .single();
        if (error) throw new Error(error.message);
      } else {
        const { error } = await client!.from(table).insert(payload);
        if (error) throw new Error(error.message);
      }
    },
    onSuccess: () => {
      toast.success(editing ? "Registro atualizado" : "Registro criado");
      setOpen(false);
      queryClient.invalidateQueries({ queryKey: [table] });
      if (table === "produtos") {
        for (const key of ["loja-catalogo", "vw_promocoes", "validar_pedido", "preco_produto_info"])
          void queryClient.invalidateQueries({ queryKey: [key] });
      }
      if (table === "desconto_faixas_peso")
        queryClient.invalidateQueries({ queryKey: ["desconto_peso_pedido"] });
      if (table === "pessoas") {
        queryClient.invalidateQueries({ queryKey: ["pendencias"] });
        queryClient.invalidateQueries({ queryKey: ["clientes"] });
        void queryClient.invalidateQueries({ queryKey: ["clientes-credito-pendente"] });
        void queryClient.invalidateQueries({ queryKey: ["painel-representante"] });
      }
    },
    onError: (error: Error) => toast.error(traduzErro(error.message)),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      assertDirectWriteAllowed();
      const { error } = await client!.from(table).delete().eq("id", id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Registro excluído");
      queryClient.invalidateQueries({ queryKey: [table] });
      if (table === "produtos") {
        for (const key of ["loja-catalogo", "vw_promocoes", "validar_pedido", "preco_produto_info"])
          void queryClient.invalidateQueries({ queryKey: [key] });
      }
      if (table === "desconto_faixas_peso")
        queryClient.invalidateQueries({ queryKey: ["desconto_peso_pedido"] });
      if (table === "pessoas") {
        queryClient.invalidateQueries({ queryKey: ["pendencias"] });
        queryClient.invalidateQueries({ queryKey: ["clientes"] });
      }
    },
    onError: (error: Error) => toast.error(traduzErro(error.message)),
  });

  const inlineUpdate = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Record<string, unknown> }) => {
      assertDirectWriteAllowed();
      const { error } = await client!.from(table).update(patch).eq("id", id).select("id").single();
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Atualizado");
      queryClient.invalidateQueries({ queryKey: [table] });
      if (table === "produtos") {
        for (const key of ["loja-catalogo", "vw_promocoes", "validar_pedido", "preco_produto_info"])
          void queryClient.invalidateQueries({ queryKey: [key] });
      }
      if (table === "desconto_faixas_peso")
        queryClient.invalidateQueries({ queryKey: ["desconto_peso_pedido"] });
      if (table === "pessoas") {
        queryClient.invalidateQueries({ queryKey: ["pendencias"] });
        queryClient.invalidateQueries({ queryKey: ["clientes"] });
      }
    },
    onError: (error: Error) => toast.error(traduzErro(error.message)),
  });

  const inlineSet = new Set(inlineEdit ?? []);

  const { saved: colunasSalvas, save: salvarColunas } = useColumnPreferences(`cadastro:${table}`);
  const ocultasPadrao = fields.filter((f) => !f.inTable).map((f) => f.name);
  const colunasOcultas = colunasSalvas.data ?? ocultasPadrao;
  const tableFields = fields.filter((f) => !colunasOcultas.includes(f.name));
  const sortable = tableFields.filter((field) => field.sortValue);
  const [sort, setSort] = useState({ name: orderBy, desc: false });
  const selected = sortable.find((field) => field.name === sort.name);
  const active = selected ?? sortable[0];
  const desc = !!selected && sort.desc;
  const Direction = desc ? ArrowDown : ArrowUp;
  const sortValue = active?.sortValue;
  const orderedRows = useMemo(() => {
    if (!sortValue) return rows;
    return rows
      .map((row) => ({ row, valor: sortValue(row) }))
      .sort(({ valor: x }, { valor: y }) => {
        if (x == null || y == null) return Number(x == null) - Number(y == null);
        const diff =
          typeof x === "number" && typeof y === "number"
            ? x - y
            : collator.compare(String(x), String(y));
        return desc ? -diff : diff;
      })
      .map(({ row }) => row);
  }, [rows, sortValue, desc]);

  const pagina = useListaPaginada(orderedRows, [
    table,
    centro,
    getModalidade(),
    search,
    filtros,
    sort,
  ]);
  function toggleColuna(name: string) {
    salvarColunas.mutate(
      colunasOcultas.includes(name)
        ? colunasOcultas.filter((n) => n !== name)
        : [...colunasOcultas, name],
    );
  }
  function resetColunas() {
    salvarColunas.mutate(ocultasPadrao);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Input
          placeholder="Buscar..."
          aria-label="Buscar"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-xs bg-card"
        />
        <div className="flex min-w-0 max-w-full flex-wrap gap-2">
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="secondary" className="no-print">
                <Columns3 className="size-4" />
                Colunas
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-64 p-3">
              <p className="mb-2 text-xs font-medium text-muted-foreground">
                Dados visíveis na lista
              </p>
              <p className="mb-2 text-xs text-muted-foreground">
                Salvas na sua conta para esta lista.
              </p>
              {colunasSalvas.isError && (
                <p role="alert" className="text-sm text-destructive">
                  {colunasSalvas.error.message}
                  <button className="ml-1 underline" onClick={() => void colunasSalvas.refetch()}>
                    Tentar novamente
                  </button>
                </p>
              )}
              <div className="max-h-72 space-y-1 overflow-y-auto">
                {fields.map((f) => (
                  <label key={f.name} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={tableFields.some((t) => t.name === f.name)}
                      disabled={
                        !colunasSalvas.isSuccess ||
                        salvarColunas.isPending ||
                        (tableFields.length === 1 && tableFields[0]?.name === f.name)
                      }
                      onChange={() => toggleColuna(f.name)}
                    />
                    {f.label}
                  </label>
                ))}
              </div>
              <p role="status" className="mt-2 text-xs text-muted-foreground">
                {salvarColunas.isPending
                  ? "Salvando…"
                  : colunasSalvas.isPending
                    ? "Carregando…"
                    : salvarColunas.isError || colunasSalvas.isError
                      ? "Não foi possível sincronizar. Tente novamente."
                      : "Preferências sincronizadas com sua conta."}
              </p>
              <Button
                size="sm"
                variant="ghost"
                className="mt-2 w-full"
                onClick={resetColunas}
                disabled={!colunasSalvas.isSuccess || salvarColunas.isPending}
              >
                Restaurar padrão
              </Button>
            </PopoverContent>
          </Popover>
          <Button variant="secondary" onClick={() => window.print()}>
            <Printer className="size-4" />
            Imprimir
          </Button>
          <Button onClick={openCreate} disabled={directWriteBlocked || !canManage}>
            <Plus className="size-4" />
            Novo
          </Button>
        </div>
      </div>

      {filterFields.length > 0 ? (
        <FilterBar
          onClear={() => setFiltros({})}
          extra={
            Object.values(filtros).some(Boolean) ? (
              <span className="text-xs text-muted-foreground">
                {Object.values(filtros).filter(Boolean).length} filtro(s) aplicado(s)
              </span>
            ) : undefined
          }
        >
          {filterFields.map((f) =>
            f.type === "date" ? (
              <div key={f.name} className="grid grid-cols-2 gap-2 sm:col-span-2">
                <FilterText
                  label={`${f.label} de`}
                  type="date"
                  value={filtros[`${f.name}__de`] ?? ""}
                  onChange={(v) => setF(`${f.name}__de`, v)}
                />
                <FilterText
                  label={`${f.label} até`}
                  type="date"
                  value={filtros[`${f.name}__ate`] ?? ""}
                  onChange={(v) => setF(`${f.name}__ate`, v)}
                />
              </div>
            ) : f.type === "multicheck" ? (
              <FilterSelect
                key={f.name}
                label={f.label}
                value={filtros[f.name] ?? ""}
                onChange={(v) => setF(f.name, v)}
                options={(f.checks ?? []).map((c) => ({ value: c.name, label: c.label }))}
              />
            ) : f.type === "checkbox" ? (
              <FilterSelect
                key={f.name}
                label={f.label}
                value={filtros[f.name] ?? ""}
                onChange={(v) => setF(f.name, v)}
                options={[
                  { value: "true", label: "Sim" },
                  { value: "false", label: "Não" },
                ]}
              />
            ) : (
              <FilterSelect
                key={f.name}
                label={f.label}
                value={filtros[f.name] ?? ""}
                onChange={(v) => setF(f.name, v)}
                options={
                  f.filter && !(f.options ?? []).length
                    ? [
                        ...new Set(
                          (query.data ?? []).map((r) => String(r[f.name] ?? "")).filter(Boolean),
                        ),
                      ]
                        .sort()
                        .map((v) => ({ value: v, label: v }))
                    : (f.options ?? [])
                }
              />
            ),
          )}
        </FilterBar>
      ) : null}

      {active && (
        <div className="no-print flex items-center gap-2 sm:hidden">
          <label className="flex flex-1 items-center gap-2 text-sm">
            Ordenar por
            <select
              className="h-11 flex-1 rounded-md border bg-background px-2"
              value={active.name}
              onChange={(e) => setSort({ name: e.target.value, desc: false })}
            >
              {sortable.map((field) => (
                <option key={field.name} value={field.name}>
                  {field.label}
                </option>
              ))}
            </select>
          </label>
          <Button
            type="button"
            variant="outline"
            className="size-11"
            aria-label={
              desc
                ? "Ordem decrescente, mudar para crescente"
                : "Ordem crescente, mudar para decrescente"
            }
            onClick={() => setSort({ name: active.name, desc: !desc })}
          >
            <Direction className="size-4" />
          </Button>
        </div>
      )}
      <p className="text-xs text-muted-foreground">{rows.length} registro(s)</p>

      {!canManage && !effectiveReadOnly ? (
        <p className="text-xs text-muted-foreground">
          Somente perfis <strong>admin</strong> ou <strong>gestor</strong> podem incluir, editar ou
          excluir registros.
        </p>
      ) : null}
      {CRUD_PROTECTED_TABLES.has(table) && !effectiveReadOnly ? (
        <p className="text-xs text-muted-foreground">
          Esta tabela possui escrita protegida. Alterações devem ser feitas pelo fluxo operacional
          específico, que executa as RPCs e validações do banco.
        </p>
      ) : null}

      {pagina.controles}
      <div className="print-area rounded-lg border border-border bg-card">
        {query.isLoading ? (
          <div className="flex items-center justify-center gap-2 py-14 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Carregando...
          </div>
        ) : query.isError ? (
          <div className="p-6 text-sm text-destructive">
            {(query.error as Error).message}
            <p className="mt-2 text-xs text-muted-foreground">
              Se a tabela não existe, rode o script <code>db/fase1_cadastros.sql</code> no SQL
              Editor do seu Supabase.
            </p>
          </div>
        ) : rows.length === 0 ? (
          <div className="py-14 text-center text-sm text-muted-foreground">{emptyLabel}</div>
        ) : (
          <Table
            columnPreferences={false}
            className={cn(
              "mobile-cards",
              ["produtos", "pessoas"].includes(table) && "catalog-list",
            )}
          >
            <TableHeader>
              <TableRow>
                {tableFields.map((f) => (
                  <TableHead
                    key={f.name}
                    aria-sort={active === f ? (desc ? "descending" : "ascending") : undefined}
                  >
                    {f.sortValue ? (
                      <button
                        type="button"
                        className="flex items-center gap-1 text-left hover:text-primary"
                        onClick={() => setSort({ name: f.name, desc: active === f && !desc })}
                      >
                        {f.label}
                        {active === f ? (
                          <Direction className="no-print size-3.5 shrink-0 text-primary" />
                        ) : (
                          <ArrowUpDown className="no-print size-3.5 shrink-0" />
                        )}
                      </button>
                    ) : (
                      f.label
                    )}
                  </TableHead>
                ))}
                <TableHead className="no-print w-24 text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pagina.itens.map((row) => (
                <TableRow key={String(row["id"])}>
                  {tableFields.map((f) => (
                    <TableCell key={f.name} data-label={f.label}>
                      {f.name === viewField ? (
                        <button
                          type="button"
                          className="text-left text-primary underline underline-offset-2 hover:text-primary/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                          title="Consultar cadastro"
                          onClick={() => openEdit(row, true)}
                        >
                          {String(row[f.name] ?? "—")}
                        </button>
                      ) : f.renderValue ? (
                        f.renderValue(row)
                      ) : f.name === "status" ? (
                        <StatusBadge value={row[f.name]} />
                      ) : inlineSet.has(f.name) && canManage && !directWriteBlocked ? (
                        <div className={f.currency ? "relative w-28" : undefined}>
                          {f.currency && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-y-0 left-2 flex items-center text-xs text-muted-foreground"
                            >
                              R$
                            </span>
                          )}
                          <Input
                            key={`${String(row["id"])}-${String(row[f.name] ?? "")}`}
                            type="number"
                            currency={f.currency}
                            step={f.step ?? "0.01"}
                            aria-label={f.label}
                            disabled={inlineUpdate.isPending}
                            defaultValue={
                              row[f.name] === null || row[f.name] === undefined
                                ? ""
                                : f.currency
                                  ? String(row[f.name])
                                  : Number(row[f.name]).toFixed(2)
                            }
                            className={cn("h-8 w-24", f.currency && "w-28 pl-8 tabular-nums")}
                            onBlur={(e) => {
                              const antes =
                                row[f.name] === null || row[f.name] === undefined
                                  ? ""
                                  : f.currency
                                    ? String(row[f.name])
                                    : Number(row[f.name]).toFixed(2);
                              if (
                                e.target.value === antes ||
                                (f.currency &&
                                  e.target.value !== "" &&
                                  antes !== "" &&
                                  Number(e.target.value) === Number(antes))
                              )
                                return;
                              const patch = onInlineSave
                                ? onInlineSave(row, f.name, e.target.value)
                                : {
                                    [f.name]: e.target.value === "" ? null : Number(e.target.value),
                                  };
                              if (Object.keys(patch).length === 0) return;
                              const input = e.currentTarget;
                              inlineUpdate.mutate(
                                { id: row["id"] as string, patch },
                                {
                                  onError: () => {
                                    input.value = antes;
                                  },
                                },
                              );
                            }}
                          />
                        </div>
                      ) : f.type === "multicheck" ? (
                        (f.checks ?? [])
                          .filter((c) => row[c.name])
                          .map((c) => c.label)
                          .join(", ") || "—"
                      ) : f.type === "checkbox" ? (
                        row[f.name] ? (
                          "Sim"
                        ) : (
                          "Não"
                        )
                      ) : f.type === "ref" && f.ref ? (
                        <RefLabel field={f} value={row[f.name]} />
                      ) : f.type === "select" && f.options?.length ? (
                        (f.options.find((o) => o.value === String(row[f.name] ?? ""))?.label ??
                        String(row[f.name] ?? "—"))
                      ) : f.type === "date" ? (
                        dataPadrao(row[f.name])
                      ) : f.currency ? (
                        row[f.name] === null || row[f.name] === undefined || row[f.name] === "" ? (
                          "—"
                        ) : (
                          <span className="whitespace-nowrap tabular-nums">{brl(row[f.name])}</span>
                        )
                      ) : (
                        String(row[f.name] ?? "—")
                      )}
                    </TableCell>
                  ))}

                  <TableCell data-label="Ações" className="no-print text-right">
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={directWriteBlocked || !canManage}
                        aria-label="Editar registro"
                        onClick={() => openEdit(row)}
                      >
                        <Pencil className="size-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={directWriteBlocked || !canManage}
                        aria-label="Excluir registro"
                        onClick={() => remove.mutate(row["id"] as string)}
                      >
                        <Trash2 className="size-4 text-destructive" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            tituloFormulario.current?.focus({ preventScroll: true });
          }}
          className={
            formSections
              ? "flex h-[calc(100dvh-2rem)] max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[1440px] flex-col overflow-hidden sm:max-w-[1440px]"
              : "max-h-[85vh] overflow-y-auto sm:max-w-2xl"
          }
        >
          <DialogHeader>
            <DialogTitle ref={tituloFormulario} tabIndex={-1} className="outline-none">
              {editing
                ? formReadOnly
                  ? "Consultar cadastro"
                  : "Editar registro"
                : "Novo registro"}
            </DialogTitle>
            <DialogDescription>
              {formReadOnly
                ? "Consulte os dados e navegue pelas seções do cadastro."
                : "Preencha os campos e salve para gravar no banco."}
            </DialogDescription>
          </DialogHeader>
          {formSections && (
            <nav
              aria-label="Seções do cadastro"
              className="flex shrink-0 flex-wrap gap-2 border-b pb-3"
            >
              {formSections.map((section, index) => (
                <Button
                  key={section.id}
                  type="button"
                  size="sm"
                  variant={formSection === index ? "default" : "outline"}
                  aria-pressed={formSection === index}
                  onClick={() => setFormSection(index)}
                >
                  {section.label}
                </Button>
              ))}
            </nav>
          )}
          <fieldset
            disabled={formReadOnly && !activeSection?.readOnlyExtra}
            className={
              formSections ? "min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden" : "min-w-0"
            }
          >
            {extraForm && extraFormTop && (!formSections || activeSection?.extra) ? (
              <div className="mb-4">
                {extraForm({
                  sectionId: activeSection?.id,
                  form,
                  editing,
                  patch: (values) => {
                    if (!formReadOnly) setForm((f) => ({ ...f, ...values }));
                  },
                  openRow: (row) => openEdit(row, formReadOnly),
                })}
              </div>
            ) : null}
            <fieldset
              disabled={formReadOnly}
              className={
                formSections
                  ? "grid min-w-0 gap-3 sm:grid-cols-4 lg:grid-cols-6"
                  : "grid gap-4 sm:grid-cols-4"
              }
            >
              {fields
                .filter(
                  (f) =>
                    !f.hiddenInForm &&
                    (!activeSection || activeSection.fields.includes(f.name)) &&
                    (!f.showIf || !!form[f.showIf]) &&
                    (!f.showWhen || f.showWhen(form)),
                )
                .map((field) => (
                  <Fragment key={field.name}>
                    {field.section ? (
                      <h3 className="border-b border-border pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground sm:col-span-4 lg:col-span-full">
                        {field.section}
                      </h3>
                    ) : null}
                    <div
                      key={field.name}
                      className={`min-w-0 space-y-1.5 ${
                        field.span === 2
                          ? "sm:col-span-4 lg:col-span-full"
                          : field.span === 1
                            ? "sm:col-span-1"
                            : "sm:col-span-2"
                      }`}
                    >
                      <Label htmlFor={field.name}>{field.label}</Label>
                      {field.auto ? (
                        <Input
                          id={field.name}
                          readOnly
                          disabled
                          value={
                            field.currency &&
                            form[field.name] !== undefined &&
                            form[field.name] !== ""
                              ? brl(form[field.name])
                              : String(form[field.name] ?? "")
                          }
                          placeholder="Gerado automaticamente"
                        />
                      ) : field.type === "multicheck" ? (
                        <div className="flex flex-wrap gap-2 rounded-md border border-input bg-background p-3">
                          {(field.checks ?? []).map((c) => (
                            <label
                              key={c.name}
                              className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-sm transition-colors ${
                                form[c.name]
                                  ? "border-primary bg-primary/10 text-foreground"
                                  : "border-input text-muted-foreground hover:bg-accent/40"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={Boolean(form[c.name])}
                                disabled={directWriteBlocked}
                                onChange={(e) =>
                                  setForm((f) => ({ ...f, [c.name]: e.target.checked }))
                                }
                                className="size-4 accent-primary"
                              />
                              {c.label}
                            </label>
                          ))}
                        </div>
                      ) : field.type === "ref" ? (
                        <RefSelect
                          field={field}
                          value={String(form[field.name] ?? "")}
                          disabled={directWriteBlocked}
                          onChange={(v) => setForm((f) => ({ ...f, [field.name]: v }))}
                        />
                      ) : field.type === "select" ? (
                        <SearchSelect
                          id={field.name}
                          value={String(form[field.name] ?? "")}
                          onChange={(e) => setForm((f) => ({ ...f, [field.name]: e.target.value }))}
                          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                        >
                          <option value="">—</option>
                          {field.options?.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </SearchSelect>
                      ) : field.type === "checkbox" ? (
                        <div className="flex h-9 items-center">
                          <input
                            id={field.name}
                            type="checkbox"
                            checked={Boolean(form[field.name])}
                            disabled={directWriteBlocked}
                            onChange={(e) =>
                              setForm((f) => ({ ...f, [field.name]: e.target.checked }))
                            }
                            className="size-4 accent-primary"
                          />
                        </div>
                      ) : (
                        <>
                          {field.lookup ? (
                            <LookupList id={`lk-${field.name}`} table={field.lookup} />
                          ) : null}
                          <div className={field.currency ? "relative" : undefined}>
                            {field.currency && (
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-muted-foreground"
                              >
                                R$
                              </span>
                            )}
                            <Input
                              id={field.name}
                              currency={field.currency}
                              className={field.currency ? "pl-10 tabular-nums" : undefined}
                              list={field.lookup ? `lk-${field.name}` : undefined}
                              autoComplete={field.lookup ? "off" : undefined}
                              type={field.type === "number" ? "number" : (field.type ?? "text")}
                              step={field.step}
                              value={String(form[field.name] ?? "")}
                              disabled={directWriteBlocked}
                              onBlur={(e) => {
                                if (field.currency || field.type !== "number" || !field.step)
                                  return;
                                const dec = (field.step.split(".")[1] ?? "").length;
                                const raw = e.target.value;
                                if (raw === "" || Number.isNaN(Number(raw))) return;
                                const fixed = Number(raw).toFixed(dec);
                                if (fixed !== raw) setForm((f) => ({ ...f, [field.name]: fixed }));
                              }}
                              onChange={(e) =>
                                setForm((f) => {
                                  const val =
                                    uppercase && isUpperField(field)
                                      ? e.target.value.toUpperCase()
                                      : e.target.value;
                                  const next = { ...f, [field.name]: val };
                                  const patch = onFieldChange?.(field.name, val, next);
                                  return patch ? { ...next, ...patch } : next;
                                })
                              }
                            />
                          </div>
                        </>
                      )}
                    </div>
                    {field.after ? (
                      <div className="sm:col-span-4 lg:col-span-full">
                        {field.after({
                          form,
                          editing,
                          patch: (values) => {
                            if (!formReadOnly) setForm((f) => ({ ...f, ...values }));
                          },
                          openRow: (row) => openEdit(row, formReadOnly),
                        })}
                      </div>
                    ) : null}
                  </Fragment>
                ))}
            </fieldset>
            {extraFormEnd ? (
              <div className="mt-4">
                {extraFormEnd({
                  form,
                  editing,
                  patch: (values) => {
                    if (!formReadOnly) setForm((f) => ({ ...f, ...values }));
                  },
                  openRow: (row) => openEdit(row, formReadOnly),
                })}
              </div>
            ) : null}
            {extraForm && !extraFormTop && (!formSections || activeSection?.extra) ? (
              <div className="mt-4">
                {extraForm({
                  sectionId: activeSection?.id,
                  form,
                  editing,
                  patch: (values) => {
                    if (!formReadOnly) setForm((f) => ({ ...f, ...values }));
                  },
                  openRow: (row) => openEdit(row, formReadOnly),
                })}
              </div>
            ) : null}
          </fieldset>
          <DialogFooter className={formSections ? "shrink-0 border-t pt-3" : undefined}>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {formReadOnly ? "Fechar" : "Cancelar"}
            </Button>
            {viewing && !directWriteBlocked ? (
              <Button onClick={() => setViewing(false)}>
                <Pencil className="size-4" /> Alterar dados
              </Button>
            ) : !formReadOnly ? (
              <Button onClick={() => save.mutate()} disabled={save.isPending}>
                {save.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
                Salvar
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
