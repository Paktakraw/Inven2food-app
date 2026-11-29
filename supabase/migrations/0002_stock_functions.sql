-- Stock functions. All stock quantity changes go through these SECURITY DEFINER
-- functions; each checks ownership with auth.uid() itself.

-- Deduct p_qty of an ingredient from usable lots in FEFO order.
-- Returns the total cost (sum of qty x unit_cost). Raises INSUFFICIENT_STOCK
-- (rolling back everything this call did) when usable stock is not enough.
create function consume_fefo(
  p_ingredient_id uuid,
  p_qty numeric,
  p_reason text,
  p_cooking_log_id uuid default null
) returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_qty numeric := round(p_qty, 4);
  v_remaining numeric;
  v_take numeric;
  v_cost numeric := 0;
  r record;
begin
  if v_uid is null
     or not exists (select 1 from ingredients where id = p_ingredient_id and owner_id = v_uid) then
    raise exception 'NOT_FOUND';
  end if;
  if p_cooking_log_id is not null
     and not exists (select 1 from cooking_logs where id = p_cooking_log_id and owner_id = v_uid) then
    raise exception 'NOT_FOUND';
  end if;
  if v_qty is null or v_qty <= 0 then
    raise exception 'INVALID_QTY';
  end if;

  v_remaining := v_qty;

  -- Lock lots in the same order they are consumed to avoid deadlocks.
  for r in
    select id, qty_remaining, unit_cost
    from lots
    where ingredient_id = p_ingredient_id
      and owner_id = v_uid
      and qty_remaining > 0
      and (expires_on is null or expires_on >= today_bkk())
    order by expires_on asc nulls last, purchased_on asc, id asc
    for update
  loop
    exit when v_remaining <= 0;
    v_take := least(r.qty_remaining, v_remaining);

    update lots set qty_remaining = qty_remaining - v_take where id = r.id;
    insert into stock_movements (owner_id, lot_id, qty_delta, reason, cooking_log_id, unit_cost)
    values (v_uid, r.id, -v_take, p_reason, p_cooking_log_id, r.unit_cost);

    v_cost := v_cost + v_take * r.unit_cost;
    v_remaining := v_remaining - v_take;
  end loop;

  if v_remaining > 0 then
    raise exception 'INSUFFICIENT_STOCK';
  end if;

  return v_cost;
end
$$;

create function add_opening_stock(
  p_ingredient_id uuid,
  p_qty numeric,
  p_unit_cost numeric,
  p_expires_on date,
  p_zone text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_qty numeric := round(p_qty, 4);
  v_lot_id uuid;
begin
  if v_uid is null
     or not exists (select 1 from ingredients where id = p_ingredient_id and owner_id = v_uid) then
    raise exception 'NOT_FOUND';
  end if;
  if v_qty is null or v_qty <= 0 or p_unit_cost is null or p_unit_cost < 0 then
    raise exception 'INVALID_QTY';
  end if;
  if p_expires_on is not null and p_expires_on < today_bkk() then
    raise exception 'EXPIRY_IN_PAST';
  end if;

  insert into lots (owner_id, ingredient_id, qty_remaining, unit_cost, expires_on, zone)
  values (v_uid, p_ingredient_id, v_qty, p_unit_cost, p_expires_on, p_zone)
  returning id into v_lot_id;

  insert into stock_movements (owner_id, lot_id, qty_delta, reason, unit_cost)
  values (v_uid, v_lot_id, v_qty, 'opening', p_unit_cost);

  return v_lot_id;
end
$$;

-- Stock count correction. Positive delta creates a new lot (cost = p_unit_cost,
-- else the weighted average of usable lots, else 0); negative delta consumes FEFO.
create function adjust_stock(
  p_ingredient_id uuid,
  p_delta numeric,
  p_unit_cost numeric default null,
  p_expires_on date default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_delta numeric := round(p_delta, 4);
  v_cost numeric;
  v_zone text;
  v_lot_id uuid;
begin
  select default_zone into v_zone from ingredients where id = p_ingredient_id and owner_id = v_uid;
  if v_uid is null or not found then
    raise exception 'NOT_FOUND';
  end if;
  if v_delta is null or v_delta = 0 then
    raise exception 'INVALID_QTY';
  end if;

  if v_delta < 0 then
    perform consume_fefo(p_ingredient_id, -v_delta, 'count_adjust');
    return;
  end if;

  if p_unit_cost is not null and p_unit_cost < 0 then
    raise exception 'INVALID_QTY';
  end if;
  if p_expires_on is not null and p_expires_on < today_bkk() then
    raise exception 'EXPIRY_IN_PAST';
  end if;

  v_cost := p_unit_cost;
  if v_cost is null then
    select coalesce(sum(qty_remaining * unit_cost) / nullif(sum(qty_remaining), 0), 0)
    into v_cost
    from lots
    where ingredient_id = p_ingredient_id
      and owner_id = v_uid
      and qty_remaining > 0
      and (expires_on is null or expires_on >= today_bkk());
  end if;

  -- new lot starts in the ingredient's usual storage zone
  insert into lots (owner_id, ingredient_id, qty_remaining, unit_cost, expires_on, zone)
  values (v_uid, p_ingredient_id, v_delta, v_cost, p_expires_on, v_zone)
  returning id into v_lot_id;

  insert into stock_movements (owner_id, lot_id, qty_delta, reason, unit_cost)
  values (v_uid, v_lot_id, v_delta, 'count_adjust', v_cost);
end
$$;

-- Write off whatever is left in a lot (waste). The lot itself is never deleted.
create function discard_lot(p_lot_id uuid) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_lot lots%rowtype;
begin
  select * into v_lot from lots where id = p_lot_id and owner_id = v_uid for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if v_lot.qty_remaining <= 0 then
    raise exception 'INVALID_QTY';
  end if;

  insert into stock_movements (owner_id, lot_id, qty_delta, reason, unit_cost)
  values (v_uid, v_lot.id, -v_lot.qty_remaining, 'waste', v_lot.unit_cost);

  update lots set qty_remaining = 0 where id = v_lot.id;
end
$$;

-- Usable stock per ingredient (expired lots excluded, Bangkok date). Ingredients
-- with no lots at all still appear with 0.
create view ingredient_stock with (security_invoker = true) as
select
  i.id as ingredient_id,
  coalesce(sum(l.qty_remaining) filter (where l.expires_on is null or l.expires_on >= today_bkk()), 0) as qty_available
from ingredients i
left join lots l on l.ingredient_id = i.id
group by i.id;

-- consume_fefo is an internal helper: only other SECURITY DEFINER functions call it
-- (adjust_stock, record_cooking). It is not exposed to any API role.
revoke all on function consume_fefo(uuid, numeric, text, uuid) from public, anon, authenticated;
revoke all on function add_opening_stock(uuid, numeric, numeric, date, text) from public, anon;
revoke all on function adjust_stock(uuid, numeric, numeric, date) from public, anon;
revoke all on function discard_lot(uuid) from public, anon;
grant execute on function add_opening_stock(uuid, numeric, numeric, date, text) to authenticated;
grant execute on function adjust_stock(uuid, numeric, numeric, date) to authenticated;
grant execute on function discard_lot(uuid) to authenticated;

revoke all on ingredient_stock from anon;
grant select on ingredient_stock to authenticated;
