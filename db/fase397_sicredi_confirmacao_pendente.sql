-- Confere instruções pelo GET agendado; nunca reenvia PATCH, emite boleto ou confirma por tempo.
begin;
alter table public.sicredi_auto_fila_247 add column if not exists instrucao_consulta_397 jsonb;
do $migration$
declare d text;alvo text;
begin
 if to_regclass('public.sicredi_condicoes_historico_292') is null then raise exception 'Instale as fases205,292 e348 antes da fase397';end if;
 d:=pg_get_functiondef('public.sicredi_auto_reservar_247(text)'::regprocedure);
 if position('pendencias_397' in d)=0 then
  alvo:='''responsavel'',responsavel)';
  if position(alvo in d)=0 or position('order by case when f.movimento_em_348' in d)=0 then raise exception 'Reservador Sicredi não reconhecido';end if;
  d:=replace(d,alvo,'''responsavel'',responsavel,''pendencias_397'',(r.condicoes_pendente_292 is not null or r.vencimento_solicitacao_id is not null),''linha_digitavel'',r.linha_digitavel,''valor'',r.valor)');
  d:=replace(d,'order by case when f.movimento_em_348','order by case when b.condicoes_pendente_292 is not null or b.vencimento_solicitacao_id is not null then 0 else 1 end,case when f.movimento_em_348');
  execute d;
 end if;
 d:=pg_get_functiondef('public.sicredi_auto_finalizar_247(uuid,uuid,text,jsonb)'::regprocedure);
 if position('confirmacao_397' in d)=0 then
  alvo:='estado:=_situacao;';
  if position(alvo in d)=0 then raise exception 'Finalizador Sicredi não reconhecido';end if;
  d:=replace(d,alvo,alvo || $patch$
  -- confirmacao_397: lease e bloqueios já foram validados pelo finalizador original.
  if _situacao='pendente' and b.status='registrado' and
     (b.condicoes_pendente_292 is not null or b.vencimento_solicitacao_id is not null) then
   begin
    if f.actor is null or not exists(select 1 from profiles where id=f.actor and ativo)
       or not coalesce(ator_financeiro_pode_acessar_centro(f.actor,b.centro_id),false)
       or b.banco is distinct from 'sicredi' or b.canal is distinct from 'api' or b.ambiente is distinct from 'producao'
       or jsonb_typeof(_dados->'confirmacao_397'->'condicoes') is distinct from 'object'
       or (_dados->'confirmacao_397'->>'nosso_numero') is distinct from b.nosso_numero
       or (_dados->'confirmacao_397'->>'linha_digitavel') is distinct from regexp_replace(coalesce(b.linha_digitavel,''),'[^0-9]','','g')
       or (_dados->'confirmacao_397'->'condicoes'->>'nominal')::numeric is distinct from b.valor then
     raise exception 'CONSULTA_INSTRUCAO_INCOMPLETA';
    end if;
    if (_dados->'confirmacao_397'->'condicoes'->>'situacao') in('EM CARTEIRA','EM CARTEIRA PIX','VENCIDO') then
     if b.condicoes_pendente_292 is not null and exists(
       select 1 from sicredi_condicoes_historico_292 s where s.id=b.condicoes_pendente_292 and s.boleto_id=b.id
       and s.estado in('solicitado','enviado','incerto')
       and (s.esperado-'situacao')=((_dados->'confirmacao_397'->'condicoes')-'situacao')) then
      perform sicredi_finalizar_condicoes_292(f.actor,b.id,b.condicoes_pendente_292,'confirmado',_dados->'confirmacao_397'->'condicoes');
      estado:='instrucao_confirmada';
     end if;
     if b.vencimento_solicitacao_id is not null and exists(
       select 1 from sicredi_boleto_alteracoes s where s.id=b.vencimento_solicitacao_id and s.boleto_id=b.id
       and s.estado in('pendente','enviado','incerto') and s.vencimento_novo=(_dados->'confirmacao_397'->'condicoes'->>'vencimento')::date) then
      perform sicredi_finalizar_vencimento(f.actor,b.vencimento_solicitacao_id,'confirmado',(_dados->'confirmacao_397'->'condicoes'->>'vencimento')::date);
      estado:='instrucao_confirmada';
     end if;
    end if;
   exception when others then estado:='conferencia';falha:='CONFERENCIA_INSTRUCAO';end;
   update public.sicredi_auto_fila_247 set instrucao_consulta_397=jsonb_build_object('consultado_em',now(),'resultado',estado,'consulta',_dados->'confirmacao_397') where boleto_id=b.id;
  end if;
  $patch$);
  execute d;
 end if;
 -- O acompanhamento existente invalida as listas também quando uma instrução confirma.
 d:=pg_get_functiondef('public.sicredi_auto_status_247(uuid)'::regprocedure);
 alvo:='in(''liquidado'',''baixado'',''ja_processado'')';
 if position('instrucao_confirmada' in d)=0 then
  if position(alvo in d)=0 then raise exception 'Status Sicredi não reconhecido';end if;
  execute replace(d,alvo,'in(''liquidado'',''baixado'',''ja_processado'',''instrucao_confirmada'')');
 end if;
end $migration$;
create or replace function public.sicredi_agendar_instrucao_397() returns trigger
language plpgsql security definer set search_path=public as $$begin
 if new.banco='sicredi' and new.canal='api' and new.ambiente='producao' and new.status='registrado'
 and (new.condicoes_pendente_292 is not null or new.vencimento_solicitacao_id is not null)
 and (new.condicoes_pendente_292 is distinct from old.condicoes_pendente_292 or new.vencimento_solicitacao_id is distinct from old.vencimento_solicitacao_id) then
  insert into sicredi_auto_fila_247(boleto_id,proxima_consulta,movimento_em_348) values(new.id,now(),now())
   on conflict(boleto_id) do update set proxima_consulta=least(sicredi_auto_fila_247.proxima_consulta,now()),movimento_em_348=now();
 end if;return new;end$$;
revoke all on function public.sicredi_agendar_instrucao_397() from public,anon,authenticated;
drop trigger if exists sicredi_agendar_instrucao_397 on public.boletos;
create trigger sicredi_agendar_instrucao_397 after update of condicoes_pendente_292,vencimento_solicitacao_id on public.boletos
 for each row execute function public.sicredi_agendar_instrucao_397();
-- Agenda as pendências existentes, preservando reservas em andamento.
insert into public.sicredi_auto_fila_247(boleto_id,proxima_consulta,movimento_em_348)
 select id,now(),now() from public.boletos where banco='sicredi' and canal='api' and ambiente='producao' and status='registrado'
 and (condicoes_pendente_292 is not null or vencimento_solicitacao_id is not null)
 on conflict(boleto_id) do update set proxima_consulta=least(sicredi_auto_fila_247.proxima_consulta,now()),movimento_em_348=now();
notify pgrst,'reload schema';
commit;
