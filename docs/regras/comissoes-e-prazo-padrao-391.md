# Comissões e prazo padrão — fases391 e392

Executar integralmente `scripts/sql/ativar-comissoes-e-prazo-padrao.sql` após as fases386–390. O pacote aplica as duas mudanças em uma transação e retorna diagnóstico ao final. Não gera pagamentos nem recalcula títulos existentes durante a instalação.

## Pagar e estornar comissões

O código legado `comissoes_pagar` passa a ter efeito no módulo Comissões. Gerar ou cancelar lotes, agendar ou estornar comissões proporcionais e alterar financeiramente títulos vinculados exigem essa permissão. Mantém o papel financeiro, lojas autorizadas, recebimentos elegíveis e controles da operação original. O proporcional exige também `comissao_proporcional_operar`.

A geração de lote cria uma conta a pagar; não representa transferência bancária. A baixa do título vinculado exige tanto essa permissão como as permissões financeiras próprias. Notas descritivas nos títulos continuam separadas das alterações de valor, vencimento, conta, loja, baixa e situação.

O papel financeiro recebe a concessão inicial uma única vez para conservar seu acesso anterior. Admin/gestor mantêm os acessos totais existentes. É possível retirar a concessão do grupo, negar individualmente ou permitir uma exceção. Reaplicar preserva as retiradas. Conceder somente a ação a um representante não substitui o papel financeiro.

A validação também protege registros e títulos vinculados contra escrita direta. A manutenção SQL e serviços confiáveis sem usuário autenticado conservam suas operações. A busca por vínculos de contas usa índices próprios.

Foram corrigidos o agregado de UUID do centro do lote e o estorno de lote sem acesso à loja. O estorno bloqueia os registros envolvidos e mantém a exigência de estornar uma baixa financeira antes de cancelar o lote.

## Intervalo padrão entre parcelas

Em Usuários e papéis → Regras gerais por loja, configure de 0 a 3650 dias. O valor inicial existente é preservado. Sem sobreposição da loja, usa o parâmetro global; sem valor definido, usa 30 dias.

- Nos lançamentos manuais de receber e pagar, a sugestão acompanha a loja até o usuário editar o intervalo. Depois da edição, respeita o valor explícito, inclusive zero.
- Em nova forma de pagamento, a loja selecionada fornece a sugestão inicial; o operador pode alterar antes de salvar. Editar uma condição existente não substitui seu intervalo pelo padrão.
- No servidor, omissão ou NULL do intervalo usa o prazo da forma informada; sem forma, usa o padrão da loja. Um intervalo explícito prevalece.
- Pedidos sem forma de pagamento passam a usar o padrão entre parcelas. A primeira data e a origem pela aprovação são mantidas. Formas explícitas prevalecem.
- Títulos já gerados não são recalculados. Mudar o padrão afeta novos cálculos.

O cadastro de formas continua com o alcance existente. A sugestão no formulário não redefine automaticamente as condições já salvas.

## Validação

As suítes PGlite das fases391/392 exercitam pagamentos e estornos reais em banco descartável, concessão/negação individual, retirada do grupo sem restauração na reaplicação, baixa/alteração direta de vínculos, loja e papel obrigatórios, preservação de títulos, centavos e precedência de intervalos. Não fazem chamadas bancárias.

Os testes de navegador usam somente servidor local e respostas fictícias, verificando financeiro permitido/negado, envio de lote, sugestão de intervalo em nova condição e edição manual no parcelamento em computador, celular e tablet. A saída do diagnóstico deve ser conferida após a instalação no banco publicado.
