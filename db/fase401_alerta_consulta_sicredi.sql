-- Apenas a apresentação do alerta. Mantém o diagnóstico original, a fila e os saldos.
begin;
do $mig$
declare
 d text:=pg_get_functiondef('public.sicredi_auto_status_247(uuid)'::regprocedure);
 filtro text:=$f$f.erro is not null and b.status<>'liquidado' and (b.status='registrado' or f.resultado='conferencia')$f$;
 ids text:='jsonb_agg(b.id order by b.vencimento,b.id) filter(where '||filtro||')';
 detalhe text:=$d$jsonb_object_agg(b.id::text,jsonb_build_object(
   'erro',f.erro,'quando',f.ultima_consulta,'tipo',f.diagnostico_277->>'tipo',
   'etapa',f.diagnostico_277->>'etapa','http',f.diagnostico_277->>'http_status'))$d$;
begin
 if position('motivos_401' in d)>0 then return;end if;
 if position(ids in d)=0 or position('pendencias_ids_400' in d)=0
 or to_regclass('public.boleto_acompanhamento_399') is null then
  raise exception 'Confira as fases 399 e 400 antes de instalar a fase 401';
 end if;
 d:=replace(d,ids,ids||',''motivos_401'','||detalhe||' filter(where '||filtro||')');
 -- Os três agregados usam exatamente a mesma condição.
 execute replace(d,filtro,filtro||$teste$
 and not exists(
   select 1 from public.boleto_acompanhamento_399 m
   where f.erro='CONSULTA_FALHOU' and f.resultado='consulta_falhou'
    and b.banco='sicredi' and b.canal='api' and b.ambiente='producao' and b.status='registrado'
    and m.boleto_id=b.id and m.chave='manual' and m.http between 200 and 299
    and m.registrado_em>f.ultima_consulta
    and upper(trim(m.situacao)) in ('EM CARTEIRA','EM CARTEIRA PIX','VENCIDO')
 )$teste$);
end $mig$;
notify pgrst,'reload schema';
commit;
