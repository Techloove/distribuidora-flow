import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useSupabase } from "@/lib/supabase-provider";
import { Button } from "./ui/button";

export function RestricoesAdministrativas() {
  const { client, user, roles } = useSupabase();
  const admin = roles.includes("admin");
  const qc = useQueryClient();
  const [somenteAdmin, setSomenteAdmin] = useState(true);
  const q = useQuery({
    queryKey: ["regras-administrativas-393", user?.id],
    enabled: !!client && admin,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const { data, error } = await client!.rpc("admin_regra_comissoes_393");
      if (error)
        throw new Error("Não foi possível consultar a restrição. Confira a instalação da fase393.");
      if (typeof data !== "boolean") throw new Error("Configuração administrativa inválida.");
      return data;
    },
  });
  useEffect(() => {
    if (q.data !== undefined) setSomenteAdmin(q.data);
  }, [q.data]);
  const salvar = useMutation({
    mutationFn: async () => {
      if (q.data === undefined || q.isError)
        throw new Error("Carregue a configuração antes de salvar.");
      const { error } = await client!.rpc("admin_salvar_regra_comissoes_393", {
        _somente_admin: somenteAdmin,
        _anterior: q.data,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Restrição administrativa salva");
      for (const key of [
        "regras-administrativas-393",
        "minhas_permissoes",
        "permissoes-usuario-386",
        "auditoria",
      ])
        void qc.invalidateQueries({ queryKey: [key] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if (!admin) return null;
  return (
    <section className="rounded-xl border bg-card p-4 space-y-4">
      <div>
        <h2 className="font-semibold">Restrições administrativas</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Estas regras valem para todas as lojas e têm prioridade sobre permissões do grupo e
          exceções individuais. Somente administradores podem alterá-las.
        </p>
      </div>
      {q.isPending ? (
        <p role="status">Carregando configuração…</p>
      ) : q.isError ? (
        <p role="alert" className="text-destructive">
          {q.error.message}
        </p>
      ) : (
        <>
          <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
            <input
              type="checkbox"
              className="mt-1 size-4 shrink-0 accent-primary"
              checked={somenteAdmin}
              disabled={salvar.isPending}
              onChange={(e) => setSomenteAdmin(e.target.checked)}
            />
            <span>
              <strong>Pagamento e estorno de comissões somente por administradores</strong>
              <span className="mt-1 block text-muted-foreground">
                Ativada: bloqueia Gestor, Financeiro e demais usuários, mesmo com liberação
                individual. Inclui lotes, agendamentos e alterações financeiras nos títulos
                vinculados. Desativada: volta a seguir o papel e a permissão Pagar e estornar
                comissões.
              </span>
            </span>
          </label>
          <p className="text-sm">
            Situação ao salvar:{" "}
            <strong>
              {somenteAdmin ? "Somente administradores" : "Conforme papéis e permissões"}
            </strong>
          </p>
          <Button
            disabled={salvar.isPending || somenteAdmin === q.data}
            onClick={() => salvar.mutate()}
          >
            Salvar restrição
          </Button>
        </>
      )}
      <Button
        variant="outline"
        disabled={salvar.isPending || q.isFetching}
        onClick={() => void q.refetch()}
      >
        Recarregar configuração
      </Button>
    </section>
  );
}
