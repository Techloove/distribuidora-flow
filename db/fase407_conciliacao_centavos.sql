-- Após 394 e 395. Não movimenta títulos durante a instalação.
-- A diferença positiva inferior a R$ 1,00 só é aceita com encargos bancários.
begin;
do $sicredi$
declare
 f text:=pg_get_functiondef('public.sicredi_liquidar_api_224(uuid,uuid,jsonb)'::regprocedure);
 delta text:='v-round(b.valor+j+m-d-a,2)';
begin
 if strpos(f,'centavos_sicredi_407')>0 then return; end if;
 if strpos(f,delta||'=0.01 and j+m>0')=0 or strpos(f,'if '||delta||'=0.01 then')=0
    or strpos(f,'coalesce(acrescimo,0)+0.01 where id=cr.id;')=0 or strpos(f,'''ajuste_acrescimo'',0.01')=0 then
  raise exception 'Confira a instalação da fase 394 antes da fase 407';
 end if;
 f:=replace(f,delta||'=0.01','('||delta||') between 0.01 and 0.99');
 f:=replace(f,'coalesce(acrescimo,0)+0.01 where id=cr.id;','coalesce(acrescimo,0)+('||delta||') where id=cr.id;');
 f:=replace(f,'''ajuste_acrescimo'',0.01','''ajuste_acrescimo'',('||delta||')');
 f:=replace(f,'-- arredondamento_liquidacao_394: somente +0,01 com encargos bancários positivos.','-- centavos_sicredi_407');
 f:=replace(f,'Diferença positiva de um centavo nos encargos','Diferença positiva de centavos nos encargos');
 if strpos(f,'centavos_sicredi_407')=0 then raise exception 'Versão Sicredi incompatível'; end if;
 execute f;
end $sicredi$;

do $sicoob$
declare
 f text:=pg_get_functiondef('public.sicoob_liqui_receber_359(public.sicoob_liqui_jobs_359,uuid,jsonb)'::regprocedure);
 delta text:='v-round(n+m-ds-a,2)';
begin
 if strpos(f,'centavos_sicoob_407')>0 then return; end if;
 if strpos(f,delta||'=0.01 and m>0')=0 or strpos(f,'if '||delta||'=0.01 then')=0
    or strpos(f,'+m+('||delta||')')=0 or strpos(f,'''ajuste_acrescimo'',0.01')=0 then
  raise exception 'Confira a instalação da fase 395 antes da fase 407';
 end if;
 f:=replace(f,delta||'=0.01','('||delta||') between 0.01 and 0.99');
 f:=replace(f,'''ajuste_acrescimo'',0.01','''ajuste_acrescimo'',('||delta||')');
 f:=replace(f,'-- arredondamento_sicoob_395:', '-- centavos_sicoob_407:');
 f:=replace(f,'Diferença positiva de um centavo nos encargos','Diferença positiva de centavos nos encargos');
 if strpos(f,'centavos_sicoob_407')=0 then raise exception 'Versão Sicoob incompatível'; end if;
 execute f;
end $sicoob$;
notify pgrst,'reload schema';
commit;
