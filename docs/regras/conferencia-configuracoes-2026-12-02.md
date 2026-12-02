# Conferência das configurações — 02/12/2026

A revisão cruzou os controles da interface, funções e políticas SQL, parâmetros por loja e testes de negócio. A bateria geral anterior às correções passou em **108/108 suítes de PostgreSQL isolado**. As regressões das correções foram executadas separadamente, incluindo relatório com concessão/revogação, variante analítica, diagnóstico em transação somente leitura e navegador local nas larguras1366/768/390. O teste visual também confirmou a retirada de outra carteira e a nova consulta sem sair da tela. Esses resultados não comprovam a situação do banco publicado nem a operação de provedores externos sem consultá-los.

## Problemas encontrados e corrigidos

| Ponto | Correção |
| --- | --- |
| Consultar vendas de outros representantes | A lista de pedidos já seguia a opção, mas o relatório conservava os filtros fixos. A fase390 faz o relatório principal, filtros e variante por modalidade seguirem a mesma liberação. Lojas e permissão de relatório continuam necessárias. |
| Dados em cache após mudar permissões | Listas, clientes, itens e detalhes de pedidos, relatórios, cadastros e revisão delegada recebem uma chave de consulta que depende das permissões efetivas. A atualização compartilhada já existente detecta a mudança e gera nova leitura sem criar outro temporizador. |
| Alerta de estoque mínimo | O parâmetro antigo era utilizado pelo servidor, mas estava oculto nessa tela. Agora aparece como Notificar estoque abaixo do mínimo nas regras da loja. |

## Controles conferidos

- Padrão por papel, união de papéis, permissão e negação individuais, retorno à herança e retirada da liberação.
- Separação entre consultar vendas, consultar clientes e operar clientes; isolamento das lojas e proteção de escrita em pedidos alheios.
- Revisão delegada de dados, rota, limite, liberação de cadastro e representante, com validação no servidor; alterar crédito não libera PATCH direto nem mudança de perfil.
- Dispensas independentes de limite, atraso, falta de limite, desconto e margem; avisos e auditoria permanecem. Cadastro bloqueado e produto indisponível não são liberados por essas dispensas.
- Rotinas existentes de financeiro, estoque, inventário, compras, XML, separação, cargas, entregas, devoluções, comissão, extratos, relatórios, impressão, auditoria e backup nas suítes disponíveis.
- Parâmetros por loja e motores comerciais, comissão e estoque mínimo; herança da configuração global e isolamento entre lojas nas regressões existentes.

O catálogo cliente contém **80 códigos de ações tipados** e a tela de regras da loja expõe **14 parâmetros**. Isso não significa que existam 81 operações independentes nem que todas as tabelas tenham CRUD individual. Algumas ações dependem também de papel operacional e menu. O diagnóstico SQL lista o catálogo real, suas referências nas funções, vínculos inválidos, códigos ausentes, políticas antigas e parâmetros fora dessa tela, sem expor seus valores.

## O que ainda não é uma configuração individual completa

| Regra / área | Situação atual |
| --- | --- |
| Acesso ao menu e às lojas | Ações podem ter exceção individual; menus continuam por papel e lojas pelo vínculo de acesso do usuário. Permitir uma ação não concede o menu ou uma loja. |
| Papel operacional | Operações financeiras, de estoque e expedição ainda exigem o papel correspondente além da ação. A exceção individual não substitui esse papel. |
| Aprovação manual de pedido | Continua exigindo gestão. A aprovação automática de orçamento sem bloqueios é uma opção separada. |
| Cadastros gerais | A escrita administrativa de vários cadastros ainda depende de admin/gestor. Não há um conjunto independente de criar/editar/excluir para cada tabela. |
| Agenda e comissões | Mantêm os escopos próprios das respectivas rotinas; consultar outras vendas não concede operação sobre comissões alheias nem liberação financeira na Agenda. |
| Custos e markup de produtos | O mascaramento do representante sem admin permanece uma restrição própria, sem nova opção de exceção nesta entrega. |
| Alteração de representante ou preço em pedido confirmado | Conserva as condições específicas de etapa, comissão paga, boletos e cargas; as novas opções não dispensam essas condições. |
| Integridade | Identificação obrigatória, loja autorizada, estados do documento e vínculos financeiros/fiscais continuam sendo validados. Não são desligados pelos controles comerciais. |

As primeiras áreas dessa lista podem receber controles adicionais numa evolução; não devem ser apresentadas como já convertidas em opções. Requisitos de integridade não devem ser confundidos com liberações comerciais.

## Instalação e conferência do banco publicado

Após as fases386–389 já instaladas, executar `scripts/sql/corrigir-e-conferir-configuracoes.sql`. O arquivo aplica apenas a fase390, preserva concessões e retorna um diagnóstico somente leitura. A ausência de referência literal de um código não prova falha: há validadores e adaptadores dinâmicos. A saída deve ser analisada para confirmar a instalação publicada.
