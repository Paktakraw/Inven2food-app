-- T12-1: an ingredient has at most one planned shopping row. The app already reuses the existing
-- row, but two tabs or two devices adding the same ingredient at once could both insert one.
-- Rows already checked in are history and are not limited.
create unique index shopping_items_one_planned_per_ingredient
  on shopping_items (ingredient_id) where status = 'planned';

-- T11-3: archiving an ingredient removes its planned shopping rows in the same statement. The
-- shopping page hides archived ingredients, so such a row would otherwise stay planned where it
-- can neither be seen nor deleted. Checked-in rows are kept as history.
create function drop_planned_shopping_on_archive() returns trigger
language plpgsql
set search_path = public
as $$
begin
  delete from shopping_items where ingredient_id = new.id and status = 'planned';
  return null;
end
$$;

create trigger ingredients_archive_drop_planned after update of archived on ingredients
  for each row when (new.archived and not old.archived)
  execute function drop_planned_shopping_on_archive();

-- One-off cleanup of rows left behind by archives made before this trigger existed.
delete from shopping_items s
using ingredients i
where s.ingredient_id = i.id and i.archived and s.status = 'planned';
