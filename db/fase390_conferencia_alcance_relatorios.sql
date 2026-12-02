-- Aplica o alcance configurável também às consultas de Relatórios de Vendas.
-- Não altera carteiras, regras de comissão, cálculos, modalidades ou permissões de escrita.
begin;
do $$declare r record;d text;begin
 if to_regprocedure('public.pode_rotina(text)') is null or not exists(select 1 from public.permissoes where codigo='representantes_vendas_outros_ver') then raise exception 'Aplique as fases386 a389 antes da fase390';end if;
 if to_regprocedure('public.relatorio_vendas_230(date,date,uuid,uuid,uuid,text,text,text,text,text,boolean,integer,integer)') is null or to_regprocedure('public.relatorio_vendas_filtros_230()') is null then raise exception 'Relatórios ausentes: confira a instalação antes de aplicar a fase390';end if;
 for r in select p.oid from pg_proc p where p.pronamespace='public'::regnamespace and p.prokind='f' and p.proname in(
 'relatorio_vendas_230','relatorio_vendas_230_mod_300','relatorio_vendas_filtros_230','relatorio_vendas_filtros_230_mod_300') loop
  select pg_get_functiondef(r.oid) into d;
  if position('-- alcance_relatorio_390' in d)=0 and position('public.escopo_representante()' in d)>0 then
   d:=replace(d,'public.escopo_representante()','(public.escopo_representante() and not public.pode_rotina(''representantes_vendas_outros_ver''))');
   d:=regexp_replace(d,'\mBEGIN\M',E'BEGIN\n -- alcance_relatorio_390\n','i');
   execute d;
  end if;
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
