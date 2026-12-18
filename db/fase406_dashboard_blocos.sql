-- Reutiliza os cálculos e as guardas mensais instalados, sem modificar a fase 307.
begin;
do $m$
declare
 sufixo text; fonte text; nome text; corpo text; prefixo text; campos text; trecho text;
 pos int; i int; partes text[]; inicio int; fim int;
 chaves text[]:=array['clientes','pedidosAbertos','receber','pagar','comissoes','alertas'];
 blocos text[]:=array['cadastros','vendas','receber','pagar','comissoes','estoque'];
begin
 foreach sufixo in array array['','_mod_300'] loop
  select prosrc into strict fonte from pg_proc where oid=('public.dashboard_resumo_mes_307'||sufixo||'(uuid,date)')::regprocedure;
  nome:='dashboard_bloco_406'||sufixo;
  pos:=strpos(fonte,'with pedidos_escopo as (');
  if pos=0 or strpos(fonte,'usuario_ativo()')=0 or strpos(fonte,'Centro nao autorizado')=0 then
   raise exception 'Escopo mensal incompatível em %',nome;
  end if;
  prefixo:=left(fonte,pos-1);
  partes:=regexp_split_to_array(substr(fonte,pos+5),',\s*(?=(receber_escopo|pagar_escopo|saldos_produto) as \()');
  if cardinality(partes)<>4 then raise exception 'Consultas incompatíveis em %',nome; end if;
  campos:=split_part(partes[4],'select jsonb_build_object(',2);
  partes[4]:=split_part(partes[4],'select jsonb_build_object(',1);
  corpo:=prefixo||' case _bloco ';
  for i in 1..6 loop
   inicio:=strpos(campos,quote_literal(chaves[i])||',');
   fim:=case when i=6 then strpos(campos,'into resultado;') else strpos(campos,quote_literal(chaves[i+1])||',') end;
   if inicio=0 or fim<=inicio then raise exception 'Indicador incompatível: %',chaves[i];end if;
   trecho:=rtrim(substr(campos,inicio,fim-inicio),E' \n\r\t,');
   corpo:=corpo||format(' when %L then ',blocos[i])||
     case i when 1 then '' when 6 then 'with '||partes[4]
     when 2 then 'with '||replace(partes[1],'select p.*','select p.status,p.data_pedido,p.total_liquido')
     when 3 then 'with '||partes[2] when 4 then 'with '||partes[3]
     else 'with '||replace(partes[1],'select p.*','select p.id') end||
     ' select jsonb_build_object('||trecho||case when i=6 then '' else ')' end||' into resultado;';
  end loop;
  corpo:=corpo||' else raise exception ''Área inválida''; end case; return resultado; end;';
  execute format('create or replace function public.%I(_centro_id uuid,_mes date,_bloco text) returns jsonb language plpgsql stable security invoker set search_path=public as %L',nome,corpo);
  execute format('revoke all on function public.%I(uuid,date,text) from public,anon',nome);
  execute format('grant execute on function public.%I(uuid,date,text) to authenticated',nome);
 end loop;
end $m$;
notify pgrst,'reload schema';
commit;
