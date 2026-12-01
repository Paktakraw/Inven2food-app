-- check_in: bring purchased goods into stock as new lots, all rows in one transaction.
-- p_items: [{shopping_item_id, ingredient_id, purchase_unit_id, qty, total_price, expires_on, zone}]
create function check_in(p_items jsonb) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_item jsonb;
  v_ingredient_id uuid;
  v_unit_id uuid;
  v_shopping_id uuid;
  v_shopping_status text;
  v_qty numeric;
  v_price numeric;
  v_expires date;
  v_zone text;
  v_factor numeric;
  v_unit_ingredient uuid;
  v_base_qty numeric;
  v_unit_cost numeric;
  v_default_zone text;
  v_lot_id uuid;
  v_count integer := 0;
begin
  if v_uid is null
     or p_items is null
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'NOT_FOUND';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_ingredient_id := (v_item ->> 'ingredient_id')::uuid;
    v_unit_id := (v_item ->> 'purchase_unit_id')::uuid;
    v_shopping_id := (v_item ->> 'shopping_item_id')::uuid;
    v_qty := (v_item ->> 'qty')::numeric;
    v_price := (v_item ->> 'total_price')::numeric;
    v_expires := (v_item ->> 'expires_on')::date;
    v_zone := v_item ->> 'zone';

    -- ownership of every referenced row (ruling R15)
    select default_zone into v_default_zone
      from ingredients where id = v_ingredient_id and owner_id = v_uid and not archived;
    if not found then
      raise exception 'NOT_FOUND';
    end if;

    select factor, ingredient_id into v_factor, v_unit_ingredient
      from purchase_units where id = v_unit_id and owner_id = v_uid;
    if not found then
      raise exception 'NOT_FOUND';
    end if;
    if v_unit_ingredient <> v_ingredient_id then
      raise exception 'UNIT_MISMATCH';
    end if;

    if v_shopping_id is not null then
      select status into v_shopping_status from shopping_items
        where id = v_shopping_id and owner_id = v_uid and ingredient_id = v_ingredient_id
        for update;
      if not found then
        raise exception 'NOT_FOUND';
      end if;
      if v_shopping_status = 'checked_in' then
        raise exception 'ALREADY_CHECKED_IN';
      end if;
    end if;

    v_base_qty := round(v_qty * v_factor, 4);
    if v_qty is null or v_qty <= 0 or v_base_qty <= 0 or v_price is null or v_price < 0 then
      raise exception 'INVALID_QTY';
    end if;
    if v_expires is not null and v_expires < today_bkk() then
      raise exception 'EXPIRY_IN_PAST';
    end if;

    v_unit_cost := v_price / v_base_qty;

    insert into lots (owner_id, ingredient_id, qty_remaining, unit_cost, expires_on, zone)
    values (v_uid, v_ingredient_id, v_base_qty, v_unit_cost, v_expires, coalesce(v_zone, v_default_zone))
    returning id, unit_cost into v_lot_id, v_unit_cost;

    insert into stock_movements (owner_id, lot_id, qty_delta, reason, unit_cost)
    values (v_uid, v_lot_id, v_base_qty, 'purchase', v_unit_cost);

    if v_shopping_id is not null then
      update shopping_items set status = 'checked_in' where id = v_shopping_id and owner_id = v_uid;
    end if;

    v_count := v_count + 1;
  end loop;

  return v_count;
end
$$;

revoke all on function check_in(jsonb) from public, anon;
grant execute on function check_in(jsonb) to authenticated;
