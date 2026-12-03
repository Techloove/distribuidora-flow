-- Arredondamento positivo de um centavo nos encargos de liquidação Sicredi.
-- Mantém dados bancários originais, valor recebido, permissões e idempotência.
-- Não consulta o Sicredi nem baixa títulos ao instalar. A consulta seguinte usa esta regra.
begin;
do $migration$
declare
 d text;
 guarda text := 'if round(b.valor+j+m-d-a,2) is distinct from v then raise exception ''Liquidacao parcial ou valores bancarios divergentes. Concilie manualmente''; end if;';
 saldo text := 'if saldo is distinct from b.valor then raise exception ''Saldo do titulo mudou. Concilie antes de baixar''; end if;';
begin
 if to_regprocedure('public.sicredi_liquidar_api_224(uuid,uuid,jsonb)') is null then
  raise exception 'Aplique a fase224 antes da fase394';
 end if;
 d := pg_get_functiondef('public.sicredi_liquidar_api_224(uuid,uuid,jsonb)'::regprocedure);
 if position('arredondamento_liquidacao_394' in d)>0 then return; end if;
 if position(guarda in d)=0 or position(saldo in d)=0 then
  raise exception 'Liquidação Sicredi não reconhecida. Revise a função antes de aplicar a fase394';
 end if;
 d := replace(d,guarda,$patch$
  -- arredondamento_liquidacao_394: somente +0,01 com encargos bancários positivos.
  if round(b.valor+j+m-d-a,2) is distinct from v
     and not (v-round(b.valor+j+m-d-a,2)=0.01 and j+m>0) then
   raise exception 'Liquidacao parcial ou valores bancarios divergentes. Concilie manualmente';
  end if;
 $patch$);
 d := replace(d,saldo,saldo || $patch$
  if v-round(b.valor+j+m-d-a,2)=0.01 then
   -- Acrescimo separado: não altera principal, juros, multa ou tarifa retornados.
   update public.contas_receber set acrescimo=coalesce(acrescimo,0)+0.01 where id=cr.id;
   insert into public.auditoria(tabela,registro_id,acao,detalhe,user_id)
   values('boletos',b.id,'arredondamento_liquidacao_394',jsonb_build_object(
    'conta_receber_id',cr.id,'nosso_numero',b.nosso_numero,
    'valor_nominal',b.valor,'total_calculado',round(b.valor+j+m-d-a,2),
    'valor_recebido',v,'ajuste_acrescimo',0.01,'dados_banco',_dados,
    'motivo','Diferença positiva de um centavo nos encargos da liquidação Sicredi'),_actor);
  end if;
 $patch$);
 execute d;
end $migration$;
notify pgrst,'reload schema';
commit;
