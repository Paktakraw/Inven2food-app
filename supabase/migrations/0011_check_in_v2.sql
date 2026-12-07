-- check_in v2 (spec 2026-12-07 §5.3): one purchase per call. The first check-in of a buy list item
-- creates the ingredient (name from the item, the chosen base unit, which is locked afterwards),
-- makes the lot and its purchase movement, and ticks the item, all in one transaction.
-- p_request_id makes the call idempotent: a repeated request returns the lot it already made.
create function check_in(
  p_request_id uuid,
  p_item_id uuid,
  p_unit_name text,
  p_qty numeric,
  p_factor numeric,
  p_total_price numeric,
  p_days integer,
  p_base_unit text,
  p_zone text default null,
  p_opening boolean default false
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_item buy_list_items%rowtype;
  v_ing ingredients%rowtype;
  v_lot_id uuid;
  v_unit text := btrim(coalesce(p_unit_name, ''));
  v_base_qty numeric;
  v_unit_cost numeric;
  v_purchased date := today_bkk();
begin
  if v_uid is null then
    raise exception 'NOT_FOUND';
  end if;

  -- The row lock serialises two calls for the same item (double click, two tabs).
  select * into v_item
  from buy_list_items
  where id = p_item_id and owner_id = v_uid and not archived
  for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;

  if p_request_id is not null then
    select id into v_lot_id from lots where request_id = p_request_id and owner_id = v_uid;
    if found then
      return v_lot_id;
    end if;
  end if;

  if v_unit = '' or (p_zone is not null and p_zone not in ('freezer', 'fridge', 'dry')) then
    raise exception 'INVALID_DATA';
  end if;
  if p_qty is null or p_qty <= 0 or p_factor is null or p_factor <= 0
     or p_total_price is null or p_total_price < 0 then
    raise exception 'INVALID_QTY';
  end if;
  if p_days is not null and p_days < 0 then
    raise exception 'INVALID_DAYS';
  end if;
  v_base_qty := round(p_qty * p_factor, 4);
  if v_base_qty <= 0 then
    raise exception 'INVALID_QTY';
  end if;

  if v_item.ingredient_id is null then
    if p_base_unit is null then
      raise exception 'INVALID_DATA';
    end if;
    begin
      insert into ingredients (owner_id, name, base_unit, default_zone)
      values (v_uid, btrim(v_item.name), p_base_unit, p_zone)
      returning * into v_ing;
    exception
      when unique_violation then raise exception 'DUPLICATE_NAME';
      when check_violation then raise exception 'INVALID_DATA';
    end;
  else
    select * into v_ing from ingredients where id = v_item.ingredient_id and owner_id = v_uid;
    if not found or v_ing.archived then
      raise exception 'NOT_FOUND';
    end if;
    if p_base_unit is not null and p_base_unit <> v_ing.base_unit then
      raise exception 'UNIT_MISMATCH';
    end if;
  end if;

  v_unit_cost := p_total_price / v_base_qty;

  insert into lots (owner_id, ingredient_id, qty_remaining, unit_cost, purchased_on, expires_on, zone,
                    purchase_unit_name, purchase_qty, purchase_factor, purchase_total_price, request_id)
  values (v_uid, v_ing.id, v_base_qty, v_unit_cost, v_purchased,
          case when p_days is null then null else v_purchased + p_days end, p_zone,
          v_unit, p_qty, p_factor, p_total_price, p_request_id)
  returning id into v_lot_id;

  insert into stock_movements (owner_id, lot_id, qty_delta, reason, unit_cost)
  values (v_uid, v_lot_id, v_base_qty, case when p_opening then 'opening' else 'purchase' end, v_unit_cost);

  update buy_list_items
  set ticked = true, ticked_at = now(), ingredient_id = v_ing.id
  where id = v_item.id;

  return v_lot_id;
end
$$;

-- Renaming changes the item and its ingredient together so the two names never drift apart.
create function rename_item(p_item_id uuid, p_name text) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_item buy_list_items%rowtype;
begin
  if v_uid is null then
    raise exception 'NOT_FOUND';
  end if;
  if v_name = '' then
    raise exception 'INVALID_NAME';
  end if;
  select * into v_item
  from buy_list_items
  where id = p_item_id and owner_id = v_uid and not archived
  for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;

  begin
    update buy_list_items set name = v_name where id = v_item.id;
    if v_item.ingredient_id is not null then
      update ingredients set name = v_name where id = v_item.ingredient_id and owner_id = v_uid;
    end if;
  exception
    when unique_violation then raise exception 'DUPLICATE_NAME';
  end;
end
$$;

-- Archiving an item also archives its ingredient (if it has one). The ingredient is archived first
-- so the recipe guard trigger (INGREDIENT_IN_RECIPE) stops the whole call before anything changes.
create function archive_item(p_item_id uuid) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_item buy_list_items%rowtype;
begin
  if v_uid is null then
    raise exception 'NOT_FOUND';
  end if;
  select * into v_item
  from buy_list_items
  where id = p_item_id and owner_id = v_uid and not archived
  for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;

  if v_item.ingredient_id is not null then
    update ingredients set archived = true where id = v_item.ingredient_id and owner_id = v_uid;
  end if;
  update buy_list_items set archived = true where id = v_item.id;
end
$$;

-- Latest purchase per ingredient that has purchase info (opening stock and adjustments have none).
create view ingredient_last_purchase with (security_invoker = true) as
select distinct on (l.ingredient_id)
  l.ingredient_id,
  l.purchase_unit_name,
  l.purchase_qty,
  l.purchase_factor,
  l.purchase_total_price
from lots l
where l.purchase_unit_name is not null
order by l.ingredient_id, l.purchased_on desc, l.created_at desc;

revoke all on function check_in(uuid, uuid, text, numeric, numeric, numeric, integer, text, text, boolean) from public, anon;
revoke all on function rename_item(uuid, text) from public, anon;
revoke all on function archive_item(uuid) from public, anon;
grant execute on function check_in(uuid, uuid, text, numeric, numeric, numeric, integer, text, text, boolean) to authenticated;
grant execute on function rename_item(uuid, text) to authenticated;
grant execute on function archive_item(uuid) to authenticated;

revoke all on ingredient_last_purchase from anon;
grant select on ingredient_last_purchase to authenticated;
