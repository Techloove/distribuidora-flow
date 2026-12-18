import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { useListaPaginada } from "../src/components/ui/lista-paginada";

function Amostra({ lista }: { lista: number[] }) {
  const { itens, controles } = useListaPaginada(lista, "todos");
  return (
    <>
      {controles}
      <table>
        <tbody>
          {itens.map((n) => (
            <tr key={n}>
              <td>{n}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

test("lista extensa monta apenas a primeira página e preserva a coleção completa", () => {
  const lista = Array.from({ length: 2501 }, (_, i) => i + 1);
  const html = renderToStaticMarkup(<Amostra lista={lista} />);
  expect(html.match(/<tr>/g)).toHaveLength(50);
  expect(html.match(/<option /g)).toHaveLength(51);
  expect(lista).toHaveLength(2501);
});

test("até 50 linhas dispensa navegação", () => {
  expect(
    renderToStaticMarkup(
      <Amostra
        lista={Array(50)
          .fill(0)
          .map((_, i) => i)}
      />,
    ),
  ).not.toContain("<nav");
});
