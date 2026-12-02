import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useSupabase } from "@/lib/supabase-provider";
import { usePermissoesRotinas } from "@/lib/permissoes-rotinas";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { SearchSelect } from "./ui/search-select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "./ui/dialog";
type Opcao = { id: string; nome: string };
type Dados = { dados: Record<string, unknown>; rotas: Opcao[]; representantes: Opcao[] };
export function RevisarClienteDelegado() {
  const { client, user, roles } = useSupabase();
  const perm = usePermissoesRotinas();
  const qc = useQueryClient();
  const [aberto, setAberto] = useState(false),
    [pessoa, setPessoa] = useState(""),
    [patch, setPatch] = useState<Record<string, unknown>>({});
  const permitido =
    !roles.includes("admin") &&
    !roles.includes("gestor") &&
    [
      "clientes_dados_editar",
      "clientes_rota_definir",
      "clientes_limite_definir",
      "clientes_cadastro_liberar",
      "clientes_representante_definir",
    ].some((c) => perm.pode(c as Parameters<typeof perm.pode>[0]));
  const clientes = useQuery({
    queryKey: ["clientes-revisaveis-388", user?.id, perm.assinatura],
    enabled: !!client && permitido && aberto,
    queryFn: async () => {
      const { data, error } = await client!.rpc("clientes_revisaveis_388");
      if (error) throw new Error(error.message);
      return data as {
        id: string;
        codigo: string;
        razao_social: string;
        credito_pendente: boolean;
      }[];
    },
  });
  const dados = useQuery({
    queryKey: ["cliente-revisao-388", user?.id, pessoa, perm.assinatura],
    enabled: !!client && permitido && aberto && !!pessoa,
    queryFn: async () => {
      const { data, error } = await client!.rpc("cliente_para_revisao_388", { _pessoa: pessoa });
      if (error) throw new Error(error.message);
      return data as Dados;
    },
  });
  const salvar = useMutation({
    mutationFn: async () => {
      if (!pessoa || !dados.data || dados.isError) throw new Error("Selecione um cliente válido.");
      const { error } = await client!.rpc("revisar_cliente_388", {
        _pessoa: pessoa,
        _dados: patch,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Cadastro revisado e alteração registrada no histórico.");
      setPatch({});
      setPessoa("");
      setAberto(false);
      for (const key of [
        "pessoas",
        "clientes",
        "clientes-revisaveis-388",
        "cliente-revisao-388",
        "pedidos",
        "clientes-credito-pendente",
        "pendencias",
      ])
        void qc.invalidateQueries({ queryKey: [key] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if (!permitido) return null;
  const valor = (k: string) =>
    String(Object.hasOwn(patch, k) ? (patch[k] ?? "") : (dados.data?.dados[k] ?? ""));
  const campos = [
    ["razao_social", "Razão social / Nome"],
    ["nome_fantasia", "Nome fantasia"],
    ["cnpj_cpf", "CPF / CNPJ"],
    ["inscricao_estadual", "Inscrição estadual"],
    ["email", "E-mail"],
    ["telefone", "Telefone"],
    ["logradouro", "Logradouro"],
    ["numero", "Número"],
    ["complemento", "Complemento"],
    ["bairro", "Bairro"],
    ["cidade", "Cidade"],
    ["uf", "UF"],
    ["cep", "CEP"],
    ["observacoes", "Observações"],
  ];
  return (
    <section className="mb-4 rounded-xl border bg-card p-4">
      <h2 className="font-semibold">Revisões liberadas para minha conta</h2>
      <p className="my-2 text-sm text-muted-foreground">
        Revise os clientes dentro do alcance e das ações que o administrador liberou para você.
      </p>
      <Button variant="secondary" onClick={() => setAberto(true)}>
        Revisar cliente
      </Button>
      <Dialog
        open={aberto}
        onOpenChange={(v) => {
          if (!salvar.isPending) {
            setAberto(v);
            if (!v) {
              setPessoa("");
              setPatch({});
            }
          }
        }}
      >
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Revisar cadastro do cliente</DialogTitle>
            <DialogDescription>
              Somente os campos liberados podem ser alterados. Liberar cadastro é uma ação separada
              de apenas preencher os dados.
            </DialogDescription>
          </DialogHeader>
          <label className="space-y-1 text-sm">
            <span>Cliente para revisar</span>
            <SearchSelect
              aria-label="Cliente para revisar"
              value={pessoa}
              disabled={salvar.isPending}
              onChange={(e) => {
                setPessoa(e.target.value);
                setPatch({});
              }}
            >
              <option value="">Selecione</option>
              {(clientes.data ?? []).map((c) => (
                <option value={c.id} key={c.id}>
                  {c.codigo} · {c.razao_social}
                  {c.credito_pendente ? " · pendente" : ""}
                </option>
              ))}
            </SearchSelect>
          </label>
          {(clientes.isError || dados.isError) && (
            <p role="alert" className="text-sm text-destructive">
              {clientes.error?.message ?? dados.error?.message}
            </p>
          )}
          {pessoa && dados.isPending ? (
            <p role="status" className="text-sm">
              Carregando cadastro...
            </p>
          ) : (
            dados.data && (
              <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                {perm.pode("clientes_dados_editar") &&
                  campos.map(([k, label]) => (
                    <label key={k} className="space-y-1 text-sm">
                      <span>{label}</span>
                      <Input
                        value={valor(k!)}
                        onChange={(e) => setPatch((s) => ({ ...s, [k!]: e.target.value }))}
                      />
                    </label>
                  ))}
                <label className="space-y-1 text-sm">
                  <span>Rota</span>
                  <SearchSelect
                    aria-label="Rota da revisão"
                    value={valor("rota_id")}
                    disabled={!perm.pode("clientes_rota_definir")}
                    onChange={(e) => setPatch((s) => ({ ...s, rota_id: e.target.value || null }))}
                  >
                    <option value="">Sem rota definida</option>
                    {dados.data.rotas.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.nome}
                      </option>
                    ))}
                  </SearchSelect>
                </label>
                <label className="space-y-1 text-sm">
                  <span>Representante</span>
                  <SearchSelect
                    aria-label="Representante da revisão"
                    value={valor("representante_id")}
                    disabled={!perm.pode("clientes_representante_definir")}
                    onChange={(e) => setPatch((s) => ({ ...s, representante_id: e.target.value }))}
                  >
                    {dados.data.representantes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.nome}
                      </option>
                    ))}
                  </SearchSelect>
                </label>
                <label className="space-y-1 text-sm">
                  <span>Limite de crédito</span>
                  <Input
                    currency
                    type="number"
                    step="0.01"
                    min="0"
                    value={valor("limite_credito")}
                    disabled={!perm.pode("clientes_limite_definir")}
                    onChange={(e) => setPatch((s) => ({ ...s, limite_credito: e.target.value }))}
                  />
                </label>
                {dados.data.dados["credito_pendente"] === true &&
                  perm.pode("clientes_cadastro_liberar") && (
                    <label className="flex items-start gap-2 self-end rounded-lg border p-3 text-sm">
                      <input
                        type="checkbox"
                        className="mt-1 size-4"
                        checked={patch["liberar"] === true}
                        onChange={(e) => setPatch((s) => ({ ...s, liberar: e.target.checked }))}
                      />
                      Concluir revisão e liberar o cadastro
                    </label>
                  )}
                <p className="text-xs text-muted-foreground sm:col-span-2">
                  Limite zero depende da regra Vender sem limite cadastrado. A liberação exige rota
                  ativa. Transferir o representante pode retirar o cliente da sua carteira.
                </p>
              </div>
            )
          )}
          <Button
            disabled={
              salvar.isPending ||
              !pessoa ||
              !dados.data ||
              dados.isError ||
              !Object.keys(patch).length
            }
            onClick={() => salvar.mutate()}
          >
            Salvar revisão autorizada
          </Button>
        </DialogContent>
      </Dialog>
    </section>
  );
}
