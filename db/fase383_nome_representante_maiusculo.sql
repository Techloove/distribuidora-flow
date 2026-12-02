-- Nome do cadastro inicial em maiúsculas, preservando as validações e ACLs instaladas.
begin;
do $$ declare d text; novo text; begin
 select pg_get_functiondef('public.completar_meu_cadastro_238(jsonb)'::regprocedure) into d;
 if position($s$v_nome:=upper(btrim(_dados->>'nome'));$s$ in d)=0 then
  novo:=replace(d,$s$v_nome:=btrim(_dados->>'nome');$s$,$s$v_nome:=upper(btrim(_dados->>'nome'));$s$);
  if novo=d then raise exception 'Cadastro inicial divergente: revisar padronização do nome antes de aplicar';end if;
  execute novo;
 end if;
 select pg_get_functiondef('public.handle_new_user()'::regprocedure) into d;
 if position($s$left(upper(trim(coalesce(new.raw_user_meta_data->>'nome',''))),120)$s$ in d)=0 then
  novo:=replace(d,$s$left(trim(coalesce(new.raw_user_meta_data->>'nome','')),120)$s$,$s$left(upper(trim(coalesce(new.raw_user_meta_data->>'nome',''))),120)$s$);
  if novo=d then raise exception 'Criação de usuário divergente: revisar padronização do nome antes de aplicar';end if;
  execute novo;
 end if;
end $$;
-- Correção pontual solicitada: não renomeia outros usuários nem cria novos vínculos.
do $$
declare r public.representantes; p public.profiles; pessoa public.pessoas; pid uuid;
begin
 select * into r from public.representantes where id='881921c7-4906-4bf3-864d-12aecfb3ba34' for update;
 if r.id is null then return;end if;
 if upper(btrim(r.nome))<>'JEANNYE PEREIRA DE ABREU MOREIRA' or r.profile_id is null then raise exception 'Confira a identidade e o vínculo da representante antes de corrigir o nome';end if;
 select * into p from public.profiles where id=r.profile_id for update;
 if p.id is null then raise exception 'Usuário vinculado não encontrado';end if;
 pid:=r.pessoa_id;
 if pid is null then
  if (select count(*) from public.pessoas where profile_id=r.profile_id)>1 then raise exception 'Mais de um cadastro unificado para o login; revisar antes da correção';end if;
  select id into pid from public.pessoas where profile_id=r.profile_id;
 end if;
 if pid is not null then
  select * into pessoa from public.pessoas where id=pid for update;
  if pessoa.id is null or (pessoa.profile_id is not null and pessoa.profile_id<>r.profile_id) then raise exception 'Cadastro unificado com vínculo divergente';end if;
  update public.pessoas set razao_social=upper(btrim(razao_social)) where id=pid and razao_social is distinct from upper(btrim(razao_social));
 end if;
 update public.representantes set nome=upper(btrim(r.nome)) where id=r.id and nome is distinct from upper(btrim(r.nome));
 update public.profiles set nome=upper(btrim(nome)) where id=p.id and nome is distinct from upper(btrim(nome));
 -- Um espelhamento não pode aproveitar a correção para alterar regras comerciais ou acesso.
 if exists(select 1 from public.representantes x where x.id=r.id and (to_jsonb(x)-array['nome','updated_at']) is distinct from (to_jsonb(r)-array['nome','updated_at']))
 or exists(select 1 from public.profiles x where x.id=p.id and (to_jsonb(x)-array['nome','updated_at']) is distinct from (to_jsonb(p)-array['nome','updated_at']))
 or (pid is not null and exists(select 1 from public.pessoas x where x.id=pid and (to_jsonb(x)-array['razao_social','updated_at']) is distinct from (to_jsonb(pessoa)-array['razao_social','updated_at']))) then
  raise exception 'O espelhamento alteraria outros dados. Nenhuma correção aplicada; revisar os cadastros vinculados';
 end if;
end $$;
notify pgrst,'reload schema';
commit;
