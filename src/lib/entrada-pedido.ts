import { deslocarDataISO } from "./integridade-consultas";

// Valores em centavos, com o mesmo rateio de valor_parcela_404.
export function planoEntrada(total: number, quantidade: number, valor: number | null) {
  const centavos = Math.round(total * 100);
  const entrada =
    valor === null ? Math.round(centavos / (quantidade + 1)) : Math.round(valor * 100);
  const saldo = centavos - entrada;
  const valido =
    Number.isSafeInteger(centavos) &&
    Number.isInteger(quantidade) &&
    quantidade >= 1 &&
    quantidade <= 35 &&
    entrada > 0 &&
    saldo >= quantidade;
  return {
    entrada: entrada / 100,
    saldo: saldo / 100,
    valido,
    parcelas(base: string, primeiro: number, intervalo: number) {
      if (!valido) return [];
      const valores = [
        entrada,
        ...Array.from(
          { length: quantidade },
          (_, i) => Math.floor(saldo / quantidade) + (i < saldo % quantidade ? 1 : 0),
        ),
      ];
      return valores.map((v, i) => ({
        parcela: i + 1,
        valor: v / 100,
        vencimento: i === 0 ? base : deslocarDataISO(base, primeiro + (i - 1) * intervalo),
      }));
    },
  };
}

// Identificação visual da prévia. A parcela financeira continua numerada a partir de 1.
export function rotuloParcela(numero: string, parcela: number, comEntrada: boolean) {
  if (!comEntrada) return `${numero}/${parcela}`;
  return parcela === 1 ? `${numero}/E` : `${numero}/${parcela - 1}E`;
}
