-- Torna efetiva a permissão legada, preservando os motores financeiros instalados.
begin;
-- Registro privado: reinstalar um motor antigo não deve restaurar uma concessão retirada.
create table if not exists public.migracoes_configuracao_391(chave text primary key,aplicada_em timestamptz not null default now());
alter table public.migracoes_configuracao_391 enable row level security;
revoke all on public.migracoes_configuracao_391 from public,anon,authenticated;
grant select on public.migracoes_configuracao_391 to service_role;
do $$declare r record;d text;primeira boolean;begin
 if to_regprocedure('public.admin_salvar_permissoes_usuario_386(uuid,jsonb,jsonb)') is null then raise exception 'Aplique a fase386 antes da fase391';end if;
 insert into public.migracoes_configuracao_391(chave) values('financeiro_comissoes_inicial') on conflict do nothing returning true into primeira;
 insert into public.permissoes(codigo,nome,grupo,ordem,modulo,descricao)
 values('comissoes_pagar','Pagar e estornar comissões','Comissões',140,'/comissoes','Autoriza gerar ou cancelar lotes e agendamentos de comissão. Exige também papel financeiro, loja autorizada e os demais requisitos da operação; pagamento proporcional conserva sua permissão específica. A baixa e a alteração financeira dos títulos vinculados exigem também as permissões financeiras próprias.')
 on conflict(codigo) do update set nome=excluded.nome,grupo=excluded.grupo,modulo=excluded.modulo,descricao=excluded.descricao;
 -- Antes desta fase, o financeiro já podia pagar. Concessão única conserva esse acesso.
 if primeira then insert into public.role_permissoes(role,permissao) select codigo,'comissoes_pagar' from public.papeis where codigo='financeiro' on conflict do nothing;end if;
 for r in select * from(values
 ('pagar_comissoes(uuid,uuid[],date,uuid,uuid,uuid,text)'),
 ('cancelar_pagamento_comissao(uuid,text)'),
 ('agendar_comissao_217(uuid,numeric,date,uuid)'),
 ('estornar_comissao_217(uuid,text)')) x(assinatura) loop
  if to_regprocedure('public.'||r.assinatura) is null then raise exception 'Rotina ausente: %',r.assinatura;end if;
  select pg_get_functiondef(to_regprocedure('public.'||r.assinatura)) into d;
  if r.assinatura like 'pagar_comissoes(%' then
   d:=replace(d,'min(cm.centro_id)','min(cm.centro_id::text)::uuid');
  end if;
  if r.assinatura='cancelar_pagamento_comissao(uuid,text)' and position('-- escopo_estorno_391' in d)=0 then
   if position('select * into lote from public.comissao_pagamentos where id = _pagamento_id;' in d)=0 then raise exception 'Revisar motor de estorno antes de instalar a fase391';end if;
   d:=replace(d,'select * into lote from public.comissao_pagamentos where id = _pagamento_id;',$novo$select * into lote from public.comissao_pagamentos where id = _pagamento_id for update;
 -- escopo_estorno_391
 if lote.id is not null and not public.usuario_pode_acessar_centro(lote.centro_id) then raise exception 'Pagamento de comissão de loja sem acesso';end if;
 if lote.conta_pagar_id is not null then
  perform 1 from public.contas_pagar where id=lote.conta_pagar_id for update;
  if exists(select 1 from public.contas_pagar where id=lote.conta_pagar_id and (centro_id is distinct from lote.centro_id or not public.usuario_pode_acessar_centro(centro_id))) then raise exception 'Conta vinculada de loja incompatível ou sem acesso';end if;
 end if;
$novo$);
  end if;
  if position('-- pagamento_permissao_391' in d)=0 then
   d:=regexp_replace(d,'\mBEGIN\M',E'BEGIN\n -- pagamento_permissao_391\n if not coalesce(public.usuario_ativo(),false) or not coalesce(public.can_finance(auth.uid()),false) or not coalesce(public.pode_rotina(''comissoes_pagar''),false) then raise exception ''Pagamento e estorno de comissões não liberados para esta conta'';end if;\n','i');
  end if;
  execute d;
 end loop;
end $$;
-- Fecha os caminhos de escrita direta e de alteração financeira de títulos vinculados.
create or replace function public.proteger_pagamento_comissao_391() returns trigger
language plpgsql security definer set search_path=public as $$declare controla boolean:=true;begin
 if auth.uid() is null then return coalesce(new,old);end if; -- manutenção SQL/serviço confiável sem usuário
 if tg_table_name='comissoes' then
  if tg_op='INSERT' then controla:=new.status='paga';
  elsif tg_op='DELETE' then controla:=old.status='paga';
  else controla:=old.status is distinct from new.status and (old.status='paga' or new.status='paga');end if;
 elsif tg_table_name='contas_pagar' then
  controla:=exists(select 1 from public.comissao_pagamentos where conta_pagar_id=old.id) or exists(select 1 from public.comissao_parcelas where conta_pagar_id=old.id);
  if tg_op='UPDATE' then
   controla:=controla and (new.status is distinct from old.status or new.valor is distinct from old.valor or new.valor_pago is distinct from old.valor_pago or new.vencimento is distinct from old.vencimento or new.centro_id is distinct from old.centro_id or new.conta_financeira_id is distinct from old.conta_financeira_id);
  end if;
 end if;
 if controla and (not coalesce(public.usuario_ativo(),false) or not coalesce(public.can_finance(auth.uid()),false) or not coalesce(public.pode_rotina('comissoes_pagar'),false)) then raise exception 'Pagamento e estorno de comissões não liberados para esta conta';end if;
 return coalesce(new,old);
end $$;
revoke all on function public.proteger_pagamento_comissao_391() from public,anon,authenticated;
create index if not exists comissao_pagamentos_conta_391 on public.comissao_pagamentos(conta_pagar_id);
create index if not exists comissao_parcelas_conta_391 on public.comissao_parcelas(conta_pagar_id);
drop trigger if exists proteger_pagamento_comissao_391 on public.comissoes;
create trigger proteger_pagamento_comissao_391 before insert or update or delete on public.comissoes for each row execute function public.proteger_pagamento_comissao_391();
drop trigger if exists proteger_pagamento_comissao_391 on public.contas_pagar;
create trigger proteger_pagamento_comissao_391 before update or delete on public.contas_pagar for each row execute function public.proteger_pagamento_comissao_391();
do $$declare t text;begin
 foreach t in array array['comissao_pagamentos','comissao_pagamento_itens','comissao_parcelas'] loop
  execute format('drop trigger if exists proteger_pagamento_comissao_391 on public.%I',t);
  execute format('create trigger proteger_pagamento_comissao_391 before insert or update or delete on public.%I for each row execute function public.proteger_pagamento_comissao_391()',t);
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
