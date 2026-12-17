import { usePermissoesRotinas } from "@/lib/permissoes-rotinas";
import { lerPaginas } from "@/lib/paginacao";
import { identidadeLoja } from "@/lib/identidade-loja";
import { useRef, useState } from "react";
import { Loader2, Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useSupabase } from "@/lib/supabase-provider";
import { gerarHtmlPedidos, type PedidoImpressao, type PrintRow } from "@/lib/pedido-impressao";
import printCss from "@/styles/pedido-impressao.css?raw";

export function ImprimirPedidos({
  pedidoIds,
  label = "Imprimir pedido",
  compact = false,
}: {
  pedidoIds: string[];
  label?: string;
  compact?: boolean;
}) {
  const { client } = useSupabase();
  const podeEntrada = usePermissoesRotinas().pode("pedidos_entrada");
  const [loading, setLoading] = useState(false);
  const [html, setHtml] = useState("");
  const [titulo, setTitulo] = useState("Impressão de pedidos");
  const [ready, setReady] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);

  async function open() {
    if (!client || loading || !pedidoIds.length) return;
    setLoading(true);
    try {
      const ids = [...new Set(pedidoIds)];
      const lerDocumentos = async (tabela: string, coluna: string, ordem: string) => {
        const resultado: PrintRow[] = [];
        for (let de = 0; de < ids.length; de += 100) {
          resultado.push(
            ...(await lerPaginas<PrintRow>((inicio, fim) =>
              client
                .from(tabela)
                .select("*")
                .in(coluna, ids.slice(de, de + 100))
                .order(ordem)
                .order("id")
                .range(inicio, fim),
            )),
          );
        }
        return resultado;
      };
      const [orders, items, companies] = await Promise.all([
        lerDocumentos("pedidos", "id", "numero"),
        lerDocumentos("pedido_itens", "pedido_id", "created_at"),
        client
          .from("empresas")
          .select(
            "razao_social, nome_fantasia, cnpj, telefone, email, logradouro, numero, cidade, uf",
          )
          .limit(1),
      ]);
      const pedidos = orders;
      const linhas = items;
      if (pedidos.length !== ids.length)
        throw new Error("Não foi possível acessar todos os pedidos selecionados.");
      const lookup = async (table: string, values: unknown[], columns = "*") => {
        const keys = [
          ...new Set(values.filter((v): v is string => typeof v === "string" && v.length > 0)),
        ];
        if (!keys.length) return [] as PrintRow[];
        const resultado: PrintRow[] = [];
        for (let de = 0; de < keys.length; de += 100) {
          const { data, error } = await client
            .from(table)
            .select(columns)
            .in("id", keys.slice(de, de + 100));
          if (error) throw new Error(error.message);
          resultado.push(...((data ?? []) as unknown as PrintRow[]));
        }
        return resultado;
      };
      const [clientesBase, produtos, centros, representantes, formas, rotas] = await Promise.all([
        lookup(
          "clientes",
          pedidos.map((p) => p["cliente_id"]),
        ),
        (async () => {
          const resultado: PrintRow[] = [];
          for (let de = 0; de < ids.length; de += 100) {
            resultado.push(
              ...(await lerPaginas<PrintRow>((inicio, fim) =>
                client
                  .rpc("produtos_impressao_pedidos_380", { _pedidos: ids.slice(de, de + 100) })
                  .order("id")
                  .range(inicio, fim),
              )),
            );
          }
          const encontrados = new Map(resultado.map((p) => [String(p["id"]), p]));
          if (
            linhas.some(
              (i) => !String(encontrados.get(String(i["produto_id"]))?.["descricao"] ?? "").trim(),
            )
          )
            throw new Error(
              "Não foi possível identificar todos os produtos dos pedidos. A impressão foi interrompida para evitar um documento incompleto. Confira a fase380 e os cadastros vinculados.",
            );
          return resultado;
        })(),
        lookup(
          "centros",
          pedidos.map((p) => p["centro_id"]),
          "id,nome,nome_fantasia,razao_social,cnpj,inscricao_estadual,email,telefone,logradouro,numero,bairro,cidade,uf,cep,logo_url",
        ),
        lookup(
          "representantes",
          pedidos.map((p) => p["representante_id"]),
          "id, nome",
        ),
        lookup(
          "formas_pagamento",
          pedidos.map((p) => p["forma_pagamento_id"]),
          "id, nome",
        ),
        lookup(
          "rotas",
          pedidos.map((p) => p["rota_id"]),
          "id, nome",
        ),
      ]);
      const clientes = [...clientesBase];
      const codigosConferidos = new Set<string>();
      if (pedidos.some((p) => !clientes.some((c) => c["id"] === p["cliente_id"]))) {
        for (let i = 0; i < ids.length; i += 500) {
          const { data, error } = await client.rpc("clientes_dos_pedidos_387", {
            _pedidos: ids.slice(i, i + 500),
          });
          if (error) throw new Error(error.message);
          for (const c of (data ?? []) as PrintRow[]) {
            if (!clientes.some((x) => x["id"] === c["id"])) {
              if (c["pessoa_id"] && !String(c["codigo"] ?? "").trim())
                throw new Error(
                  "Não foi possível conferir o código do cliente no Cadastro unificado.",
                );
              clientes.push(c);
              codigosConferidos.add(String(c["id"]));
            }
          }
        }
      }
      const pessoas = await lookup(
        "pessoas",
        clientes.map((c) => c["pessoa_id"]),
        "id,codigo",
      );
      const pessoasPorId = new Map(pessoas.map((p) => [String(p["id"]), p]));
      const clientesImpressao = clientes.map((c) => {
        if (!c["pessoa_id"] || codigosConferidos.has(String(c["id"]))) return c;
        const codigo = String(pessoasPorId.get(String(c["pessoa_id"]))?.["codigo"] ?? "").trim();
        if (!codigo)
          throw new Error(
            "Não foi possível conferir o código do cliente no Cadastro unificado. A impressão foi interrompida para evitar um código incorreto.",
          );
        return { ...c, codigo };
      });
      const find = (rows: PrintRow[], id: unknown) => rows.find((r) => r["id"] === id) ?? {};
      const dados: PedidoImpressao[] = pedidos.map((pedido) => ({
        pedido:
          pedido["com_entrada_404"] && !podeEntrada
            ? { ...pedido, com_entrada_404: false, entrada_valor_404: null, parcelas: null }
            : pedido,
        cliente: find(clientesImpressao, pedido["cliente_id"]),
        empresa: identidadeLoja(
          find(centros, pedido["centro_id"]),
          companies.error ? {} : (companies.data?.[0] ?? {}),
        ),
        centro: find(centros, pedido["centro_id"]),
        representante: find(representantes, pedido["representante_id"]),
        rota: find(rotas, pedido["rota_id"]),
        forma:
          pedido["com_entrada_404"] && !podeEntrada
            ? {}
            : find(formas, pedido["forma_pagamento_id"]),
        itens: linhas
          .filter((i) => i["pedido_id"] === pedido["id"])
          .map((item) => ({ item, produto: find(produtos, item["produto_id"]) })),
      }));
      setTitulo(
        pedidos.every((p) => p["tipo_documento"] === "orcamento")
          ? "Impressão de orçamentos"
          : pedidos.some((p) => p["tipo_documento"] === "orcamento")
            ? "Impressão de pedidos e orçamentos"
            : "Impressão de pedidos",
      );
      setReady(false);
      setHtml(gerarHtmlPedidos(dados, printCss));
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Não foi possível preparar a impressão.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <Button
        variant="outline"
        size={compact ? "sm" : "default"}
        disabled={!client || !pedidoIds.length || loading}
        onClick={(event) => {
          event.stopPropagation();
          void open();
        }}
      >
        {loading ? <Loader2 className="size-4 animate-spin" /> : <Printer className="size-4" />}
        {label}
      </Button>
      <Dialog
        open={!!html}
        onOpenChange={(open) => {
          if (!open) setHtml("");
        }}
      >
        <DialogContent
          className="flex h-[90dvh] w-[calc(100%-2rem)] max-w-4xl flex-col sm:max-w-4xl"
          onClick={(e) => e.stopPropagation()}
        >
          <DialogHeader>
            <DialogTitle>{titulo}</DialogTitle>
            <DialogDescription>{pedidoIds.length} documento(s)</DialogDescription>
          </DialogHeader>
          <div className="flex justify-end">
            <Button
              disabled={!ready}
              onClick={() => {
                const win = frame.current?.contentWindow;
                if (win) {
                  try {
                    win.focus();
                    win.print();
                  } catch {
                    toast.error(
                      "Não foi possível abrir a impressão. Tente abrir o sistema no Safari ou Chrome do aparelho.",
                    );
                  }
                }
              }}
            >
              <Printer className="size-4" />
              Imprimir / salvar PDF
            </Button>
          </div>
          <details className="text-sm text-muted-foreground">
            <summary className="cursor-pointer">
              Como salvar no celular e enviar pelo WhatsApp
            </summary>
            <div className="space-y-2 pt-2">
              <p>Toque em Imprimir / salvar PDF para abrir as opções do aparelho.</p>
              <p>
                <strong>Android:</strong> selecione Salvar como PDF no destino da impressão e
                escolha a pasta.
              </p>
              <p>
                <strong>iPhone/iPad:</strong> na tela de impressão, amplie a prévia com dois dedos
                para abrir o PDF. Toque em Compartilhar e escolha Salvar em Arquivos ou WhatsApp, se
                disponível.
              </p>
              <p>
                Depois de salvar, no WhatsApp abra a conversa e anexe o arquivo como Documento. Os
                menus variam conforme o navegador e a versão do sistema; prefira Safari no iPhone e
                Chrome no Android.
              </p>
            </div>
          </details>
          <iframe
            ref={frame}
            title="Prévia de impressão dos documentos"
            className="min-h-0 w-full flex-1 border border-border bg-card"
            srcDoc={html}
            onLoad={() => setReady(true)}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
