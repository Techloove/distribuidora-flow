-- Após 409. Não envia instruções bancárias nem modifica pagamentos antigos.
begin;
create table if not exists public.decisoes_boleto_412(
 id uuid primary key default gen_random_uuid(), titulo_id uuid not null, boleto_id uuid not null,
 usuario_id uuid not null default auth.uid(), registrado_em timestamptz not null default now(),
 decisao text not null check(decisao in ('cancelar','manter','pendente')),
 justificativa text not null default '' check(length(justificativa)<=1000 and
 (decisao<>'manter' or justificativa ~ '[^[:space:]]')),
 unique(boleto_id,registrado_em)
);
create index if not exists decisoes_titulo_412 on public.decisoes_boleto_412(titulo_id,registrado_em desc);
alter table public.decisoes_boleto_412 enable row level security;
revoke all on public.decisoes_boleto_412 from public,anon,authenticated;
grant select,insert(titulo_id,boleto_id,decisao,justificativa) on public.decisoes_boleto_412 to authenticated;
drop policy if exists ler_412 on public.decisoes_boleto_412;
create policy ler_412 on public.decisoes_boleto_412 for select to authenticated using(
 public.usuario_ativo() and public.can_finance(auth.uid()) and exists(
 select 1 from public.boletos b join public.contas_receber t on t.id=b.conta_receber_id and t.centro_id=b.centro_id
 where b.id=decisoes_boleto_412.boleto_id and t.id=decisoes_boleto_412.titulo_id and public.usuario_pode_acessar_centro(t.centro_id)));
drop policy if exists gravar_412 on public.decisoes_boleto_412;
create policy gravar_412 on public.decisoes_boleto_412 for insert to authenticated with check(
 usuario_id=auth.uid() and registrado_em=now() and public.usuario_ativo() and public.can_finance(auth.uid())
 and exists(select 1 from public.boletos b join public.contas_receber t on t.id=b.conta_receber_id and t.centro_id=b.centro_id
 join public.movimentos_financeiros m on m.conta_receber_id=t.id
 where b.id=decisoes_boleto_412.boleto_id and t.id=decisoes_boleto_412.titulo_id and t.status='pago' and public.usuario_pode_acessar_centro(t.centro_id)
 and b.status in ('registrado','vencido') and m.created_by=auth.uid() and m.created_at=now()
 and m.origem='recebimento' and m.status='ativo'));

create or replace view public.cobrancas_412 with(security_invoker=true,security_barrier=true) as
 select b.id,b.conta_receber_id,b.centro_id,b.banco,b.canal,b.ambiente,b.nosso_numero,b.valor,
 t.status='pago' as pago,
 coalesce(case when b.banco='sicoob' then o.tipo='baixar' and o.estado in ('reservado','enviado','incerto')
 else b.retorno->>'cancelamento_sicredi_pendente'='true' end,false) as pendente,
 (select d.decisao from public.decisoes_boleto_412 d where d.boleto_id=b.id and d.titulo_id=t.id
 order by d.registrado_em desc limit 1) as decisao
 from public.boletos b join public.contas_receber t on t.id=b.conta_receber_id and t.centro_id=b.centro_id
 left join public.sicoob_operacoes_316 o on o.id=b.sicoob_pendente_316 and o.boleto_id=b.id
 where b.banco in ('sicredi','sicoob') and b.ambiente is distinct from 'homologacao'
 and b.status in ('registrado','vencido');
revoke all on public.cobrancas_412 from public,anon;
grant select on public.cobrancas_412 to authenticated;

-- A baixa e a decisão são atômicas. Uma divergência desfaz o lote inteiro.
create or replace function public.receber_com_decisao_412(_itens jsonb,_dados jsonb,_lote boolean,_decisoes jsonb)
returns integer language plpgsql security invoker set search_path=pg_catalog,public as $$
declare n integer; b record; escolha jsonb; qtd integer:=0;
begin
 if jsonb_typeof(_decisoes) is distinct from 'array' then raise exception 'Confira as decisões dos boletos';end if;
 n:=public.baixa_conferida_409('contas_receber',_itens,_dados,_lote);
 for b in select c.* from public.cobrancas_412 c join jsonb_to_recordset(_itens) x(id uuid)
 on x.id=c.conta_receber_id where c.pago loop
  select v into escolha from jsonb_array_elements(_decisoes) v where v->>'id'=b.id::text
   and v->>'titulo'=b.conta_receber_id::text;
  if escolha is null or coalesce(escolha->>'decisao','') not in ('manter','cancelar','pendente')
   or b.pendente is distinct from (escolha->>'decisao'='pendente') then
   raise exception 'A cobrança mudou. Reabra a baixa e confira os boletos.';end if;
  insert into public.decisoes_boleto_412(titulo_id,boleto_id,decisao,justificativa)
   values(b.conta_receber_id,b.id,escolha->>'decisao',btrim(coalesce(escolha->>'justificativa','')));
  qtd:=qtd+1;
 end loop;
 if qtd<>jsonb_array_length(_decisoes) then raise exception 'A seleção de boletos mudou. Reabra a baixa.';end if;
 return n;
end $$;
revoke all on function public.receber_com_decisao_412(jsonb,jsonb,boolean,jsonb) from public,anon;
grant execute on function public.receber_com_decisao_412(jsonb,jsonb,boolean,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
