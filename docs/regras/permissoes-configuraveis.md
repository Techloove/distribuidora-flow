# Regras e liberações configuráveis — 1.71.0

Instalação: executar integralmente `scripts/sql/instalar-regras-e-liberacoes-configuraveis.sql` no SQL Editor. O arquivo reúne as fases386–389 em uma transação. Reaplicar não apaga exceções nem restaura concessões removidas.

Em **Usuários e papéis**, o grupo define o padrão; uma exceção individual prevalece. `Herdar` remove a exceção e volta a acompanhar o grupo. Usuários com vários papéis herdam a união das permissões; uma negação individual bloqueia a ação. Administrador e gestor preservam o acesso total existente. Módulo, loja e papel operacional continuam necessários.

| Área | Controles disponíveis |
| --- | --- |
| Alcance | Consultar outras vendas; consultar outras carteiras; operar outras carteiras |
| Cliente | Revisar dados; definir rota; definir limite; liberar cadastro pendente; transferir representante |
| Crédito | Vender acima do limite; com títulos atrasados; sem limite cadastrado |
| Comercial | Desconto acima do máximo; margem abaixo do mínimo; falta de estoque; aprovação automática de orçamento sem outros bloqueios |
| Pedido | Criar pedido/orçamento; adicionar/editar/remover itens; confirmar venda |
| Demais módulos | Todas as permissões já cadastradas no catálogo, agrupadas pelo módulo, inclusive as ações financeiras herdadas sem módulo |
| Parâmetros por loja | Critérios de crédito e atraso, tolerância, descontos e margens, estoque mínimo, comissão e exigências fiscais |

Consulta de outras vendas não concede escrita em pedidos alheios nem acesso geral ao cadastro dos clientes. Os dados mínimos do cliente necessários à venda consultada e à impressão são obtidos por operação validada. Custos de produtos continuam protegidos. Operar outra carteira exige também consultá-la e possuir a permissão da ação.

Para preservar o comportamento anterior, criar/editar/confirmar pedidos e vender sem limite em cadastros legados são concedidos inicialmente aos papéis existentes. Ampliações de carteira, dispensas e revisão delegada começam negadas. Cadastro pendente e cliente bloqueado continuam exigindo revisão; dispensar limite ou atraso não os libera. A dispensa comercial de falta de estoque não desativa reserva, saldo negativo nem movimentação física.

A revisão delegada de clientes acontece em formulário próprio no Cadastro unificado. Não concede acesso a alterar limites por PATCH direto, perfis ou outros campos protegidos. Exceções individuais têm controle contra sobrescrita simultânea. A revisão e a confirmação com dispensas comerciais são auditadas.

## Limites da configuração

O catálogo lista ações que possuem controle existente, e as novas regras acima possuem validação no servidor. Não cria automaticamente uma opção de CRUD para cada tabela interna. Vínculos obrigatórios, autenticação, lojas autorizadas, etapas financeiras/fiscais e consistência de documentos não são dispensados por essas opções. Outros critérios específicos de módulos continuam em suas configurações próprias ou exigem implementação adicional antes de virar uma opção funcional.

## Verificação

- `node scripts/check-regras-configuraveis-386.cjs`: precedência, herança, revogação, concorrência, carteiras, lojas, impressão e crédito delegado com PostgreSQL isolado.
- `node scripts/check-liberacoes-comerciais-389.cjs`: motor de validação instalado, dispensas independentes, avisos, bloqueios preservados e auditoria.
- `node scripts/check-regras-usuarios-visual.cjs`: servidor local com respostas fictícias; grupo, exceção, gravação e larguras1366/768/390. Requer Playwright e Chromium.

Os testes isolados não certificam integração com o banco publicado antes da instalação SQL.
