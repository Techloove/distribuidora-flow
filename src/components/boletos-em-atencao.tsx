import { brl, dataBr } from "@/lib/formatacao";
import { ReferenciaRegistro } from "./referencia-registro";

export type CarteiraAlerta = {
  boletos: Record<string, unknown>[] | undefined;
  cliente: (id: unknown) => string;
};
export function BoletosEmAtencao({
  carteira,
  ids,
  titulo,
}: {
  carteira: CarteiraAlerta;
  ids: string[] | null | undefined;
  titulo: string;
}) {
  const pendentes = new Set(ids);
  const linhas = carteira.boletos?.filter((b) => pendentes.has(String(b["id"]))) ?? [];
  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
      <p role="alert" className="font-semibold">
        {titulo}
      </p>
      {linhas.length > 0 && (
        <ul className="mt-1 max-h-60 overflow-y-auto divide-y divide-amber-200">
          {linhas.map((b) => (
            <li key={String(b["id"])} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <strong>
                {b["nosso_numero"] ? "Boleto " + String(b["nosso_numero"]) : "Boleto sem número"}
              </strong>
              <span>
                {String(b["documento"] ?? "Documento sem número")}
                {b["parcela"] ? "/" + String(b["parcela"]) : ""}
              </span>
              <span className="min-w-0 break-words">{carteira.cliente(b["cliente_id"])}</span>
              <span>Venc. {dataBr(b["vencimento"])}</span>
              <strong>{brl(b["valor"])}</strong>
              <ReferenciaRegistro tipo="boleto" id={b["id"]}>
                Ver boleto
              </ReferenciaRegistro>
            </li>
          ))}
        </ul>
      )}
      {!ids ? (
        <p>Detalhes indisponíveis. Confira a instalação da fase 400.</p>
      ) : !carteira.boletos ? (
        <p>Aguardando a lista de boletos.</p>
      ) : linhas.length < pendentes.size ? (
        <p>Há boletos fora da carteira exibida. Confira a modalidade e a loja selecionadas.</p>
      ) : null}
    </div>
  );
}
