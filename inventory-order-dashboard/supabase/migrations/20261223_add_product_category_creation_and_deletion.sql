begin;

create or replace function public.get_product_category_details(p_country text)
returns table (name text, product_count integer, live_product_count integer, subcategory_count integer)
language sql stable set search_path = ''
as $$
  with products_used as (
    select p.category, count(*)::integer as total from public.products p
    where p.country = p_country group by p.category
  ), live_used as (
    select p.category, count(*)::integer as total from public.live_sale_products p
    where p.country = p_country group by p.category
  ), children as (
    select s.category, count(*)::integer as total from public.product_subcategories s
    where s.country = p_country group by s.category
  )
  select c.name, coalesce(p.total, 0), coalesce(l.total, 0), coalesce(s.total, 0)
  from public.get_product_category_names(p_country) with ordinality as c(name, position)
  left join products_used p on p.category = c.name
  left join live_used l on l.category = c.name
  left join children s on s.category = c.name
  order by c.position;
$$;

create or replace function public.save_product_category_settings(
  p_country text, p_expected text[], p_changes jsonb, p_removed text[], p_performed_by text
) returns table (name text, product_count integer, live_product_count integer, subcategory_count integer)
language plpgsql set search_path = ''
as $$
declare
  v_current text[];
  v_after text[];
  v_original text[];
  v_new text[];
  v_names text[];
  v_changes jsonb;
  v_blocked text;
begin
  if p_country is null or btrim(p_country) = '' or char_length(p_country) > 30
    or p_expected is null or p_removed is null or jsonb_typeof(p_changes) is distinct from 'array' then
    raise exception using errcode = '22023', message = '分類設定格式不正確。';
  end if;
  if jsonb_array_length(p_changes) > 500 or cardinality(p_removed) > 500
    or exists (select 1 from jsonb_array_elements(p_changes) as c(entry)
      where jsonb_typeof(c.entry) <> 'object'
        or jsonb_typeof(c.entry->'original') is null
        or jsonb_typeof(c.entry->'original') not in ('string','null')
        or jsonb_typeof(c.entry->'name') is distinct from 'string') then
    raise exception using errcode = '22023', message = '分類設定格式不正確。';
  end if;

  select coalesce(array_agg(c.entry->>'original') filter (where c.entry->>'original' is not null), array[]::text[]),
    coalesce(array_agg(btrim(c.entry->>'name')) filter (where c.entry->>'original' is null), array[]::text[]),
    coalesce(array_agg(btrim(c.entry->>'name')), array[]::text[])
  into v_original, v_new, v_names
  from jsonb_array_elements(p_changes) as c(entry);

  if exists (select 1 from unnest(v_names) as n(value)
    where n.value is null or char_length(n.value) not between 1 and 60 or n.value = '全部商品種類')
    or (select count(distinct n.value) from unnest(v_names) as n(value)) <> cardinality(v_names)
    or (select count(distinct n.value) from unnest(v_original || p_removed) as n(value)) <> cardinality(v_original || p_removed) then
    raise exception using errcode = '22023', message = '分類名稱請填寫 1 到 60 個字，且不能重複。';
  end if;

  lock table public.product_categories in share row exclusive mode;
  if cardinality(p_removed) > 0 then
    -- Keep a product from entering a supposedly empty category between the usage check and deletion.
    lock table public.products, public.product_subcategories, public.live_sale_products in share row exclusive mode;
  end if;

  select coalesce(array_agg(c.name order by c.position), array[]::text[]) into v_current
  from public.get_product_category_names(p_country) with ordinality as c(name, position);
  if p_expected is distinct from v_current then
    raise exception using errcode = '40001', message = '分類清單已更新，請重新載入後再編輯。';
  end if;
  if cardinality(v_original || p_removed) <> cardinality(v_current)
    or not ((v_original || p_removed) <@ v_current) then
    raise exception using errcode = '22023', message = '請明確指定要保留或刪除的分類。';
  end if;
  if (v_new && v_current) or exists (
    select 1 from jsonb_array_elements(p_changes) as c(entry)
    where btrim(c.entry->>'name') = any(p_removed)
  ) then
    raise exception using errcode = '23505', message = '這個國家已有同名分類，請保留原分類或使用其他名稱。';
  end if;

  select c.name into v_blocked from public.get_product_category_details(p_country) c
  where c.name = any(p_removed) and (c.product_count > 0 or c.live_product_count > 0 or c.subcategory_count > 0)
  limit 1;
  if found then
    raise exception using errcode = '23503', message = format('「%s」仍有商品或子分類，不能刪除。', v_blocked);
  end if;

  delete from public.product_categories c where c.country = p_country and c.name = any(p_removed);
  insert into public.product_categories(country, name, created_by)
  select p_country, n.name, coalesce(p_performed_by, '') from unnest(v_new) as n(name);

  if cardinality(v_names) > 0 then
    select coalesce(array_agg(c.name order by c.position), array[]::text[]) into v_after
    from public.get_product_category_names(p_country) with ordinality as c(name, position);
    select jsonb_agg(jsonb_build_object('original', coalesce(c.entry->>'original', btrim(c.entry->>'name')), 'name', btrim(c.entry->>'name')) order by c.position)
    into v_changes from jsonb_array_elements(p_changes) with ordinality as c(entry, position);
    perform 1 from public.save_product_category_order(p_country, v_after, v_changes, p_performed_by);
  end if;

  return query select c.name, c.product_count, c.live_product_count, c.subcategory_count
  from public.get_product_category_details(p_country) with ordinality as c(name, product_count, live_product_count, subcategory_count, position)
  order by c.position;
end;
$$;

revoke all on function public.get_product_category_details(text) from public, anon, authenticated;
grant execute on function public.get_product_category_details(text) to service_role;
revoke all on function public.save_product_category_settings(text, text[], jsonb, text[], text) from public, anon, authenticated;
grant execute on function public.save_product_category_settings(text, text[], jsonb, text[], text) to service_role;

notify pgrst, 'reload schema';
commit;
