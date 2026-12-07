-- Recipes that make several plates per batch (spec 2026-12-07 §5.5). recipe_items.qty is now the
-- quantity for one whole batch of menus.batch_size plates. Quantity to deduct for P plates:
--   round(qty * P / batch_size / (yield_pct / 100), 4)
-- record_cooking, menu_shortage and menu_ingredient_plates (and so the menu_availability view)
-- all use this one formula, so what can be cooked and what is deducted always agree.

create or replace function menu_shortage(p_menu_id uuid, p_qty numeric)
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
           sum(round(ri.qty * p_qty / m.batch_size / (ri.yield_pct / 100), 4)) as qty_needed
    from recipe_items ri
    join menus m on m.id = ri.menu_id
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

create or replace function record_cooking(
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
           round(ri.qty * v_qty / m.batch_size / (ri.yield_pct / 100), 4) as qty_needed
    from recipe_items ri
    join menus m on m.id = ri.menu_id
    where ri.menu_id = p_menu_id and ri.owner_id = v_uid
    order by ri.ingredient_id, ri.id
  loop
    v_cost := v_cost + consume_fefo(r.ingredient_id, r.qty_needed, 'cook', v_log_id);
  end loop;

  update cooking_logs set total_cost = v_cost where id = v_log_id;
  return v_log_id;
end
$$;

create or replace function menu_ingredient_plates(p_menu_id uuid, p_ingredient_id uuid, p_avail numeric)
returns integer
language plpgsql
stable
set search_path = public
as $$
declare
  v_per_plate numeric;
  v_batch numeric;
  v_rows integer;
  v_n bigint;
begin
  select batch_size into v_batch from menus where id = p_menu_id;
  select sum(qty / v_batch / (yield_pct / 100)), count(*) into v_per_plate, v_rows
  from recipe_items where menu_id = p_menu_id and ingredient_id = p_ingredient_id;
  if v_per_plate is null or p_avail <= 0 then
    return 0;
  end if;
  -- rounding adds at most 0.00005 per row, so start slightly high and step down
  v_n := floor((p_avail + 0.0001 * v_rows) / v_per_plate);
  while v_n > 0 and (
    select sum(round(qty * v_n / v_batch / (yield_pct / 100), 4))
    from recipe_items where menu_id = p_menu_id and ingredient_id = p_ingredient_id
  ) > p_avail loop
    v_n := v_n - 1;
  end loop;
  return v_n;
end
$$;

-- save_menu now takes the batch size and the quantities per batch (item key qty_per_batch).
-- p_items: [{ingredient_id, qty_per_batch, yield_percent}]
drop function save_menu(uuid, text, jsonb);

create function save_menu(p_menu_id uuid, p_name text, p_batch_size numeric, p_items jsonb) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_batch numeric := round(p_batch_size, 4);
  v_menu_id uuid;
  v_item jsonb;
  v_ingredient_id uuid;
  v_qty numeric;
  v_yield numeric;
  v_seen uuid[] := '{}';
begin
  if v_uid is null then
    raise exception 'NOT_FOUND';
  end if;
  if v_name = '' then
    raise exception 'INVALID_NAME';
  end if;
  if v_batch is null or v_batch <= 0 or v_batch >= 1e10 then
    raise exception 'INVALID_QTY';
  end if;
  if p_items is null
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'RECIPE_EMPTY';
  end if;

  if p_menu_id is null then
    insert into menus (owner_id, name, batch_size) values (v_uid, v_name, v_batch) returning id into v_menu_id;
  else
    select id into v_menu_id from menus
      where id = p_menu_id and owner_id = v_uid and not archived for update;
    if not found then
      raise exception 'NOT_FOUND';
    end if;
    update menus set name = v_name, batch_size = v_batch where id = v_menu_id;
    delete from recipe_items where menu_id = v_menu_id and owner_id = v_uid;
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    begin
      v_ingredient_id := (v_item ->> 'ingredient_id')::uuid;
      v_qty := (v_item ->> 'qty_per_batch')::numeric;
      v_yield := coalesce((v_item ->> 'yield_percent')::numeric, 100);
    exception when others then
      raise exception 'INVALID_QTY';
    end;

    if v_qty is null or round(v_qty, 4) <= 0 or v_qty >= 1e10 then
      raise exception 'INVALID_QTY';
    end if;
    if v_yield <= 0 or v_yield > 100 then
      raise exception 'INVALID_YIELD';
    end if;
    if not exists (select 1 from ingredients
                   where id = v_ingredient_id and owner_id = v_uid and not archived) then
      raise exception 'NOT_FOUND';
    end if;
    if v_ingredient_id = any (v_seen) then
      raise exception 'DUPLICATE_INGREDIENT';
    end if;
    v_seen := v_seen || v_ingredient_id;

    insert into recipe_items (owner_id, menu_id, ingredient_id, qty, yield_pct)
    values (v_uid, v_menu_id, v_ingredient_id, round(v_qty, 4), round(v_yield, 4));
  end loop;

  return v_menu_id;
end
$$;

revoke all on function save_menu(uuid, text, numeric, jsonb) from public, anon;
grant execute on function save_menu(uuid, text, numeric, jsonb) to authenticated;
