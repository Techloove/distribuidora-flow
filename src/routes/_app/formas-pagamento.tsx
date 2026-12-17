import { useSupabase } from "@/lib/supabase-provider";
import { useCentro } from "@/lib/centro-store";
import { usePrazoPadraoLoja } from "@/lib/prazo-padrao-loja";
import { createFileRoute } from "@tanstack/react-router";

import { CrudPage, type CrudField } from "@/components/crud-page";
import { ErpLayout } from "@/components/erp-layout";

export const Route = createFileRoute("/_app/formas-pagamento")({
  head: () => ({
    meta: [
      { title: "Formas de pagamento — ERP Distribuidora" },
      {
        name: "description",
        content:
          "Cadastro das formas de pagamento com parcelas, prazo da primeira parcela e intervalo, usadas nos pedidos de venda.",
      },
      { property: "og:title", content: "Formas de pagamento — ERP Distribuidora" },
      {
        property: "og:description",
        content: "Condições de pagamento vinculadas aos pedidos e ao financeiro.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FormasPagamentoPage,
});

const fields: CrudField[] = [
  { name: "codigo", label: "Código", auto: true, inTable: true },
  { name: "nome", label: "Nome", span: 2, inTable: true, required: true },
  {
    name: "tipo",
    label: "Tipo",
    type: "select",
    inTable: true,
    options: [
      { value: "dinheiro", label: "Dinheiro" },
      { value: "pix", label: "PIX" },
      { value: "boleto", label: "Boleto" },
      { value: "cartao_credito", label: "Cartão de crédito" },
      { value: "cartao_debito", label: "Cartão de débito" },
      { value: "transferencia", label: "Transferência" },
      { value: "cheque", label: "Cheque" },
      { value: "prazo", label: "A prazo" },
    ],
  },
  { name: "com_entrada_404", label: "Entrada editável na venda", type: "checkbox", inTable: true },
  { name: "parcelas_padrao", label: "Parcelas (sem a entrada)", type: "number", inTable: true },
  {
    name: "dias_primeira_parcela",
    label: "Dias 1ª parcela",
    type: "number",
    inTable: true,
  },
  { name: "intervalo_dias", label: "Intervalo (dias)", type: "number", inTable: true },
  { name: "taxa_percentual", label: "Acréscimo (%)", type: "number", step: "0.01", inTable: true },
  {
    name: "desconto_percentual",
    label: "Desconto (%)",
    type: "number",
    step: "0.01",
    inTable: true,
  },
  { name: "observacoes", label: "Observações", span: 2 },
  { name: "ativo", label: "Ativo", type: "checkbox", inTable: true },
];

function FormasPagamentoPage() {
  const admin = useSupabase().roles.includes("admin");
  const { centro } = useCentro();
  const prazo = usePrazoPadraoLoja(centro);
  return (
    <ErpLayout
      title="Formas de pagamento"
      description={
        "Prazos contados da aprovação do pedido. Exemplo: boleto 20/40/60 = 3 parcelas, primeira em 20 dias e intervalo de 20 dias." +
        (admin
          ? " Para Entrada + 30/60/90, marque Entrada editável na venda e informe 3 parcelas, primeira em 30 dias e intervalo de 30. A entrada vence na aprovação. Limite de 35 parcelas além da entrada."
          : "")
      }
    >
      {centro && prazo.isPending ? (
        <p>Carregando intervalo padrão da loja…</p>
      ) : (
        <CrudPage
          table="formas_pagamento"
          fields={
            admin
              ? fields
              : fields
                  .filter((f) => f.name !== "com_entrada_404")
                  .map((f) => (f.name === "parcelas_padrao" ? { ...f, label: "Parcelas" } : f))
          }
          defaultValues={{ com_entrada_404: false, intervalo_dias: String(prazo.data ?? 30) }}
          orderBy="nome"
          emptyLabel="Nenhuma forma de pagamento cadastrada ainda."
          searchColumns={["codigo", "nome", "tipo"]}
        />
      )}
      {prazo.isError && (
        <p role="alert" className="text-sm text-destructive">
          Não foi possível consultar a sugestão da loja. Confira o intervalo antes de salvar a
          condição.
        </p>
      )}
    </ErpLayout>
  );
}
