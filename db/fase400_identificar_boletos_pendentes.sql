-- Complementa os totais existentes com os IDs dos mesmos boletos.
-- Preserva validações de acesso, escopo da loja, executor e agendamentos.
begin;
do $mig$
declare d text; alvo text;
begin
 d:=pg_get_functiondef('public.sicredi_auto_status_247(uuid)'::regprocedure);
 if position('pendencias_ids_400' in d)=0 then
  alvo:=$sql$count(*) filter(where f.erro is not null and b.status<>'liquidado' and (b.status='registrado' or f.resultado='conferencia'))$sql$;
  if position(alvo in d)=0 or position('instrucao_confirmada' in d)=0 then
   raise exception 'Confira a fase 397 antes de instalar a fase 400';
  end if;
  execute replace(d,alvo,alvo||',''pendencias_ids_400'','||replace(alvo,'count(*)','jsonb_agg(b.id order by b.vencimento,b.id)'));
 end if;
 d:=pg_get_functiondef('public.sicoob_auto_status_358(uuid,uuid)'::regprocedure);
 if position('falhas_ids_400' in d)=0 then
  alvo:='(select count(*) from sicoob_auto_fila_358 f join boletos b on b.id=f.boleto_id where b.centro_id=_centro and f.erros>0)';
  if position(alvo in d)=0 then raise exception 'Confira a fase 363 do Sicoob';end if;
  d:=replace(d,alvo,alvo||',''falhas_ids_400'','||replace(alvo,'count(*)','jsonb_agg(b.id order by b.vencimento,b.id)'));
  alvo:=$sql$(select count(*) from sicoob_liqui_eventos_359 where centro_id=_centro and estado='conferir')$sql$;
  if position(alvo in d)=0 then raise exception 'Confira a rotina de liquidações do Sicoob';end if;
  execute replace(d,alvo,alvo||',''liqui_ids_400'','||replace(alvo,'count(*)','jsonb_agg(distinct boleto_id)'));
 end if;
end $mig$;
notify pgrst,'reload schema';
commit;
