-- Guarda descrição bancária das tarifas de extrato para identificar custas de cartório.
-- Não cria movimentos nem altera valor/data/status de boletos ou tarifas.
begin;
alter table public.sicoob_tarifas_financeiro_355 add column if not exists descricao_bancaria_396 text;
do $migration$
declare d text;
 antiga text := 'conta_id,categoria_id,natureza_361)';
 valores text := 'c.conta_id,c.categoria_id,case when sicoob_tarifa_outra_361(descricao)';
 guarda text := 'if f.transaction_id is not null then';
begin
 d:=pg_get_functiondef('public.sicoob_tarifas_finalizar_355(uuid,jsonb,text)'::regprocedure);
 if position('descricao_bancaria_396' in d)>0 then return;end if;
 if position(antiga in d)=0 or position(valores in d)=0 or position(guarda in d)=0 then
  raise exception 'Instale a fase361 e confira a rotina Sicoob antes da fase396';
 end if;
 d:=replace(d,antiga,'conta_id,categoria_id,descricao_bancaria_396,natureza_361)');
 d:=replace(d,valores,'c.conta_id,c.categoria_id,left(v->>''descricao'',300),case when sicoob_tarifa_outra_361(descricao)');
 d:=replace(d,guarda,$patch$
 if f.transaction_id is not null and f.centro_id=c.centro_id and f.assinatura=sig then
  update sicoob_tarifas_financeiro_355 set descricao_bancaria_396=left(v->>'descricao',300)
  where numero_conta=numero and transaction_id=chave
   and descricao_bancaria_396 is distinct from left(v->>'descricao',300);
 end if;
 if f.transaction_id is not null then
 $patch$);
 execute d;
end $migration$;
notify pgrst,'reload schema';
commit;
