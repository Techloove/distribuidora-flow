-- Requer as fases 398 e 399. A instalação não solicita sustação nem altera títulos.
begin;
create or replace function public.reservar_sustacao_402(_actor uuid,_boleto uuid,_banco text,_numero text,_motivo text)
returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare b public.boletos; chave uuid:=gen_random_uuid(); entrada date; sustacao date;
begin
 if auth.role() is distinct from 'service_role' or not coalesce(public.has_role(_actor,'admin'),false)
 or not exists(select 1 from public.profiles where id=_actor and ativo) then raise exception 'Acesso negado';end if;
 select * into b from public.boletos where id=_boleto for update;
 if not found or not coalesce(public.ator_financeiro_pode_acessar_centro(_actor,b.centro_id),false)
 or _banco is null or _banco not in ('sicredi','sicoob') or b.banco is distinct from _banco
 or b.canal is distinct from 'api' or b.ambiente is distinct from 'producao'
 or b.status is distinct from 'registrado' or b.data_liquidacao is not null or coalesce(b.valor_liquidado,0)<>0
 or nullif(b.nosso_numero,'') is null or b.nosso_numero is distinct from _numero
 or b.sicoob_pendente_316 is not null or b.vencimento_solicitacao_id is not null
 or b.condicoes_pendente_292 is not null or coalesce(b.retorno->>'cancelamento_sicredi_pendente','')='true'
 or length(trim(coalesce(_motivo,''))) not between 10 and 500 then raise exception 'Sustação não autorizada';end if;
 if _banco='sicoob' then perform public.validar_sicoob_316(_actor,b.centro_id,true);end if;
 select max(data_referencia) filter(where tipo='cartorio'),max(data_referencia) filter(where tipo='sustacao')
 into entrada,sustacao from public.boleto_ocorrencias_cartorio_398 where boleto_id=b.id and centro_id=b.centro_id and banco=b.banco;
 if (_banco='sicoob' and entrada is null) or (sustacao is not null and (entrada is null or sustacao>=entrada)) then
 raise exception 'Confira o apontamento e a sustação no banco';end if;
 insert into public.boleto_acompanhamento_399(boleto_id,chave,evento) values(b.id,'sustacao402','Sustação em conferência')
 on conflict do nothing;
 if not found then raise exception 'Já existe uma solicitação de sustação. Consulte o histórico.';end if;
 insert into public.auditoria(tabela,registro_id,acao,user_id,detalhe) values('boletos',b.id,'solicitar_sustacao_402',_actor,jsonb_build_object('motivo',trim(_motivo),'operacao',chave,'banco',_banco));
 return chave;
end $$;
create or replace function public.resultado_sustacao_402(_actor uuid,_boleto uuid,_operacao uuid,_http int)
returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare resultado text; banco_boleto text;
begin
 if auth.role() is distinct from 'service_role' then raise exception 'Acesso negado';end if;
 select detalhe->>'banco' into banco_boleto from public.auditoria where tabela='boletos' and registro_id=_boleto and acao='solicitar_sustacao_402' and user_id=_actor and detalhe->>'operacao'=_operacao::text;
 if not found then raise exception 'Operação não localizada';end if;
 resultado:=case when (_http=202 and banco_boleto='sicredi') or (_http=204 and banco_boleto='sicoob') then 'Sustação solicitada'
 when _http in(400,401,403,404,405,422) then 'Sustação recusada' else 'Sustação sem confirmação' end;
 update public.boleto_acompanhamento_399 set evento=resultado,http=_http,
 chave=case when resultado='Sustação recusada' then _operacao::text else chave end
 where boleto_id=_boleto and chave='sustacao402' and evento='Sustação em conferência'
 and not exists(select 1 from public.auditoria where tabela='boletos' and registro_id=_boleto and acao='resultado_sustacao_402' and detalhe->>'operacao'=_operacao::text);
 if not found then raise exception 'Operação já registrada';end if;
 insert into public.auditoria(tabela,registro_id,acao,user_id,detalhe) values('boletos',_boleto,'resultado_sustacao_402',_actor,jsonb_build_object('http',_http,'operacao',_operacao,'resultado',resultado));
end $$;
revoke all on function public.reservar_sustacao_402(uuid,uuid,text,text,text), public.resultado_sustacao_402(uuid,uuid,uuid,int) from public,anon,authenticated;
grant execute on function public.reservar_sustacao_402(uuid,uuid,text,text,text), public.resultado_sustacao_402(uuid,uuid,uuid,int) to service_role;
notify pgrst,'reload schema';
commit;
