-- Referências pelas tarifas: não confirma ingresso/sustação administrativa, não altera cobrança ou caixa.
begin;
do $$begin
 if to_regclass('public.sicredi_tarifas_api_280') is null or to_regclass('public.sicoob_tarifas_financeiro_355') is null
 or not exists(select 1 from information_schema.columns where table_schema='public' and table_name='sicoob_tarifas_financeiro_355' and column_name='descricao_bancaria_396') then
  raise exception 'Instale as fases280 e396 antes da fase398';
 end if;
end$$;
create table if not exists public.boleto_ocorrencias_cartorio_398(
 id uuid primary key default gen_random_uuid(),
 boleto_id uuid not null references public.boletos(id),
 titulo_id uuid not null references public.contas_receber(id),
 centro_id uuid not null references public.centros(id),
 banco text not null check(banco in('sicredi','sicoob')),
 tipo text not null check(tipo in('cartorio','sustacao')),
 data_referencia date not null,
 descricao text not null,
 origem text not null check(origem in('sicredi_tarifas_api_280','sicoob_tarifas_financeiro_355')),
 created_at timestamptz not null default now(),
 unique(boleto_id,tipo,data_referencia,origem)
);
create index if not exists boleto_cartorio_titulo_398 on public.boleto_ocorrencias_cartorio_398(titulo_id,data_referencia desc,id);
alter table public.boleto_ocorrencias_cartorio_398 enable row level security;
revoke all on public.boleto_ocorrencias_cartorio_398 from public,anon,authenticated;
grant select on public.boleto_ocorrencias_cartorio_398 to authenticated,service_role;
drop policy if exists boleto_cartorio_ler_398 on public.boleto_ocorrencias_cartorio_398;
create policy boleto_cartorio_ler_398 on public.boleto_ocorrencias_cartorio_398 for select to authenticated
 using(public.usuario_ativo() and public.can_finance(auth.uid()) and public.usuario_pode_acessar_centro(centro_id)
 and exists(select 1 from public.contas_receber t where t.id=boleto_ocorrencias_cartorio_398.titulo_id and t.centro_id=boleto_ocorrencias_cartorio_398.centro_id));
create or replace function public.tipo_tarifa_cartorio_398(_descricao text) returns text
language sql immutable set search_path=public as $$
 select case
 when d ~ '\m(ESTORNO|ESTORNAD[OA]|DEVOLUCAO|CANCELAMENTO)\M' then null
 when d ~ '\mSUSTACAO\M' then case when d ~ '\m(TARIFAS?|TAXAS?|CUSTAS?|EMOLUMENTOS?)\M' then 'sustacao' end
 when d='CUSTAS' or (d ~ '\m(CUSTAS?|EMOLUMENTOS?)\M' and d ~ '\m(CARTORIO|PROTESTO)\M') then 'cartorio' end
 from (select btrim(upper(translate(coalesce(_descricao,''),'ÁÀÃÂÉÊÍÓÔÕÚÇáàãâéêíóôõúç','AAAAEEIOOOUCaaaaeeiooouc'))) d) s;
$$;
revoke all on function public.tipo_tarifa_cartorio_398(text) from public,anon,authenticated;
create or replace function public.registrar_cartorio_tarifas_398(_banco text,_boleto uuid,_centro uuid,_dia date,_itens jsonb) returns void
language plpgsql security definer set search_path=public as $$
declare b record; t record; v jsonb; tipo_evento text;descricao text;
begin
 if jsonb_typeof(_itens) is distinct from 'array' then return;end if;
 -- A maioria das tarifas não é de cartório: evita consultar boleto/título nesses casos.
 if not exists(select 1 from jsonb_array_elements(_itens) item where jsonb_typeof(item->'descricao')='string' and public.tipo_tarifa_cartorio_398(item->>'descricao') is not null) then return;end if;
 select z.id,z.banco,z.centro_id,z.conta_receber_id,z.data_emissao into b from public.boletos z where z.id=_boleto;
 if _banco is null or _banco not in('sicredi','sicoob') or b.id is null or b.banco is distinct from _banco or b.centro_id is distinct from _centro or _dia is null
 or (b.data_emissao is not null and _dia<b.data_emissao) then return;end if;
 select c.id into t from public.contas_receber c where c.id=b.conta_receber_id and c.centro_id=b.centro_id;
 if t.id is null or jsonb_typeof(_itens) is distinct from 'array' then return;end if;
 for v in select value from jsonb_array_elements(_itens) loop
  if jsonb_typeof(v->'descricao') is distinct from 'string' then continue;end if;
  if length(coalesce(v->>'valor',''))>20 or coalesce(v->>'valor','')!~'^[0-9]+([.][0-9]{1,2})?$' then continue;end if;
  if (v->>'valor')::numeric<=0 then continue;end if;
  descricao:=left(v->>'descricao',300);tipo_evento:=public.tipo_tarifa_cartorio_398(descricao);
  if tipo_evento is null then continue;end if;
  insert into public.boleto_ocorrencias_cartorio_398(boleto_id,titulo_id,centro_id,banco,tipo,data_referencia,descricao,origem)
   values(b.id,t.id,b.centro_id,_banco,tipo_evento,_dia,descricao,case _banco when 'sicredi' then 'sicredi_tarifas_api_280' else 'sicoob_tarifas_financeiro_355' end)
   on conflict(boleto_id,tipo,data_referencia,origem) do nothing;
 end loop;
end$$;
revoke all on function public.registrar_cartorio_tarifas_398(text,uuid,uuid,date,jsonb) from public,anon,authenticated,service_role;
create or replace function public.cartorio_tarifas_trigger_398() returns trigger
language plpgsql security definer set search_path=public as $$begin
 if TG_TABLE_NAME='sicredi_tarifas_api_280' then
  perform public.registrar_cartorio_tarifas_398('sicredi',new.boleto_id,new.centro_id,new.data_lancamento,new.debitos);
 elsif new.estado not in('estornado','retorno_divergente','movimento_divergente') then
  perform public.registrar_cartorio_tarifas_398('sicoob',new.boleto_id,new.centro_id,new.data_lancamento,
   jsonb_build_array(jsonb_build_object('descricao',new.descricao_bancaria_396,'valor',new.valor)));
 end if;return new;
end$$;
revoke all on function public.cartorio_tarifas_trigger_398() from public,anon,authenticated,service_role;
drop trigger if exists cartorio_tarifas_sicredi_398 on public.sicredi_tarifas_api_280;
create trigger cartorio_tarifas_sicredi_398 after insert or update of debitos,data_lancamento on public.sicredi_tarifas_api_280
 for each row execute function public.cartorio_tarifas_trigger_398();
drop trigger if exists cartorio_tarifas_sicoob_398 on public.sicoob_tarifas_financeiro_355;
create trigger cartorio_tarifas_sicoob_398 after insert or update of descricao_bancaria_396,data_lancamento,valor,estado on public.sicoob_tarifas_financeiro_355
 for each row execute function public.cartorio_tarifas_trigger_398();
-- Inclui referências já importadas, inclusive títulos pagos ou cancelados. Não gera débitos.
do $$declare r record;begin
 for r in select boleto_id,centro_id,data_lancamento,debitos from public.sicredi_tarifas_api_280 loop
  perform public.registrar_cartorio_tarifas_398('sicredi',r.boleto_id,r.centro_id,r.data_lancamento,r.debitos);
 end loop;
 for r in select boleto_id,centro_id,data_lancamento,descricao_bancaria_396,valor from public.sicoob_tarifas_financeiro_355
  where estado not in('estornado','retorno_divergente','movimento_divergente') and descricao_bancaria_396 is not null loop
  perform public.registrar_cartorio_tarifas_398('sicoob',r.boleto_id,r.centro_id,r.data_lancamento,
    jsonb_build_array(jsonb_build_object('descricao',r.descricao_bancaria_396,'valor',r.valor)));
 end loop;
end$$;
notify pgrst,'reload schema';
commit;
