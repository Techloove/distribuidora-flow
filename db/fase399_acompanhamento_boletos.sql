-- Requer 359,362,363,397. Apenas acompanhamento, sem reenviar comandos.
begin;
create table if not exists public.boleto_acompanhamento_399(
 boleto_id uuid not null references public.boletos(id) on delete cascade,
 chave text not null, evento text not null, http smallint check(http between 100 and 599),
 situacao text, ocorrencias jsonb, registrado_em timestamptz not null default clock_timestamp(),
 primary key(boleto_id,chave)
);
alter table public.boleto_acompanhamento_399 enable row level security;
revoke all on public.boleto_acompanhamento_399 from public,anon,authenticated;
grant select on public.boleto_acompanhamento_399 to authenticated;
grant select,insert,update on public.boleto_acompanhamento_399 to service_role;
drop policy if exists acompanhar_399 on public.boleto_acompanhamento_399;
create policy acompanhar_399 on public.boleto_acompanhamento_399 for select to authenticated
 using(exists(select 1 from public.boletos b where b.id=boleto_id and public.usuario_pode_acessar_centro(b.centro_id)));

-- Uma linha por origem de consulta, sem copiar respostas brutas.
create or replace function public.boleto_consulta_399() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
declare dados jsonb;
begin
 if new.ultima_consulta is null or new.ultima_consulta is not distinct from old.ultima_consulta then return new;end if;
 if tg_table_name='sicoob_auto_fila_358' then
  if new.erros<>0 then return new;end if;
  dados:=new.diagnostico->'ocorrencias399';
 elsif new.erro is not null or new.resultado='adiado' then return new;
 end if;
 insert into public.boleto_acompanhamento_399(boleto_id,chave,evento,situacao,registrado_em,ocorrencias)
 values(new.boleto_id,'auto','Consulta automática',new.resultado,new.ultima_consulta,dados)
 on conflict(boleto_id,chave) do update set situacao=excluded.situacao,registrado_em=excluded.registrado_em,
 ocorrencias=coalesce(excluded.ocorrencias,boleto_acompanhamento_399.ocorrencias);
 return new;
exception when others then
 raise warning 'Falha no registro da consulta 399 (%)',sqlstate;
 return new;
end $$;
revoke all on function public.boleto_consulta_399() from public,anon,authenticated;
drop trigger if exists consulta_399 on public.sicoob_auto_fila_358;
create trigger consulta_399 after update of ultima_consulta on public.sicoob_auto_fila_358 for each row execute function public.boleto_consulta_399();
drop trigger if exists consulta_399 on public.sicredi_auto_fila_247;
create trigger consulta_399 after update of ultima_consulta on public.sicredi_auto_fila_247 for each row execute function public.boleto_consulta_399();

insert into public.boleto_acompanhamento_399(boleto_id,chave,evento,situacao,registrado_em)
 select boleto_id,'auto','Consulta automática',resultado,ultima_consulta from public.sicoob_auto_fila_358 where ultima_consulta is not null and erros=0
 union all select boleto_id,'auto','Consulta automática',resultado,ultima_consulta from public.sicredi_auto_fila_247 where ultima_consulta is not null and erro is null and resultado<>'adiado'
 on conflict do nothing;

-- Retornos auditados antes da instalação não permitem distinguir a origem da consulta.
insert into public.boleto_acompanhamento_399(boleto_id,chave,evento,situacao,registrado_em)
 select distinct on (b.id) b.id,'manual','Consulta registrada',a.detalhe->>'situacao',a.created_at
 from public.auditoria a join public.boletos b on a.registro_id=b.id
 where a.acao='consultar_sicoob_316' and a.tabela='boletos' and b.banco='sicoob'
 and b.ambiente='producao' and b.sicoob_pendente_316 is not null
 order by b.id,a.created_at desc on conflict do nothing;

-- Bônus de tempo limitado para não impedir indefinidamente o atendimento da fila normal.
do $mig$
declare d text; alvo text; assinatura text; a text;
begin
 foreach assinatura in array array['public.sicoob_auto_reservar_358(text)','public.sicoob_auto_disparar_358()'] loop
  d:=pg_get_functiondef(assinatura::regprocedure);
  if position('fila399' in d)>0 then continue;end if;
  a:=case when assinatura like '%reservar%' then 'z' else 'b' end;
  alvo:=a||'.status in(''registrado'',''liquidado'')';
  if position(alvo in d)=0 then raise exception 'Função Sicoob incompatível %',assinatura;end if;
  d:=replace(d,alvo,alvo||format(' /*fila399*/ and (%1$s.status<>''liquidado'' or %1$s.sicoob_recebimento_359 is null or %1$s.sicoob_pendente_316 is not null)',a));
  if a='z' then
   alvo:='order by coalesce(f.proxima_consulta,''epoch''::timestamptz),z.id limit 5';
   if position(alvo in d)=0 then raise exception 'Ordem Sicoob incompatível';end if;
   d:=replace(d,alvo,$ord$order by
    coalesce(f.proxima_consulta,z.created_at) - case
     when exists(select 1 from public.sicoob_operacoes_316 op where op.id=z.sicoob_pendente_316 and op.boleto_id=z.id and op.tipo='baixar') then interval '6 hours'
     when z.sicoob_pendente_316 is not null then interval '3 hours'
     when z.status='registrado' and z.vencimento<(now() at time zone 'America/Sao_Paulo')::date then interval '20 minutes'
     else interval '0' end,z.id limit 5$ord$);
  end if;
  execute d;
 end loop;
 d:=pg_get_functiondef('public.sicredi_auto_reservar_247(text)'::regprocedure);
 if position('fila399' in d)=0 then
  alvo:='order by case when b.condicoes_pendente_292 is not null or b.vencimento_solicitacao_id is not null then 0 else 1 end,case when f.movimento_em_348>coalesce(f.ultima_consulta,''epoch''::timestamptz) then 0 else 1 end,coalesce(f.ultima_consulta,''epoch''::timestamptz),b.vencimento,b.id';
  if position(alvo in d)=0 then raise exception 'Instale a fase 397 e confira a fila Sicredi';end if;
  d:=replace(d,alvo,$ord$order by /*fila399*/
   coalesce(f.proxima_consulta,b.created_at) - case
    when b.retorno->>'cancelamento_sicredi_pendente'='true' then interval '6 hours'
    when b.condicoes_pendente_292 is not null or b.vencimento_solicitacao_id is not null then interval '3 hours'
    when f.movimento_em_348>coalesce(f.ultima_consulta,'epoch'::timestamptz) then interval '2 hours'
    when b.vencimento<hoje then interval '20 minutes'
    else interval '0' end,b.vencimento,b.id$ord$);
  execute d;
 end if;
end $mig$;
notify pgrst,'reload schema';
commit;
