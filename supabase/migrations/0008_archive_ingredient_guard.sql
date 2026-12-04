-- An ingredient that is still used by the recipe of a menu that is not archived cannot be
-- archived: record_cooking and save_menu reject archived ingredients (NOT_FOUND), so archiving
-- it would leave that menu impossible to cook or edit while menu_availability still reports
-- plates as possible. The guard lives in the database so every code path is covered.
create function guard_ingredient_archive() returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.archived and not old.archived
     and exists (
       select 1
       from recipe_items r
       join menus m on m.id = r.menu_id
       where r.ingredient_id = new.id and not m.archived
     ) then
    raise exception 'INGREDIENT_IN_RECIPE';
  end if;
  return new;
end
$$;

create trigger ingredients_archive_guard before update on ingredients
  for each row execute function guard_ingredient_archive();
