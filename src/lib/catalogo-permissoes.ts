import { useQuery } from "@tanstack/react-query";
import { useSupabase } from "./supabase-provider";
export type PermissaoCatalogo = {
  codigo: string;
  nome: string;
  grupo: string;
  modulo: string | null;
  descricao?: string;
};
export function useCatalogoPermissoes() {
  const { client, user, roles } = useSupabase();
  return useQuery({
    queryKey: ["permissoes", "catalogo-rotinas", user?.id],
    enabled: !!client && roles.includes("admin"),
    staleTime: 60_000,
    queryFn: async () => {
      const result = await client!
        .from("permissoes")
        .select("codigo,nome,grupo,modulo,descricao")
        .order("ordem")
        .order("codigo");
      if (["42703", "PGRST204"].includes(result.error?.code ?? "")) {
        const antigo = await client!
          .from("permissoes")
          .select("codigo,nome,grupo,modulo")
          .order("ordem")
          .order("codigo");
        if (antigo.error) throw new Error(antigo.error.message);
        return (antigo.data ?? []) as PermissaoCatalogo[];
      }
      if (result.error) throw new Error(result.error.message);
      return (result.data ?? []) as PermissaoCatalogo[];
    },
  });
}
export const textoBuscaPermissao = (v: string) =>
  v
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
export const correspondePermissao = (p: PermissaoCatalogo, busca: string) =>
  textoBuscaPermissao(`${p.nome} ${p.grupo} ${p.descricao ?? ""} ${p.codigo}`).includes(
    textoBuscaPermissao(busca),
  );
export function permissaoIndividual(
  padrao: readonly string[],
  excecoes: Record<string, boolean>,
  codigo: string,
): boolean {
  return Object.hasOwn(excecoes, codigo) ? excecoes[codigo] === true : padrao.includes(codigo);
}
