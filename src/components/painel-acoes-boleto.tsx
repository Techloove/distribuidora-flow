import type { ReactNode } from "react";

/** Uma barra responsiva; mantém confirmações e permissões nos controles bancários. */
export function PainelAcoesBoleto({
  banco,
  consulta,
  alteracoes,
  documentos,
  cancelamento,
}: {
  banco: string;
  consulta: ReactNode;
  alteracoes?: ReactNode;
  documentos?: ReactNode;
  cancelamento?: ReactNode;
}) {
  return (
    <section
      aria-label={`Ações bancárias ${banco}`}
      className="w-full min-w-0 rounded-lg border bg-background p-2"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-1 [&_button]:h-auto [&_button]:min-h-8 max-sm:[&_button]:min-h-11 [&_button]:max-w-full [&_button]:whitespace-normal [&_button]:px-2 [&_button]:gap-1 [&_button]:py-1.5 [&_button]:text-xs">
        {consulta}
        {alteracoes}
        {documentos}
        {cancelamento && (
          <span
            className="contents"
            title="Cancelar a cobrança no banco não registra pagamento nem quita a conta a receber."
          >
            {cancelamento}
          </span>
        )}
      </div>
    </section>
  );
}
