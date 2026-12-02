import { useQuery } from "@tanstack/react-query";
import { useSupabase } from "./supabase-provider";

/** Sugestão por loja; intervalos explicitamente preenchidos continuam prevalecendo. */
export function usePrazoPadraoLoja(loja: string, ativo = true) {
  const { client, user } = useSupabase();
  return useQuery({
    queryKey: ["prazo-padrao-loja-392", user?.id, loja],
    enabled: !!client && !!user && !!loja && ativo,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await client!.rpc("prazo_padrao_loja_392", { _loja: loja });
      if (error)
        throw new Error("Não foi possível carregar o prazo padrão da loja. Confira a fase392.");
      if (typeof data !== "number" || !Number.isInteger(data) || data < 0 || data > 3650)
        throw new Error("Prazo padrão da loja inválido.");
      return data;
    },
  });
}
