begin;

alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check
  check (status in ('預購中', '已備貨', '未出貨', '已出貨', '已取消'));

create or replace function public.apply_order_status_change(
  p_order_id uuid,
  p_field text,
  p_target text,
  p_performed_by text
) returns void
language plpgsql
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_item record;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception '找不到訂單。'; end if;
  if v_order.status = '已取消' then
    raise exception '已取消的訂單不能批量更新，請先復原訂單。';
  end if;
  if exists (
    select 1 from public.live_sale_claims as claim
    join public.live_sale_campaigns as campaign on campaign.id = claim.campaign_id
    where claim.converted_order_id = p_order_id and campaign.status = '已封存'
  ) then
    raise exception '已封存檔期的訂單不能調整。';
  end if;

  if p_field = 'payment' and p_target in ('未付款', '已付款') then
    update public.orders set reconciliation_status = p_target, updated_at = now()
    where id = p_order_id and reconciliation_status is distinct from p_target;
    return;
  end if;
  if p_field is distinct from 'shipping' or p_target is null
    or p_target not in ('預購中', '已備貨', '未出貨', '已出貨', '已取消') then
    raise exception '訂單狀態不正確。';
  end if;
  if v_order.status = '已出貨' then
    raise exception '此訂單已出貨並扣庫存，無法再次出貨或改回其他出貨狀態。';
  end if;

  if p_target = '已出貨' then
    for v_item in
      select product.id, product.available_stock, lines.quantity, lines.name
      from public.products as product
      join (
        select product_id, sum(quantity)::integer as quantity, min(product_name) as name
        from public.order_items where order_id = p_order_id and product_id is not null
        group by product_id
      ) as lines on lines.product_id = product.id
      order by product.id
      for update of product
    loop
      if v_item.available_stock < v_item.quantity then
        raise exception '% 的可售庫存不足，無法扣庫存。', v_item.name;
      end if;
      update public.products
      set available_stock = v_item.available_stock - v_item.quantity, updated_at = now()
      where id = v_item.id;
      insert into public.inventory_adjustments (product_id, quantity_change, reason, note, performed_by)
      values (v_item.id, -v_item.quantity, '訂單完成扣庫存', '訂單 ' || p_order_id, coalesce(p_performed_by, ''));
    end loop;
  end if;

  update public.orders set status = p_target, updated_at = now()
  where id = p_order_id and status is distinct from p_target;
end;
$$;

revoke all on function public.apply_order_status_change(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.apply_order_status_change(uuid, text, text, text) to service_role;

notify pgrst, 'reload schema';
commit;
