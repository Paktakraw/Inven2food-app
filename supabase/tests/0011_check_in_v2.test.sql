begin;
select plan(34);

-- Fixtures (privileged). Everything is scoped to these two users.
insert into auth.users (id, instance_id, aud, role, email)
values
  ('aaaaaaaa-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ci-a@test.local'),
  ('bbbbbbbb-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ci-b@test.local');

-- items of user A: i1 egg, i2 pork, i3 milk, i4 archived, i6 opening, i7 first-time without unit
insert into buy_list_items (id, owner_id, name, archived) values
  ('c1000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-0000000000c1', 'ไข่ไก่', false),
  ('c1000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-0000000000c1', 'หมูสับ', false),
  ('c1000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-0000000000c1', 'นม', false),
  ('c1000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-0000000000c1', 'ผักเก่า', true),
  ('c1000000-0000-0000-0000-000000000006', 'aaaaaaaa-0000-0000-0000-0000000000c1', 'ผักบุ้ง', false),
  ('c1000000-0000-0000-0000-000000000007', 'aaaaaaaa-0000-0000-0000-0000000000c1', 'พริก', false),
  ('c1000000-0000-0000-0000-000000000005', 'bbbbbbbb-0000-0000-0000-0000000000c2', 'ไข่ไก่', false);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-0000000000c1","role":"authenticated"}', true);

-- ===== first check-in: 1 tray x 30 eggs for 120 baht, 14 days =====
select lives_ok(
  $$select check_in('d1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'แผง', 1, 30, 120, 14, 'egg')$$,
  'first check-in works');
select is((select i.base_unit from buy_list_items b join ingredients i on i.id = b.ingredient_id
           where b.id = 'c1000000-0000-0000-0000-000000000001'), 'egg',
  'the first check-in creates the ingredient with the chosen base unit and links it');
select is((select qty_remaining from lots where request_id = 'd1000000-0000-0000-0000-000000000001'), 30::numeric,
  'lot quantity = quantity bought x factor');
select is((select unit_cost from lots where request_id = 'd1000000-0000-0000-0000-000000000001'), 4::numeric,
  'unit cost = 120 / (1 x 30) = 4');
select is((select expires_on from lots where request_id = 'd1000000-0000-0000-0000-000000000001'), today_bkk() + 14,
  'expires_on = today + 14');
select is((select purchased_on from lots where request_id = 'd1000000-0000-0000-0000-000000000001'), today_bkk(),
  'purchased_on = today in Bangkok');
select is((select qty_delta from stock_movements m join lots l on l.id = m.lot_id
           where l.request_id = 'd1000000-0000-0000-0000-000000000001' and m.reason = 'purchase'), 30::numeric,
  'a purchase movement of +30 is written');
select is((select ticked from buy_list_items where id = 'c1000000-0000-0000-0000-000000000001'), true,
  'the buy list item is ticked automatically');
select is((select (purchase_unit_name, purchase_qty, purchase_factor, purchase_total_price)::text
           from lots where request_id = 'd1000000-0000-0000-0000-000000000001'), '(แผง,1.0000,30.0000,120.0000)',
  'purchase info is stored on the lot');

-- ===== number handling =====
select check_in('d1000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000002', 'ถุง', 1, 3, 100, null, 'g');
select is((select unit_cost from lots where request_id = 'd1000000-0000-0000-0000-000000000002'), 33.33333333::numeric,
  'unit cost is not rounded to baht');
select is((select expires_on from lots where request_id = 'd1000000-0000-0000-0000-000000000002'), null,
  'no days means no expiry date');

select check_in('d1000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-000000000003', 'ขวด', 0.5, 30, 0, 0, 'ml');
select is((select (qty_remaining, unit_cost)::text from lots where request_id = 'd1000000-0000-0000-0000-000000000003'), '(15.0000,0.00000000)',
  'a free item (price 0) and a fractional quantity (0.5 x 30) are accepted');
select is((select qty_available from ingredient_stock s join buy_list_items b on b.ingredient_id = s.ingredient_id
           where b.id = 'c1000000-0000-0000-0000-000000000003'), 15::numeric,
  'days = 0 expires today and the lot is still usable today');
select throws_ok(
  $$select check_in('d1000000-0000-0000-0000-0000000000f1', 'c1000000-0000-0000-0000-000000000002', 'ถุง', 1, 3, 100, -1, null)$$,
  'P0001', 'INVALID_DAYS', 'negative days are rejected');
select throws_ok(
  $$select check_in('d1000000-0000-0000-0000-0000000000f2', 'c1000000-0000-0000-0000-000000000002', 'ถุง', 1, 3, 100, 1.5, null)$$,
  '42883', null, 'fractional days do not match the integer parameter');

-- ===== second purchase, base unit lock =====
select lives_ok(
  $$select check_in('d1000000-0000-0000-0000-000000000004', 'c1000000-0000-0000-0000-000000000001', 'แผง', 1, 10, 50, 14, null)$$,
  'a second purchase may use another factor and needs no base unit');
select is((select sum(qty_remaining) from lots l join buy_list_items b on b.ingredient_id = l.ingredient_id
           where b.id = 'c1000000-0000-0000-0000-000000000001'), 40::numeric,
  'stock is 30 + 10');
select throws_ok(
  $$select check_in('d1000000-0000-0000-0000-0000000000f3', 'c1000000-0000-0000-0000-000000000001', 'แผง', 1, 30, 120, 14, 'g')$$,
  'P0001', 'UNIT_MISMATCH', 'a different base unit is rejected once locked');

-- ===== idempotency and the opening flag =====
select is(
  check_in('d1000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'แผง', 1, 30, 120, 14, 'egg'),
  (select id from lots where request_id = 'd1000000-0000-0000-0000-000000000001'),
  'the same request id returns the lot already made');
select is((select count(*)::int from lots l join buy_list_items b on b.ingredient_id = l.ingredient_id
           where b.id = 'c1000000-0000-0000-0000-000000000001'), 2,
  'a repeated request creates no second lot');
select check_in('d1000000-0000-0000-0000-000000000006', 'c1000000-0000-0000-0000-000000000006', 'กำ', 1, 1, 10, 2, 'g', null, true);
select is((select m.reason from stock_movements m join lots l on l.id = m.lot_id
           where l.request_id = 'd1000000-0000-0000-0000-000000000006'), 'opening',
  'the opening flag writes an opening movement');

-- ===== invalid input =====
select throws_ok(
  $$select check_in('d1000000-0000-0000-0000-0000000000f4', 'c1000000-0000-0000-0000-000000000002', 'ถุง', 0, 3, 100, null, null)$$,
  'P0001', 'INVALID_QTY', 'quantity 0 is rejected');
select throws_ok(
  $$select check_in('d1000000-0000-0000-0000-0000000000f5', 'c1000000-0000-0000-0000-000000000002', 'ถุง', 1, 0, 100, null, null)$$,
  'P0001', 'INVALID_QTY', 'factor 0 is rejected');
select throws_ok(
  $$select check_in('d1000000-0000-0000-0000-0000000000f6', 'c1000000-0000-0000-0000-000000000002', 'ถุง', 1, 3, -1, null, null)$$,
  'P0001', 'INVALID_QTY', 'a negative price is rejected');
select throws_ok(
  $$select check_in('d1000000-0000-0000-0000-0000000000f7', 'c1000000-0000-0000-0000-000000000004', 'ถุง', 1, 3, 100, null, 'g')$$,
  'P0001', 'NOT_FOUND', 'an archived item is not found');
select throws_ok(
  $$select check_in('d1000000-0000-0000-0000-0000000000f8', 'c1000000-0000-0000-0000-000000000005', 'ถุง', 1, 3, 100, null, 'g')$$,
  'P0001', 'NOT_FOUND', 'another owner''s item is not found');
select throws_ok(
  $$select check_in('d1000000-0000-0000-0000-0000000000f9', 'c1000000-0000-0000-0000-000000000007', '  ', 1, 3, 100, null, 'g')$$,
  'P0001', 'INVALID_DATA', 'a blank unit name is rejected');
select throws_ok(
  $$select check_in('d1000000-0000-0000-0000-0000000000fa', 'c1000000-0000-0000-0000-000000000007', 'ถุง', 1, 3, 100, null, null)$$,
  'P0001', 'INVALID_DATA', 'the first purchase must name a base unit');

-- ===== last purchase view (separate transaction times are simulated) =====
reset role;
update lots set created_at = created_at - interval '1 day' where request_id = 'd1000000-0000-0000-0000-000000000001';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-0000000000c1","role":"authenticated"}', true);
select is((select purchase_factor from ingredient_last_purchase p join buy_list_items b on b.ingredient_id = p.ingredient_id
           where b.id = 'c1000000-0000-0000-0000-000000000001'), 10::numeric,
  'the last purchase view returns the newest lot with purchase info');

-- ===== rename_item and archive_item =====
select rename_item('c1000000-0000-0000-0000-000000000001', '  ไข่ไก่เบอร์0 ');
select is((select (b.name, i.name)::text from buy_list_items b join ingredients i on i.id = b.ingredient_id
           where b.id = 'c1000000-0000-0000-0000-000000000001'), '(ไข่ไก่เบอร์0,ไข่ไก่เบอร์0)',
  'rename_item trims and renames the item and its ingredient together');
select throws_ok(
  $$select rename_item('c1000000-0000-0000-0000-000000000002', ' ไข่ไก่เบอร์0')$$,
  'P0001', 'DUPLICATE_NAME', 'renaming to a name already in use is rejected');
select throws_ok(
  $$select rename_item('c1000000-0000-0000-0000-000000000002', '   ')$$,
  'P0001', 'INVALID_NAME', 'renaming to a blank name is rejected');

insert into menus (id, name) values ('e1000000-0000-0000-0000-000000000001', 'เมนูทดสอบ');
insert into recipe_items (menu_id, ingredient_id, qty)
select 'e1000000-0000-0000-0000-000000000001', ingredient_id, 1
from buy_list_items where id = 'c1000000-0000-0000-0000-000000000002';
select throws_ok(
  $$select archive_item('c1000000-0000-0000-0000-000000000002')$$,
  'P0001', 'INGREDIENT_IN_RECIPE', 'archive_item is blocked while the ingredient is in a live recipe');

select archive_item('c1000000-0000-0000-0000-000000000003');
select is((select b.archived and i.archived from buy_list_items b join ingredients i on i.id = b.ingredient_id
           where b.id = 'c1000000-0000-0000-0000-000000000003'), true,
  'archive_item archives the item and its ingredient');

select * from finish();
rollback;
