-- Paridade com a fase394: somente +R$0,01 com mora positiva, preservando LIQUI original.
-- Não liquida boletos na instalação. Atua no próximo processamento LIQUI válido.
begin;
do $migration$
declare fonte text;
 guarda text := 'v is distinct from round(n+m-ds-a,2)';
 acrescimo text := 'update contas_receber set acrescimo=coalesce(acrescimo,0)+m where id=t.id;';
begin
 if to_regprocedure('public.sicoob_liqui_receber_359(public.sicoob_liqui_jobs_359,uuid,jsonb)') is null then
  raise exception 'Aplique a fase359 antes da fase395';
 end if;
 fonte:=pg_get_functiondef('public.sicoob_liqui_receber_359(public.sicoob_liqui_jobs_359,uuid,jsonb)'::regprocedure);
 if position('arredondamento_sicoob_395' in fonte)>0 then return;end if;
 if position(guarda in fonte)=0 or position(acrescimo in fonte)=0 then
  raise exception 'Liquidação Sicoob não reconhecida. Revise antes de aplicar a fase395';
 end if;
 fonte:=replace(fonte,guarda,'(v is distinct from round(n+m-ds-a,2) and not (v-round(n+m-ds-a,2)=0.01 and m>0))');
 fonte:=replace(fonte,acrescimo,$patch$
 -- arredondamento_sicoob_395: mora agregada continua intacta no comprovante LIQUI.
 update contas_receber set acrescimo=coalesce(acrescimo,0)+m+(v-round(n+m-ds-a,2)) where id=t.id;
 if v-round(n+m-ds-a,2)=0.01 then
  insert into auditoria(tabela,registro_id,acao,user_id,detalhe)
  values('boletos',b.id,'arredondamento_sicoob_395',j.actor,jsonb_build_object(
   'conta_receber_id',t.id,'nosso_numero',b.nosso_numero,'valor_nominal',n,
   'total_calculado',round(n+m-ds-a,2),'valor_recebido',v,'ajuste_acrescimo',0.01,
   'mora_bancaria',m,'dados_banco',d,'motivo','Diferença positiva de um centavo nos encargos da liquidação Sicoob'));
 end if;
 $patch$);
 execute fonte;
end $migration$;
notify pgrst,'reload schema';
commit;
