import { brl } from "@/lib/formatacao";
import { type Cobranca, type Escolhas } from "@/lib/decisao-boleto";
import { Textarea } from "./ui/textarea";
export function DecidirBoletos({
  lista,
  escolhas,
  alterar,
  parcial,
  ocupado,
}: {
  lista: Cobranca[];
  escolhas: Escolhas;
  alterar: (value: Escolhas) => void;
  parcial: boolean;
  ocupado: boolean;
}) {
  if (!lista.length) return null;
  return (
    <fieldset
      disabled={ocupado}
      className="space-y-3 rounded-lg border-2 border-amber-500 bg-amber-50 p-3 text-sm text-amber-950"
    >
      <p className="font-bold">Atenção · cobrança bancária ativa</p>
      <p>
        {parcial
          ? "Pagamento parcial. O boleto continua ativo. Confira o valor em aberto."
          : "Receber no financeiro não cancela o boleto. Para cancelar, confirme o envio ao banco após salvar o pagamento."}
      </p>
      {lista.map((b) => (
        <div key={b.id} className="space-y-2 border-t border-amber-300 pt-2">
          <strong className="capitalize">
            {b.banco} · {b.nosso_numero || "Sem número"} · {brl(b.valor)}
          </strong>
          {b.pendente ? (
            <p>Baixa já solicitada. Aguarde o banco.</p>
          ) : (
            !parcial && (
              <>
                {(["cancelar", "manter"] as const).map((d) => (
                  <label className="flex items-center gap-2" key={d}>
                    <input
                      type="radio"
                      name={"boleto-" + b.id}
                      checked={escolhas[b.id]?.decisao === d}
                      onChange={() =>
                        alterar({ ...escolhas, [b.id]: { decisao: d, justificativa: "" } })
                      }
                    />
                    {d === "cancelar" ? "Solicitar cancelamento" : "Manter boleto ativo"}
                  </label>
                ))}
                {escolhas[b.id]?.decisao === "manter" && (
                  <Textarea
                    required
                    maxLength={1000}
                    placeholder="Justificativa obrigatória"
                    aria-label="Justificativa para manter ativo"
                    value={escolhas[b.id]?.justificativa}
                    onChange={(e) =>
                      alterar({
                        ...escolhas,
                        [b.id]: { decisao: "manter", justificativa: e.target.value },
                      })
                    }
                  />
                )}
              </>
            )
          )}
        </div>
      ))}
    </fieldset>
  );
}
