-- Somente leitura: procura datas no retorno salvo do boleto 600000694.
-- dataMovimento, tarifa, consulta e prazo de protesto NÃO comprovam envio ao cartório.
with recursive campos(caminho,valor,nivel) as (
 select array[]::text[],coalesce(b.retorno,'{}'::jsonb),0
 from public.boletos b where b.banco='sicredi' and b.nosso_numero='600000694'
 union all
 select c.caminho||e.chave,e.valor,c.nivel+1
 from campos c cross join lateral (
  select key chave,value valor from jsonb_each(case when jsonb_typeof(c.valor)='object' then c.valor else '{}'::jsonb end)
  union all
  select (ordinality-1)::text,value from jsonb_array_elements(case when jsonb_typeof(c.valor)='array' then c.valor else '[]'::jsonb end) with ordinality
 )e where c.nivel<6
)
select jsonb_build_object(
 'nosso_numero','600000694',
 'encontrados',(select count(*) from campos where nivel=0),
 'campos_do_retorno',(select coalesce(jsonb_agg(key order by key),'[]'::jsonb) from campos c cross join lateral jsonb_object_keys(case when jsonb_typeof(c.valor)='object' then c.valor else '{}'::jsonb end)key where nivel=0),
 'datas_disponiveis',(select coalesce(jsonb_agg(jsonb_build_object('campo',array_to_string(caminho,'.'),'data',valor#>>'{}') order by caminho),'[]'::jsonb)
 from campos where jsonb_typeof(valor)='string' and (valor#>>'{}') ~ '^(\d{4}-\d{2}-\d{2}|\d{2}/\d{2}/\d{4})([ T].*)?$'
 and caminho[array_length(caminho,1)] ~* '^(data|date|dt)')
) diagnostico;
