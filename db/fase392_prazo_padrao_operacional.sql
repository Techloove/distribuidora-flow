-- Intervalo padrão por loja: apenas na ausência de prazo explícito; não recalcula títulos.
begin;
do $$begin if to_regprocedure('public.parametros_da_loja_243(uuid)') is null then raise exception 'Aplique a fase243 antes da fase392';end if;end$$;
update public.parametros set descricao='Intervalo sugerido entre parcelas (dias), preservando prazos explícitos das formas de pagamento e dos títulos' where chave='prazo_padrao_dias';
create or replace function public.prazo_padrao_loja_392(_loja uuid) returns integer
language plpgsql stable security definer set search_path=public as $$declare v text;n numeric;begin
 if not coalesce(public.usuario_ativo(),false) or _loja is null or not coalesce(public.usuario_pode_acessar_centro(_loja),false) then raise exception 'Loja sem acesso para consultar prazo padrão';end if;
 select valor into v from public.parametros_da_loja_243(_loja) where chave='prazo_padrao_dias';
 if nullif(btrim(v),'') is null then return 30;end if;
 v:=btrim(v);
 if length(v)>12 or v!~'^[0-9]+([.][0-9]+)?$' then raise exception 'Prazo padrão inválido: configure de 0 a 3650 dias nas regras da loja';end if;
 n:=v::numeric;
 if n>3650 or n<>trunc(n) then raise exception 'Prazo padrão inválido: configure de 0 a 3650 dias nas regras da loja';end if;
 return n::integer;
end $$;
revoke all on function public.prazo_padrao_loja_392(uuid) from public,anon;
grant execute on function public.prazo_padrao_loja_392(uuid) to authenticated;
do $$declare r record;d text;novo text;begin
 if (select count(*) from pg_proc where pronamespace='public'::regnamespace and proname in('criar_receita','criar_despesa') and prokind='f')<>2 then raise exception 'Revisar funções de títulos antes de instalar a fase392';end if;
 -- Omissão ou NULL usa a configuração; um intervalo explícito, inclusive zero, é preservado.
 for r in select oid,proname from pg_proc where pronamespace='public'::regnamespace and proname in('criar_receita','criar_despesa') and prokind='f' loop
  select pg_get_functiondef(r.oid) into d;
  if position('-- prazo_padrao_392' in d)=0 then
   novo:=regexp_replace(d,'_intervalo_dias integer DEFAULT 30','_intervalo_dias integer DEFAULT NULL::integer','i');
   if novo=d then raise exception 'Revisar assinatura de % antes de configurar o prazo padrão',r.proname;end if;
   novo:=regexp_replace(novo,'\mBEGIN\M',E'BEGIN\n -- prazo_padrao_392\n if _intervalo_dias is null then
  if _forma_id is not null then
   select intervalo_dias into _intervalo_dias from public.formas_pagamento where id=_forma_id for share;
   if not found then raise exception ''Forma de pagamento não encontrada'';end if;
  end if;
  if _intervalo_dias is null then _intervalo_dias:=public.prazo_padrao_loja_392(_centro_id);end if;
 end if;\n','i');
   execute novo;
  end if;
 end loop;
 select pg_get_functiondef('public.vencimento_pedido_227(uuid,integer)'::regprocedure) into d;
 if position('-- prazo_pedido_392' in d)=0 then
  if position('if p.forma_pagamento_id is not null then' in lower(d))=0 then raise exception 'Revisar motor de vencimentos antes de configurar prazo padrão';end if;
  execute regexp_replace(d,'if p.forma_pagamento_id is not null then',E'-- prazo_pedido_392\n if p.forma_pagamento_id is null then perform 1 from public.centros where id=p.centro_id for share;intervalo:=public.prazo_padrao_loja_392(p.centro_id);end if;\n if p.forma_pagamento_id is not null then','i');
 end if;
end $$;
notify pgrst,'reload schema';
commit;
