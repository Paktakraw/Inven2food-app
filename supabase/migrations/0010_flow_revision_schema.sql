-- Flow revision (spec 2026-12-07): the buy list is its own table, ingredients are created at the
-- first check-in, and the purchase unit and its factor are entered at purchase time (stored on the
-- lot). This migration only changes structure. Existing rows in shopping_items are test data and are
-- dropped with their table; the purchase info of old lots is kept (see below).

-- Things that hang off shopping_items / purchase_units go first. check_in(jsonb) and
-- ingredient_last_purchase are recreated in 0011.
drop trigger ingredients_archive_drop_planned on ingredients;
drop function drop_planned_shopping_on_archive();
drop function check_in(jsonb);
drop view ingredient_last_purchase;

-- Lots made by the old check_in keep their purchase info: the unit name and factor are copied from the
-- purchase unit they pointed at before that table is dropped. The new columns are added first.
alter table lots
  add column purchase_unit_name text,
  add column purchase_factor numeric(14,4) check (purchase_factor > 0),
  add column request_id uuid unique,
  drop constraint lots_purchase_info_all_or_none;

update lots l
set purchase_unit_name = pu.name, purchase_factor = pu.factor
from purchase_units pu
where pu.id = l.purchase_unit_id;

alter table lots drop column purchase_unit_id;

drop table shopping_items;
drop table purchase_units;

-- Ingredients: more base units, no default shelf life (the expiry is given at each purchase).
alter table ingredients
  drop constraint ingredients_base_unit_check,
  add constraint ingredients_base_unit_check check (
    base_unit in ('g', 'ml', 'piece', 'egg', 'leaf', 'fruit', 'pod', 'bulb', 'clove', 'stalk')
  ),
  drop column default_shelf_life_days;

create unique index ingredients_owner_name_unique
  on ingredients (owner_id, lower(btrim(name))) where not archived;

-- Lots keep how they were bought: purchase unit name, quantity as entered, factor per purchase
-- unit, total price. All four are null (opening stock, stock adjustments) or all set (check_in).
-- request_id makes check_in idempotent: the same request returns the lot it already made.
alter table lots
  add constraint lots_purchase_info_all_or_none check (
    (purchase_unit_name is null and purchase_qty is null and purchase_factor is null and purchase_total_price is null)
    or (purchase_unit_name is not null and purchase_qty is not null and purchase_factor is not null and purchase_total_price is not null)
  );

-- Recipes: how many plates one batch of the recipe makes (recipe_items.qty is per batch).
alter table menus
  add column batch_size numeric(14,4) not null default 1 check (batch_size > 0);

-- The buy list: what the owner plans to buy. An ingredient row is created at the first check-in
-- of an item and linked here; one item links to at most one ingredient and the other way round.
create table buy_list_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null check (btrim(name) <> ''),
  unit_name text,
  ticked boolean not null default false,
  ticked_at timestamptz,
  ingredient_id uuid unique references ingredients (id) on delete restrict,
  archived boolean not null default false
);

create unique index buy_list_items_owner_name_unique
  on buy_list_items (owner_id, lower(btrim(name))) where not archived;

create trigger set_updated_at before update on buy_list_items
  for each row execute function set_updated_at();

alter table buy_list_items enable row level security;
create policy buy_list_items_select on buy_list_items for select to authenticated using (owner_id = auth.uid());
create policy buy_list_items_insert on buy_list_items for insert to authenticated with check (owner_id = auth.uid());
create policy buy_list_items_update on buy_list_items for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy buy_list_items_delete on buy_list_items for delete to authenticated using (owner_id = auth.uid());

revoke all on buy_list_items from anon;
revoke truncate, references, trigger on buy_list_items from authenticated;
