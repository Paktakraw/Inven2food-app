-- Ingredients that existed before the flow revision (0010) have no row on the buy list, so they
-- were missing from "วัตถุดิบ" and "ซื้อจริง" while they still showed in "คลัง". This gives each of
-- them a buy list row, linked to the ingredient and not ticked, so it can be bought again.
-- Only ingredients with no link yet are touched. If a buy list item with the same name already
-- exists unlinked, that item is linked instead of creating a second row (names must stay unique).
-- Once an ingredient is linked, check_in and archive_item keep it in sync as usual.

-- 1) Link an unlinked buy list item that already has the same name as an active ingredient.
update buy_list_items b
set ingredient_id = i.id
from ingredients i
where i.owner_id = b.owner_id
  and not i.archived
  and not b.archived
  and b.ingredient_id is null
  and lower(btrim(b.name)) = lower(btrim(i.name))
  and not exists (select 1 from buy_list_items x where x.ingredient_id = i.id);

-- 2) Create a buy list row for every remaining active ingredient that has no link.
insert into buy_list_items (owner_id, name, ingredient_id)
select i.owner_id, btrim(i.name), i.id
from ingredients i
where not i.archived
  and not exists (select 1 from buy_list_items b where b.ingredient_id = i.id);
