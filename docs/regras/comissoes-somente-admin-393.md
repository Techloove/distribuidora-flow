# Comissões somente por administradores

A fase393 adiciona uma restrição global configurável, inicialmente ativada. A opção fica em **Usuários e papéis → Restrições administrativas → Pagamento e estorno de comissões somente por administradores**.

Ativada, somente usuários com o papel `admin` podem executar as operações. Gestor sem admin, financeiro e outros usuários são bloqueados mesmo que tenham a ação concedida no grupo ou individualmente. A restrição afeta as quatro rotinas de pagamento/estorno da fase391 e suas proteções de registros e títulos vinculados. As demais permissões do Gestor são preservadas.

Somente um administrador pode consultar ou alterar essa configuração pela aplicação. Desativá-la restaura a avaliação anterior de papel operacional, menu, permissão e exceção individual. Não concede automaticamente novas permissões. Admin/gestor conservam as regras de gestão existentes fora dessa restrição.

A escolha é persistida, auditada e protegida contra sobrescrita simultânea. Reaplicar a fase393 não reativa uma opção que o administrador desativou. A configuração é global para todas as lojas; não altera títulos, pagamentos ou concessões existentes durante a instalação.

O servidor aplica a restrição em `tem_permissao` e `pode_rotina`. A lista de permissões efetivas deixa de incluir a ação para não administradores enquanto a restrição estiver ativada. A interface usa essa lista inclusive para Gestor, mantendo a sincronização única já existente. As cópias internas dos validadores não têm execução pública. A escrita direta no registro da configuração é revogada.

As operações de manutenção SQL e serviços confiáveis sem identidade de usuário preservam o tratamento existente da fase391. A configuração regula os usuários da aplicação; não cria acesso para serviços ou altera credenciais.

Instalação após a fase391: executar `scripts/sql/comissoes-somente-administradores.sql` integralmente. O arquivo retorna um diagnóstico da configuração e das proteções instaladas. Instalação remota deve ser conferida pela saída; os testes de PostgreSQL descartável e navegador local não executam pagamentos em produção.
