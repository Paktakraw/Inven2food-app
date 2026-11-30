-- Cooking records: record_cooking, cancel_cooking, menu_availability, menu_shortage.
-- All SECURITY DEFINER functions check ownership with auth.uid() themselves.

-- Ingredients missing for p_qty plates of a menu: only the short ones.
-- Needed qty per recipe row = round(qty * p_qty / (yield_pct / 100), 4), summed per ingredient.
create function menu_shortage(p_menu_id uuid, p_qty numeric)
returns table (ingredient_id uuid, short_qty numeric)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null
     or not exists (select 1 from menus where id = p_menu_id and owner_id = v_uid) then
    raise exception 'NOT_FOUND';
  end if;
  if p_qty is null or p_qty <= 0 then
    raise exception 'INVALID_QTY';
  end if;

  return query
  select need.ingredient_id,
         need.qty_needed - coalesce(s.qty_available, 0) as short_qty
  from (
    select ri.ingredient_id,
           sum(round(ri.qty * p_qty / (ri.yield_pct / 100), 4)) as qty_needed
    from recipe_items ri
    where ri.menu_id = p_menu_id and ri.owner_id = v_uid
    group by ri.ingredient_id
  ) need
  left join (
    select l.ingredient_id, sum(l.qty_remaining) as qty_available
    from lots l
    where l.owner_id = v_uid
      and (l.expires_on is null or l.expires_on >= today_bkk())
    group by l.ingredient_id
  ) s on s.ingredient_id = need.ingredient_id
  where need.qty_needed > coalesce(s.qty_available, 0)
  order by need.ingredient_id;
end
$$;

create function record_cooking(
  p_menu_id uuid,
  p_qty numeric,
  p_note text default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_qty numeric := round(p_qty, 4);
  v_log_id uuid;
  v_cost numeric := 0;
  v_short jsonb;
  r record;
begin
  if v_uid is null
     or not exists (select 1 from menus where id = p_menu_id and owner_id = v_uid and not archived) then
    raise exception 'NOT_FOUND';
  end if;
  if v_qty is null or v_qty <= 0 then
    raise exception 'INVALID_QTY';
  end if;
  if not exists (select 1 from recipe_items where menu_id = p_menu_id and owner_id = v_uid) then
    raise exception 'RECIPE_EMPTY';
  end if;
  if exists (
    select 1 from recipe_items ri
    join ingredients i on i.id = ri.ingredient_id
    where ri.menu_id = p_menu_id and ri.owner_id = v_uid
      and (i.archived or i.owner_id <> v_uid)
  ) then
    raise exception 'NOT_FOUND';
  end if;

  -- Lock every lot this recipe can draw from (fixed order) so the shortage check
  -- and the deduction see the same stock and concurrent cookings queue up.
  perform 1
  from lots l
  where l.owner_id = v_uid
    and l.ingredient_id in (select ingredient_id from recipe_items where menu_id = p_menu_id and owner_id = v_uid)
  order by l.id
  for update;

  select jsonb_agg(jsonb_build_object('ingredient_id', s.ingredient_id, 'short_qty', s.short_qty))
  into v_short
  from menu_shortage(p_menu_id, v_qty) s;
  if v_short is not null then
    raise exception 'INSUFFICIENT_STOCK' using detail = v_short::text;
  end if;

  insert into cooking_logs (owner_id, menu_id, qty, note, status)
  values (v_uid, p_menu_id, v_qty, p_note, 'done')
  returning id into v_log_id;

  for r in
    select ri.ingredient_id,
           round(ri.qty * v_qty / (ri.yield_pct / 100), 4) as qty_needed
    from recipe_items ri
    where ri.menu_id = p_menu_id and ri.owner_id = v_uid
    order by ri.ingredient_id, ri.id
  loop
    v_cost := v_cost + consume_fefo(r.ingredient_id, r.qty_needed, 'cook', v_log_id);
  end loop;

  update cooking_logs set total_cost = v_cost where id = v_log_id;
  return v_log_id;
end
$$;

-- Undo a cooking record: put each cooked quantity back into the lot it came from
-- (even if that lot has expired since), then mark the record cancelled.
create function cancel_cooking(p_cooking_log_id uuid) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_log cooking_logs%rowtype;
  r record;
begin
  if v_uid is null then
    raise exception 'NOT_FOUND';
  end if;
  select * into v_log from cooking_logs where id = p_cooking_log_id and owner_id = v_uid for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if v_log.status = 'cancelled' then
    raise exception 'ALREADY_CANCELLED';
  end if;

  for r in
    select m.lot_id, -sum(m.qty_delta) as qty_back, l.unit_cost
    from stock_movements m
    join lots l on l.id = m.lot_id
    where m.cooking_log_id = p_cooking_log_id and m.reason = 'cook' and m.owner_id = v_uid
    group by m.lot_id, l.unit_cost
    order by m.lot_id
  loop
    perform 1 from lots where id = r.lot_id for update;
    update lots set qty_remaining = qty_remaining + r.qty_back where id = r.lot_id;
    insert into stock_movements (owner_id, lot_id, qty_delta, reason, cooking_log_id, unit_cost)
    values (v_uid, r.lot_id, r.qty_back, 'cook_reversal', p_cooking_log_id, r.unit_cost);
  end loop;

  update cooking_logs set status = 'cancelled' where id = p_cooking_log_id;
end
$$;

-- Largest whole number of plates N such that, for this ingredient, the quantity
-- record_cooking deducts (sum of round(qty * N / (yield/100), 4) over its recipe rows)
-- fits in p_avail. Same rounding as record_cooking, so the two always agree.
create function menu_ingredient_plates(p_menu_id uuid, p_ingredient_id uuid, p_avail numeric)
returns integer
language plpgsql
stable
set search_path = public
as $$
declare
  v_per_plate numeric;
  v_rows integer;
  v_n bigint;
begin
  select sum(qty / (yield_pct / 100)), count(*) into v_per_plate, v_rows
  from recipe_items where menu_id = p_menu_id and ingredient_id = p_ingredient_id;
  if v_per_plate is null or p_avail <= 0 then
    return 0;
  end if;
  -- rounding adds at most 0.00005 per row, so start slightly high and step down
  v_n := floor((p_avail + 0.0001 * v_rows) / v_per_plate);
  while v_n > 0 and (
    select sum(round(qty * v_n / (yield_pct / 100), 4))
    from recipe_items where menu_id = p_menu_id and ingredient_id = p_ingredient_id
  ) > p_avail loop
    v_n := v_n - 1;
  end loop;
  return v_n;
end
$$;

-- How many plates can be made from usable stock (expired lots excluded). Menus with
-- no recipe items are not listed. Ingredients with no stock give 0.
create view menu_availability with (security_invoker = true) as
select
  per.menu_id,
  min(menu_ingredient_plates(per.menu_id, per.ingredient_id, coalesce(s.qty_available, 0)))::integer as plates_possible
from (
  select distinct ri.menu_id, ri.ingredient_id from recipe_items ri
) per
left join ingredient_stock s on s.ingredient_id = per.ingredient_id
group by per.menu_id;

revoke all on function menu_ingredient_plates(uuid, uuid, numeric) from public, anon;
grant execute on function menu_ingredient_plates(uuid, uuid, numeric) to authenticated;

revoke all on function menu_shortage(uuid, numeric) from public, anon;
revoke all on function record_cooking(uuid, numeric, text) from public, anon;
revoke all on function cancel_cooking(uuid) from public, anon;
grant execute on function menu_shortage(uuid, numeric) to authenticated;
grant execute on function record_cooking(uuid, numeric, text) to authenticated;
grant execute on function cancel_cooking(uuid) to authenticated;

revoke all on menu_availability from anon;
grant select on menu_availability to authenticated;
