begin;

do $seed$
begin
if exists (
  select 1 from information_schema.columns
  where table_schema = 'public' and table_name = 'product_categories' and column_name = 'sort_position'
) then return;
end if;

alter table public.product_categories add column sort_position integer;

insert into public.product_categories (country, name, sort_position)
select defaults.country, entry.name, entry.position::integer
from (values
  ('韓國', array['棉被','美妝','藥局','潮牌','專櫃','食品','文創','大創','正版IP','襪子','其他']),
  ('日本', array['藥妝','3COIN','正版IP','專櫃','批發','食品','其他']),
  ('大陸', array['其他']),
  ('台灣', array['其他']),
  ('其他', array['其他'])
) as defaults(country, names)
cross join lateral unnest(defaults.names) with ordinality as entry(name, position)
on conflict (country, name) do update set sort_position = excluded.sort_position
where public.product_categories.sort_position is null;

-- Keep built-in subcategories attached to their parent when it is renamed.
insert into public.product_subcategories (country, category, name)
select defaults.country, defaults.category, unnest(defaults.names)
from (values
  ('韓國', '棉被', array['涼感被','四季被','秒睡枕','睡袋','枕頭套']),
  ('韓國', '正版IP', array['三麗鷗','吉伊卡哇','寶可夢','米飛兔','PINGU','地區限定','其他']),
  ('日本', '正版IP', array['三麗鷗','吉伊卡哇','寶可夢','米菲','任天堂'])
) as defaults(country, category, names)
on conflict (country, category, name) do nothing;
end;
$seed$;

create or replace function public.get_product_category_names(p_country text)
returns table (name text)
language sql stable set search_path = ''
as $$
  with configured as (
    select c.name, c.sort_position, c.created_at
    from public.product_categories c where c.country = p_country
  ), used as (
    select p.category as name from public.products p where p.country = p_country
    union
    select s.category from public.product_subcategories s where s.country = p_country
    union
    select p.category from public.live_sale_products p
    join public.live_sale_campaigns c on c.id = p.campaign_id
    where p.country = p_country and p.promoted_product_id is null and c.status <> '已封存'
  ), options as (
    select c.name, c.sort_position, c.created_at, 0 as source from configured c
    union all
    select u.name, null, null, 1 from used u
    where btrim(u.name) <> '' and not exists (select 1 from configured c where c.name = u.name)
  )
  select o.name from options o
  order by o.source, o.sort_position nulls last, o.created_at, o.name;
$$;

create or replace function public.save_product_category_order(
  p_country text, p_expected text[], p_changes jsonb, p_performed_by text
) returns table (name text)
language plpgsql set search_path = ''
as $$
declare
  v_current text[];
  v_original text[];
  v_names text[];
  v_index integer;
begin
  if p_country is null or btrim(p_country) = '' or char_length(p_country) > 30
    or p_expected is null or jsonb_typeof(p_changes) is distinct from 'array' then
    raise exception using errcode = '22023', message = '分類設定格式不正確。';
  end if;

  select array_agg(c.entry->>'original' order by c.position),
         array_agg(btrim(c.entry->>'name') order by c.position)
    into v_original, v_names
  from jsonb_array_elements(p_changes) with ordinality as c(entry, position);

  if coalesce(cardinality(v_names), 0) not between 1 and 500
    or exists (select 1 from unnest(v_names) as n(value)
      where n.value is null or char_length(n.value) not between 1 and 60 or n.value = '全部商品種類')
    or (select count(distinct n.value) from unnest(v_names) as n(value)) <> cardinality(v_names) then
    raise exception using errcode = '22023', message = '分類名稱請填寫 1 到 60 個字，且不能重複。';
  end if;

  lock table public.product_categories in share row exclusive mode;
  select coalesce(array_agg(c.name order by c.position), array[]::text[]) into v_current
  from public.get_product_category_names(p_country) with ordinality as c(name, position);

  if v_current is distinct from p_expected then
    raise exception using errcode = '40001', message = '分類清單已更新，請重新載入後再編輯。';
  end if;
  if cardinality(v_original) <> cardinality(v_current)
    or (select count(distinct o.value) from unnest(v_original) as o(value)) <> cardinality(v_original)
    or not (v_original <@ v_current) then
    raise exception using errcode = '22023', message = '請保留此國家的所有分類。';
  end if;
  if exists (select 1 from generate_subscripts(v_names, 1) as i(position)
    where v_names[i.position] <> v_original[i.position] and v_names[i.position] = any(v_current)) then
    raise exception using errcode = '23505', message = '這個國家已經有同名分類，請使用其他名稱。';
  end if;

  for v_index in 1..cardinality(v_original) loop
    update public.product_categories c
    set name = v_names[v_index], sort_position = v_index
    where c.country = p_country and c.name = v_original[v_index];
    if not found then
      insert into public.product_categories (country, name, sort_position, created_by)
      values (p_country, v_names[v_index], v_index, coalesce(p_performed_by, ''));
    end if;
    if v_names[v_index] <> v_original[v_index] then
      update public.products p set category = v_names[v_index], updated_at = now()
      where p.country = p_country and p.category = v_original[v_index];
      update public.product_subcategories s set category = v_names[v_index]
      where s.country = p_country and s.category = v_original[v_index];
      update public.live_sale_products p set category = v_names[v_index], updated_at = now()
      from public.live_sale_campaigns c
      where c.id = p.campaign_id and c.status <> '已封存' and p.promoted_product_id is null
        and p.country = p_country and p.category = v_original[v_index];
    end if;
  end loop;

  return query select c.name from public.get_product_category_names(p_country) with ordinality as c(name, position)
    order by c.position;
end;
$$;

revoke all on function public.get_product_category_names(text) from public, anon, authenticated;
grant execute on function public.get_product_category_names(text) to service_role;
revoke all on function public.save_product_category_order(text, text[], jsonb, text) from public, anon, authenticated;
grant execute on function public.save_product_category_order(text, text[], jsonb, text) to service_role;

notify pgrst, 'reload schema';
commit;
