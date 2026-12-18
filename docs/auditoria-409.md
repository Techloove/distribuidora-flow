# Auditoria operacional da versão 1.87.0

## Implantação

1. No SQL Editor do projeto de produção, executar apenas [fase 409](../db/fase409_diagnostico.sql). A instalação é transacional e pode ser repetida. Requer as rotinas financeiras anteriores. Nenhum título é baixado na instalação.
2. Como administrador, abrir Central de Pendências e Central de Diagnóstico. Conferir uma loja e depois todas as lojas permitidas. Comparar os alertas com o histórico dos boletos. Um recebimento externo pode deixar uma cobrança registrada até o banco confirmar o cancelamento.
3. Em homologação, abrir a mesma baixa em duas sessões. Na primeira, registrar um valor parcial. Na segunda, tentar confirmar com o saldo anterior. Verificar a recusa e conferir que há um único movimento. Para um lote com saldo desatualizado, nenhum título deve ser baixado.
4. Em caso de falha, guardar o código e o horário da consulta. Não repetir uma baixa após uma falha de rede sem conferir o histórico e o extrato.

## Cobertura e limites

- Contas a receber e a pagar usam a nova conferência dentro da transação quando a fase está instalada. O caminho antigo permanece disponível para clientes anteriores. Sem a nova RPC, a tela avisa e compara saldos antes de enviar. Essa leitura separada deixa uma janela de concorrência.
- O pagamento de pedidos e compras compara a última atualização do documento antes de salvar. A verificação não bloqueia a edição de itens nem cobre uma gravação concorrente entre a consulta e o envio.
- O painel usa a loja e abrange as duas modalidades. Inclui boletos registrados e liquidados em produção via API. Uma pendência acima de uma hora é um critério de triagem para operações Sicoob, mudanças de vencimento e condições Sicredi. Os 15 minutos sem chamada são um alerta interno. Nenhum desses limites representa prazo garantido pelo banco.
- O painel verifica tarifas com estado de conferência ou lançamento sem movimento. O alerta de duplicidade compara cobranças ativas do mesmo título, não o número do pedido. Cobranças canceladas ficam fora da amostra.
- O resumo para suporte contém contagens dos primeiros 50 alertas, totais, versão e horários das rotinas. O tempo exibido inclui rede e processamento no servidor.
- Testes locais com dados sintéticos cobriram soma de 10 mil saldos, divisão de valores em 1 a 36 parcelas, acesso administrativo, isolamento entre lojas e rejeição de saldos antigos. O teste scripts/test-fase409.mjs simula as rotinas financeiras antigas e não realiza operações bancárias.

## Manutenção com acesso administrativo

- Salvar periodicamente a saída de [saúde operacional](../db/saude_operacional_somente_leitura.sql). Comparar tamanho das tabelas, volume, estatísticas e esperas em horários equivalentes. O inventário de funções é parcial.
- Se a extensão pg_stat_statements já estiver disponível, usar [consultas de maior custo acumulado](../db/consultas_lentas_somente_leitura.sql). Conferir frequência, tempo médio e leitura em disco com o plano real antes de adicionar índices. Evitar enviar textos de consultas contendo dados pessoais.
- Conferir no provedor a última cópia concluída e o período de retenção. Validar restauração em ambiente isolado com automações bancárias e envios desativados.
- Para validar os resultados reais, comparar uma competência fechada por loja. Separar data comercial das vendas, aprovação das comissões, vencimento dos títulos e dia do movimento no caixa. Conferir encargos, descontos, frete, custo, tarifas e estornos antes de comparar margem, DRE e painel. A validação contábil em produção permanece pendente.
