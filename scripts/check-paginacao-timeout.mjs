import assert from "node:assert/strict";
import { lerPaginas } from "../src/lib/paginacao.ts";

const dados = Array.from({ length: 487 }, (_, i) => i);
const timeout = { data: null, error: { message: "canceling statement due to statement timeout" } };
const chamadas = [];
const lista = await lerPaginas(
  async (inicio, fim) => {
    chamadas.push(inicio);
    if (inicio === 250 && fim === 499) return timeout;
    return { data: dados.slice(inicio, fim + 1), error: null };
  },
  250,
  100000,
  75,
);
assert.deepEqual(lista, dados);
assert.deepEqual(chamadas, [0, 250, 250, 325, 400, 475]);
for (const erro of [timeout, { data: null, error: { message: "permission denied" } }]) {
  let tentativas = 0;
  await assert.rejects(
    lerPaginas(
      async () => {
        tentativas++;
        return erro;
      },
      250,
      100000,
      75,
    ),
    { message: erro.error.message },
  );
  assert.equal(tentativas, erro === timeout ? 2 : 1);
}
