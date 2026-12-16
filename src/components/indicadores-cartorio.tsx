import type { apresentacaoBoleto } from "@/lib/boleto-apresentacao";
import { dataBr } from "@/lib/formatacao";
import { cn } from "@/lib/utils";
type Apresentacao = Pick<
  ReturnType<typeof apresentacaoBoleto>,
  "mostrarCartorio" | "dataCustasCartorio" | "dataTarifaSustacao" | "origemCartorio"
>;
export function IndicadoresCartorio({
  apresentacao: a,
  className,
}: {
  apresentacao: Apresentacao;
  className?: string;
}) {
  if (!a.mostrarCartorio && !a.dataTarifaSustacao) return null;
  return (
    <div className={cn("flex flex-col items-start gap-1", className)}>
      {a.mostrarCartorio && (
        <span
          className="whitespace-nowrap rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900"
          title={
            a.dataCustasCartorio
              ? "Referência pela primeira tarifa de custas do boleto; não é confirmação da data efetiva de entrada no cartório."
              : "Situação informada pelo banco."
          }
        >
          Cartório{a.dataCustasCartorio ? `: ${dataBr(a.dataCustasCartorio)}` : ""}
        </span>
      )}
      {a.dataTarifaSustacao && (
        <span
          className="whitespace-nowrap rounded-full bg-sky-100 px-2 py-1 text-xs font-semibold text-sky-900"
          title="Referência pela data da tarifa de sustação; não confirma a efetivação da sustação no banco."
        >
          Sustação: {dataBr(a.dataTarifaSustacao)}
        </span>
      )}
    </div>
  );
}
