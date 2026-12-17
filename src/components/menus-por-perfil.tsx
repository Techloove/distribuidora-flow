import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { usePapeis } from "@/lib/papeis";
import { MENUS_PADRAO, MODULOS, normalizarModulo, PAPEIS_TOTAIS } from "@/lib/permissoes";
import { useSupabase, type AppRole } from "@/lib/supabase-provider";
import {
  correspondePermissao,
  textoBuscaPermissao,
  useCatalogoPermissoes,
} from "@/lib/catalogo-permissoes";

export function MenusPorPerfil() {
  const { client, roles, user } = useSupabase();
  const qc = useQueryClient();
  const admin = roles.includes("admin");
  const { papeis } = usePapeis();
  const editaveis = papeis.filter((p) => !PAPEIS_TOTAIS.includes(p.codigo as AppRole));
  const [papel, setPapel] = useState<AppRole>("representante"),
    [menus, setMenus] = useState<string[]>([]),
    [acoes, setAcoes] = useState<string[]>([]),
    [busca, setBusca] = useState("");
  const catalogo = useCatalogoPermissoes();
  const atual = useQuery({
    queryKey: ["role_menus", "admin", papel, user?.id],
    enabled: !!client && admin,
    queryFn: async () => {
      const [m, p] = await Promise.all([
        client!.from("role_menus").select("path").eq("role", papel),
        client!.from("role_permissoes").select("permissao").eq("role", papel),
      ]);
      if (m.error || p.error) throw new Error("Não foi possível carregar o padrão deste papel.");
      return {
        menus: [...new Set((m.data ?? []).map((r) => normalizarModulo(r.path)))],
        acoes: (p.data ?? []).map((r) => String(r.permissao)),
      };
    },
  });
  useEffect(() => {
    if (atual.data) {
      setMenus(atual.data.menus);
      setAcoes(atual.data.acoes);
    }
  }, [atual.data]);
  const salvar = useMutation({
    mutationFn: async () => {
      if (!admin || !atual.data || atual.isError || !catalogo.data || catalogo.isError)
        throw new Error("Aguarde o carregamento antes de salvar.");
      const { error } = await client!.rpc("admin_salvar_acesso", {
        _role: papel,
        _menus: menus,
        _permissoes: acoes,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Padrão do papel atualizado. Exceções individuais foram preservadas.");
      for (const key of [
        "role_menus",
        "role_permissoes",
        "minhas_permissoes",
        "permissoes-usuario-386",
        "pendencias",
      ])
        void qc.invalidateQueries({ queryKey: [key] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const alternar = (lista: string[], codigo: string, sim: boolean) =>
    sim ? [...new Set([...lista, codigo])] : lista.filter((c) => c !== codigo);
  const indisponivel =
    !admin ||
    salvar.isPending ||
    atual.isPending ||
    atual.isError ||
    catalogo.isPending ||
    catalogo.isError;
  const itens = (catalogo.data ?? []).filter(
    (p) => p.codigo !== "pedidos_entrada" || papel === "representante",
  );
  const grupos = [
    ...MODULOS.map((m) => ({ path: m.path, label: m.label, grupo: m.grupo })),
    { path: "", label: "Outras ações financeiras e herdadas", grupo: "Permissões" },
  ];
  return (
    <section className="space-y-4 rounded-xl border bg-card p-4">
      <div>
        <h2 className="font-semibold">Padrão de acesso por papel</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Defina o padrão do grupo. Uma exceção individual pode permitir ou negar uma ação, acima
          desse padrão. As restrições administrativas também se aplicam ao Gestor. Administradores
          mantêm seu acesso total.
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <Select
          value={papel}
          disabled={salvar.isPending}
          onValueChange={(v) => {
            setMenus([]);
            setAcoes([]);
            setPapel(v as AppRole);
          }}
        >
          <SelectTrigger className="w-64" aria-label="Papel para configurar">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {editaveis.map((p) => (
              <SelectItem key={p.codigo} value={p.codigo}>
                {p.nome}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button disabled={indisponivel} onClick={() => salvar.mutate()}>
          {salvar.isPending && <Loader2 className="size-4 animate-spin" />}Salvar padrão do papel
        </Button>
        <Button
          variant="outline"
          disabled={indisponivel}
          onClick={() => setMenus(MENUS_PADRAO[papel] ?? [])}
        >
          Restaurar menus padrão
        </Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <label className="space-y-1 text-sm">
          <span>Localizar módulo ou regra</span>
          <Input
            placeholder="Ex.: limite, cliente, financeiro, estoque"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </label>
        <p className="self-end pb-2 text-xs text-muted-foreground">
          {menus.length} menus · {acoes.length} ações marcadas
        </p>
      </div>
      {atual.isPending || catalogo.isPending ? (
        <p role="status" className="flex gap-2 text-sm">
          <Loader2 className="size-4 animate-spin" />
          Carregando permissões...
        </p>
      ) : atual.isError || catalogo.isError ? (
        <p role="alert" className="text-sm text-destructive">
          {atual.error?.message ?? catalogo.error?.message}
        </p>
      ) : (
        <div className="space-y-2">
          {grupos.map((m) => {
            const todas = itens.filter((p) => p.modulo === m.path || (!m.path && !p.modulo));
            const menuCombina = textoBuscaPermissao(`${m.label} ${m.grupo}`).includes(
              textoBuscaPermissao(busca),
            );
            const visiveis = menuCombina
              ? todas
              : todas.filter((p) => correspondePermissao(p, busca));
            if (busca && !menuCombina && !visiveis.length) return null;
            return (
              <details
                key={m.path + String(!!busca)}
                open={busca ? true : undefined}
                className="rounded-lg border p-3"
              >
                <summary className="cursor-pointer text-sm font-semibold">
                  {m.grupo} · {m.label}
                  <span className="ml-2 text-xs font-normal text-muted-foreground">
                    {todas.filter((p) => acoes.includes(p.codigo)).length}/{todas.length} ações
                    {m.path
                      ? ` · ${menus.includes(m.path) ? "menu liberado" : "menu bloqueado"}`
                      : ""}
                  </span>
                </summary>
                <div className="mt-3 space-y-3">
                  {m.path && (
                    <label className="flex items-start gap-2 rounded-lg bg-muted/40 p-2 text-sm font-medium">
                      <input
                        type="checkbox"
                        className="mt-1 size-4 accent-primary"
                        disabled={indisponivel}
                        checked={menus.includes(m.path)}
                        onChange={(e) => setMenus((s) => alternar(s, m.path, e.target.checked))}
                      />
                      Acessar a tela {m.label}
                    </label>
                  )}
                  <div className="grid gap-2 lg:grid-cols-2">
                    {visiveis.map((p) => (
                      <label
                        key={p.codigo}
                        className="flex min-w-0 items-start gap-2 rounded-lg border p-3 text-sm"
                      >
                        <input
                          type="checkbox"
                          className="mt-1 size-4 shrink-0 accent-primary"
                          disabled={indisponivel}
                          checked={acoes.includes(p.codigo)}
                          onChange={(e) => setAcoes((s) => alternar(s, p.codigo, e.target.checked))}
                        />
                        <span className="min-w-0">
                          <span className="font-medium">{p.nome}</span>
                          <span className="mt-1 block text-xs text-muted-foreground">
                            {p.descricao ||
                              "Controla esta ação. As exigências de papel operacional, loja e situação do registro continuam sendo verificadas no servidor."}
                          </span>
                          {p.modulo && !menus.includes(p.modulo) && (
                            <span className="block text-xs text-amber-800">
                              Depende também da liberação do menu.
                            </span>
                          )}
                        </span>
                      </label>
                    ))}
                  </div>
                  {!todas.length && (
                    <p className="text-xs text-muted-foreground">
                      Este módulo usa as validações do papel e da operação. Não há ações individuais
                      cadastradas para ele.
                    </p>
                  )}
                </div>
              </details>
            );
          })}
        </div>
      )}
    </section>
  );
}
