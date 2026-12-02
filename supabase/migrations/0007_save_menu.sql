-- save_menu: create or edit a menu together with its recipe, atomically.
-- p_menu_id null creates a menu; otherwise the caller's non-archived menu is renamed and its
-- recipe_items are replaced by p_items (all in the one transaction of this call).
-- p_items: [{ingredient_id, qty_per_plate, yield_percent}]
--   qty_per_plate: quantity in the ingredient's base unit for 1 plate, > 0, at most 4 decimals kept
--   yield_percent: usable share in percent, > 0 and <= 100 (omitted or null means 100)
-- Each ingredient may appear once in a recipe (a second line for it is rejected: DUPLICATE_INGREDIENT).
-- Every ingredient must be owned by the caller and not archived (NOT_FOUND otherwise).
-- Returns the menu id. Errors: NOT_FOUND, INVALID_NAME, RECIPE_EMPTY, INVALID_QTY, INVALID_YIELD,
-- DUPLICATE_INGREDIENT.
create function save_menu(p_menu_id uuid, p_name text, p_items jsonb) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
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
  if p_items is null
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'RECIPE_EMPTY';
  end if;

  if p_menu_id is null then
    insert into menus (owner_id, name) values (v_uid, v_name) returning id into v_menu_id;
  else
    select id into v_menu_id from menus
      where id = p_menu_id and owner_id = v_uid and not archived for update;
    if not found then
      raise exception 'NOT_FOUND';
    end if;
    update menus set name = v_name where id = v_menu_id;
    delete from recipe_items where menu_id = v_menu_id and owner_id = v_uid;
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    begin
      v_ingredient_id := (v_item ->> 'ingredient_id')::uuid;
      v_qty := (v_item ->> 'qty_per_plate')::numeric;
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

revoke all on function save_menu(uuid, text, jsonb) from public, anon;
grant execute on function save_menu(uuid, text, jsonb) to authenticated;
