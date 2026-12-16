-- A primeira referência de cartório prevalece mesmo se novas custas forem lançadas.
-- Mantém histórico, valores, permissões e todas as demais verificações da fase 402.
begin;
do $fase$
declare
 alvo regprocedure := to_regprocedure('public.reservar_sustacao_402(uuid,uuid,text,text,text)');
 fonte text;
 anterior text := 'max(data_referencia) filter(where tipo=''cartorio'')';
 nova text := 'min(data_referencia) filter(where tipo=''cartorio'')';
begin
 if alvo is null then raise exception 'Instale a fase 402 antes da 403'; end if;
 fonte := pg_get_functiondef(alvo);
 if position(nova in fonte)>0 then return; end if;
 if position(anterior in fonte)=0 then raise exception 'Revise a função de sustação antes de aplicar a fase 403'; end if;
 execute replace(fonte, anterior, nova);
end $fase$;
commit;
