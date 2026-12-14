-- record_cooking: a recipe line whose deducted quantity rounds to zero is skipped instead of making the
-- whole cooking fail with INVALID_QTY after the stock check passed (review T4-2, 2026-12-04).
-- Only that loop differs from the version in 0012.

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
    -- A line whose quantity rounds to zero (a tiny amount spread over a big batch) deducts nothing.
    -- menu_shortage already counts it as needing nothing; consume_fefo would reject a zero quantity.
    continue when r.qty_needed <= 0;
    v_cost := v_cost + consume_fefo(r.ingredient_id, r.qty_needed, 'cook', v_log_id);
  end loop;

  update cooking_logs set total_cost = v_cost where id = v_log_id;
  return v_log_id;
end
$$;
