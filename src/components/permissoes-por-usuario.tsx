import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useSupabase } from "@/lib/supabase-provider";
import {
  correspondePermissao,
  permissaoIndividual,
  useCatalogoPermissoes,
} from "@/lib/catalogo-permissoes";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { SearchSelect } from "./ui/search-select";
type Usuario = { id: string; nome: string };
type Config = {
  papeis: string[];
  menus: string[];
  padrao: string[];
  excecoes: Record<string, boolean>;
  restricoes_globais?: string[];
};
export function PermissoesPorUsuario({ usuarios }: { usuarios: Usuario[] }) {
  const [usuario, setUsuario] = useState("");
  return (
    <section className="rounded-xl border bg-card p-4 space-y-4">
      <div>
        <h2 className="font-semibold">Exceções por usuário</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Herdar segue o grupo. Permitir libera mesmo que o grupo bloqueie; negar bloqueia mesmo que
          o grupo permita. O acesso à tela e os demais requisitos da operação continuam necessários.
        </p>
      </div>
      <label className="block max-w-lg space-y-1 text-sm">
        <span>Usuário para configurar</span>
        <SearchSelect
          aria-label="Usuário para configurar"
          value={usuario}
          onChange={(e) => setUsuario(e.target.value)}
        >
          <option value="">Selecione um usuário</option>
          {usuarios.map((u) => (
            <option key={u.id} value={u.id}>
              {u.nome}
            </option>
          ))}
        </SearchSelect>
      </label>
      {usuario && <EditorPermissoes key={usuario} usuario={usuario} />}
    </section>
  );
}
function EditorPermissoes({ usuario }: { usuario: string }) {
  const { client, user } = useSupabase();
  const qc = useQueryClient();
  const catalogo = useCatalogoPermissoes();
  const [excecoes, setExcecoes] = useState<Record<string, boolean>>({}),
    [busca, setBusca] = useState("");
  const q = useQuery({
    queryKey: ["permissoes-usuario-386", user?.id, usuario],
    enabled: !!client,
    queryFn: async () => {
      const { data, error } = await client!.rpc("admin_permissoes_usuario_386", {
        _usuario: usuario,
      });
      if (error)
        throw new Error(
          ["PGRST202", "42883"].includes(error.code)
            ? "Aplique a fase386 para configurar exceções individuais."
            : error.message,
        );
      return data as Config;
    },
  });
  useEffect(() => {
    if (q.data) setExcecoes(q.data.excecoes);
  }, [q.data]);
  const salvar = useMutation({
    mutationFn: async () => {
      if (!q.data || q.isError) throw new Error("Aguarde a configuração válida do usuário.");
      const { error } = await client!.rpc("admin_salvar_permissoes_usuario_386", {
        _usuario: usuario,
        _excecoes: excecoes,
        _anterior: q.data.excecoes,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Exceções individuais atualizadas");
      for (const key of ["permissoes-usuario-386", "minhas_permissoes", "pendencias"])
        void qc.invalidateQueries({ queryKey: [key] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if (q.isPending)
    return (
      <p role="status" className="text-sm">
        Carregando regras do usuário...
      </p>
    );
  if (q.isError)
    return (
      <p role="alert" className="text-sm text-destructive">
        {q.error.message}
      </p>
    );
  if (q.data.papeis.some((p) => ["admin", "gestor"].includes(p)))
    return (
      <p className="rounded-lg bg-muted p-3 text-sm">
        Este usuário tem papel de gestão. As restrições administrativas também se aplicam ao Gestor.
        As exceções individuais são destinadas aos papéis operacionais e representantes.
      </p>
    );
  const itens = (catalogo.data ?? []).filter(
    (p) =>
      (p.codigo !== "pedidos_entrada" || q.data.papeis.includes("representante")) &&
      correspondePermissao(p, busca),
  );
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        Papéis: {q.data.papeis.join(", ") || "Nenhum"} · {Object.keys(excecoes).length} exceção(ões)
      </p>
      <label className="block space-y-1 text-sm">
        <span>Localizar regra do usuário</span>
        <Input
          value={busca}
          placeholder="Ex.: vender com títulos atrasados"
          onChange={(e) => setBusca(e.target.value)}
        />
      </label>
      <Button
        disabled={salvar.isPending || catalogo.isPending || catalogo.isError}
        onClick={() => salvar.mutate()}
      >
        Salvar exceções do usuário
      </Button>
      {catalogo.isError && (
        <p role="alert" className="text-sm text-destructive">
          {catalogo.error.message}
        </p>
      )}
      <div className="grid gap-2 lg:grid-cols-2">
        {itens.map((p) => {
          const herdado = q.data.padrao.includes(p.codigo),
            valor = Object.hasOwn(excecoes, p.codigo) ? String(excecoes[p.codigo]) : "herdar",
            restrito = (q.data.restricoes_globais ?? []).includes(p.codigo),
            liberado = !restrito && permissaoIndividual(q.data.padrao, excecoes, p.codigo);
          return (
            <div key={p.codigo} className="min-w-0 rounded-lg border p-3">
              <label className="block space-y-2 text-sm">
                <span className="font-medium">{p.nome}</span>
                <span className="block text-xs text-muted-foreground">
                  {p.descricao || p.grupo}
                </span>
                <select
                  className="h-10 w-full rounded-xl border bg-background px-3"
                  aria-label={`Exceção: ${p.nome}`}
                  value={valor}
                  disabled={salvar.isPending}
                  onChange={(e) =>
                    setExcecoes((s) => {
                      const n = { ...s };
                      if (e.target.value === "herdar") delete n[p.codigo];
                      else n[p.codigo] = e.target.value === "true";
                      return n;
                    })
                  }
                >
                  <option value="herdar">
                    Herdar do grupo ({herdado ? "permitido" : "bloqueado"})
                  </option>
                  <option value="true">Permitir para este usuário</option>
                  <option value="false">Negar para este usuário</option>
                </select>
              </label>
              <p
                className={`mt-2 text-xs ${liberado ? "text-emerald-800" : "text-muted-foreground"}`}
              >
                Resultado: {liberado ? "permitido" : "bloqueado"}
                {restrito ? " · Restrição administrativa Somente administradores está ativada" : ""}
                {p.modulo && !q.data.menus.includes(p.modulo)
                  ? " · o menu também precisa ser liberado no papel"
                  : ""}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
