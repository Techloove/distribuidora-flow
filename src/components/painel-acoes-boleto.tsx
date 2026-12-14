import type { ReactNode } from "react";

/** Apresentação comum; permissões, confirmações e transportes permanecem nos componentes bancários. */
export function PainelAcoesBoleto({
  banco,
  consulta,
  alteracoes,
  cancelamento,
}: {
  banco: string;
  consulta: ReactNode;
  alteracoes?: ReactNode;
  cancelamento?: ReactNode;
}) {
  return (
    <section
      aria-label={`Ações bancárias ${banco}`}
      className="w-full min-w-0 rounded-xl border bg-background p-3"
    >
      <p className="mb-3 text-sm font-semibold">Ações bancárias · {banco}</p>
      <div className="grid min-w-0 gap-4 sm:grid-cols-2">
        <div className="min-w-0 space-y-2">
          <p className="text-xs font-medium text-muted-foreground">Consulta</p>
          <div className="flex min-w-0 flex-wrap gap-2 [&_button]:h-auto [&_button]:min-h-9 [&_button]:max-w-full [&_button]:whitespace-normal [&_button]:py-2">
            {consulta}
          </div>
        </div>
        {alteracoes && (
          <div className="min-w-0 space-y-2">
            <p className="text-xs font-medium text-muted-foreground">Alterações do boleto</p>
            <div className="flex min-w-0 flex-wrap gap-2 [&_button]:h-auto [&_button]:min-h-9 [&_button]:max-w-full [&_button]:whitespace-normal [&_button]:py-2">
              {alteracoes}
            </div>
          </div>
        )}
      </div>
      {cancelamento && (
        <div className="mt-4 space-y-2 border-t pt-3">
          <p className="text-xs font-medium text-muted-foreground">Cancelamento da cobrança</p>
          <div className="flex min-w-0 flex-wrap gap-2 [&_button]:h-auto [&_button]:min-h-9 [&_button]:max-w-full [&_button]:whitespace-normal [&_button]:py-2">
            {cancelamento}
          </div>
          <p className="text-xs text-muted-foreground">
            Encerra a cobrança no banco. Não registra pagamento nem quita a conta a receber.
          </p>
        </div>
      )}
    </section>
  );
}
