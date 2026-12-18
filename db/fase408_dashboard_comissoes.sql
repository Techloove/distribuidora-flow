-- Após 406. Somente leitura. Mantém a seleção de pedidos e comissões das duas modalidades.
begin;
do $m$
declare
 nome text; fonte text; trecho text; novo text; inicio int; fim int;
begin
 foreach nome in array array['dashboard_bloco_406','dashboard_bloco_406_mod_300'] loop
  select pg_get_functiondef(oid) into strict fonte from pg_proc
   where oid=('public.'||nome||'(uuid,date,text)')::regprocedure and not prosecdef;
  if strpos(fonte,'/* competencia_dashboard_408 */')>0 then continue; end if;
  inicio:=strpos(fonte,'when ''comissoes'' then');
  fim:=strpos(fonte,'when ''estoque'' then');
  if inicio=0 or fim<=inicio then raise exception 'Confira a fase 406 em %',nome; end if;
  trecho:=substr(fonte,inicio,fim-inicio);
  -- Mesma competência das fases 305 e 372. O par pedido/ciclo é chave primária.
  novo:=regexp_replace(trecho,'select p\.id\s+from (public\.pedidos(_mod_300)?) p\s+where',
  $sql$select p.id, /* competencia_dashboard_408 */
      coalesce((a.aprovada_em at time zone 'America/Sao_Paulo')::date,p.data_pedido) as competencia
      from \1 p
      left join public.pedido_comissao_aprovacoes_305 a
        on a.pedido_id=p.id and a.ciclo=coalesce(p.ciclo_reabertura_289,0)
      where$sql$);
  novo:=replace(novo,'public.data_comissao_305(p.id)','p.competencia');
  if strpos(novo,'/* competencia_dashboard_408 */')=0 or strpos(novo,'data_comissao_305')>0
   or strpos(novo,'p.competencia>=inicio_307 and p.competencia<fim_307')=0 then
    raise exception 'Consulta de comissões incompatível em %',nome;
  end if;
  execute replace(fonte,trecho,novo);
 end loop;
end $m$;
create index if not exists comissoes_pendentes_pedido_408 on public.comissoes(pedido_id)
 where status not in ('cancelada','paga');
notify pgrst,'reload schema';
commit;
