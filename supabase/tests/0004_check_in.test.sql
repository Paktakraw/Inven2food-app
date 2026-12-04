begin;
select plan(42);

insert into auth.users (id, instance_id, aud, role, email)
values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@test.local'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@test.local');

insert into ingredients (id, owner_id, name, base_unit, archived) values
  ('11111111-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ไข่', 'piece', false),
  ('11111111-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'นม', 'ml', false),
  ('11111111-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'หอม', 'g', true);

insert into purchase_units (id, owner_id, ingredient_id, name, factor) values
  ('33333333-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'ถาด', 30),
  ('33333333-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000002', 'กล่อง', 1000),
  ('33333333-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000003', 'ถุง', 500);

insert into shopping_items (id, owner_id, ingredient_id, planned_qty) values
  ('44444444-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 2),
  ('44444444-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000002', 1);
-- An ingredient has at most one planned row (0009). Rows 3 and 4 for the egg are added further down,
-- each after the previous egg row has been checked in.

-- user B owns an ingredient + unit of their own
insert into ingredients (id, owner_id, name, base_unit) values
  ('11111111-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000002', 'แป้ง', 'g');
insert into purchase_units (id, owner_id, ingredient_id, name, factor) values
  ('33333333-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000002', '11111111-0000-0000-0000-0000000000b1', 'ถุง', 1000);

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);
set local role authenticated;

-- ===== happy path =====
select is(check_in(jsonb_build_array(
  jsonb_build_object('shopping_item_id', '44444444-0000-0000-0000-000000000001',
    'ingredient_id', '11111111-0000-0000-0000-000000000001',
    'purchase_unit_id', '33333333-0000-0000-0000-000000000001',
    'qty', 2, 'total_price', 150, 'expires_on', (today_bkk() + 5)::text, 'zone', 'fridge'),
  jsonb_build_object('shopping_item_id', null,
    'ingredient_id', '11111111-0000-0000-0000-000000000001',
    'purchase_unit_id', '33333333-0000-0000-0000-000000000001',
    'qty', 1, 'total_price', 90, 'expires_on', (today_bkk() + 9)::text, 'zone', 'fridge'))),
  2, 'returns the number of lots created');

select is((select qty_remaining from lots where expires_on = today_bkk() + 5), 60::numeric, '2 trays x 30 = 60 base units');
select is((select unit_cost from lots where expires_on = today_bkk() + 5), 2.5::numeric, 'unit_cost 150 / 60 = 2.5');
select is((select zone from lots where expires_on = today_bkk() + 5), 'fridge', 'zone stored');
select is((select m.qty_delta from stock_movements m join lots l on l.id = m.lot_id
           where l.expires_on = today_bkk() + 5 and m.reason = 'purchase'), 60::numeric, 'purchase movement +60');
select is((select status from shopping_items where id = '44444444-0000-0000-0000-000000000001'),
  'checked_in', 'shopping item checked_in');
select is((select count(*)::int from lots where ingredient_id = '11111111-0000-0000-0000-000000000001'),
  2, 'second row with another expiry is a separate lot');
select is((select qty_remaining from lots where expires_on = today_bkk() + 9), 30::numeric, 'second lot 30');
select is((select count(*)::int from lots l
           where l.qty_remaining <> coalesce((select sum(m.qty_delta) from stock_movements m where m.lot_id = l.id), 0)),
  0, 'invariant: qty_remaining = sum of movements');

-- unrounded cost: 100 / 3 stored at column precision
select check_in('[{"ingredient_id":"11111111-0000-0000-0000-000000000002","purchase_unit_id":"33333333-0000-0000-0000-000000000002","qty":3,"total_price":100,"expires_on":null,"zone":"dry"}]'::jsonb);
select is((select unit_cost from lots where ingredient_id = '11111111-0000-0000-0000-000000000002'),
  round(100::numeric / 3000, 8), 'unit_cost is not rounded beyond the column (100/3000)');
select is((select m.unit_cost from stock_movements m join lots l on l.id = m.lot_id
           where l.ingredient_id = '11111111-0000-0000-0000-000000000002'),
  (select unit_cost from lots where ingredient_id = '11111111-0000-0000-0000-000000000002'), 'movement cost equals lot cost');
select is((select expires_on from lots where ingredient_id = '11111111-0000-0000-0000-000000000002'), null, 'null expiry allowed');

select lives_ok($$select check_in(jsonb_build_array(jsonb_build_object(
  'ingredient_id', '11111111-0000-0000-0000-000000000001', 'purchase_unit_id', '33333333-0000-0000-0000-000000000001',
  'qty', 1, 'total_price', 0, 'expires_on', today_bkk()::text, 'zone', 'dry')))$$, 'expiry today is allowed (price 0 allowed)');

-- ===== errors =====
select throws_ok($$select check_in('[{"ingredient_id":"11111111-0000-0000-0000-000000000001","purchase_unit_id":"33333333-0000-0000-0000-000000000001","qty":0,"total_price":10,"zone":"dry"}]'::jsonb)$$,
  'P0001', 'INVALID_QTY', 'qty 0 rejected');
select throws_ok($$select check_in('[{"ingredient_id":"11111111-0000-0000-0000-000000000001","purchase_unit_id":"33333333-0000-0000-0000-000000000001","qty":-1,"total_price":10,"zone":"dry"}]'::jsonb)$$,
  'P0001', 'INVALID_QTY', 'negative qty rejected');
select throws_ok($$select check_in('[{"ingredient_id":"11111111-0000-0000-0000-000000000001","purchase_unit_id":"33333333-0000-0000-0000-000000000001","qty":1,"total_price":-5,"zone":"dry"}]'::jsonb)$$,
  'P0001', 'INVALID_QTY', 'negative price rejected');
select throws_ok($$select check_in('[{"ingredient_id":"11111111-0000-0000-0000-000000000001","purchase_unit_id":"33333333-0000-0000-0000-000000000001","qty":1,"zone":"dry"}]'::jsonb)$$,
  'P0001', 'INVALID_QTY', 'missing price rejected');
select throws_ok($$select check_in('[{"ingredient_id":"11111111-0000-0000-0000-000000000001","purchase_unit_id":"33333333-0000-0000-0000-000000000002","qty":1,"total_price":10,"zone":"dry"}]'::jsonb)$$,
  'P0001', 'UNIT_MISMATCH', 'unit of another ingredient rejected');
select throws_ok(format($f$select check_in('[{"ingredient_id":"11111111-0000-0000-0000-000000000001","purchase_unit_id":"33333333-0000-0000-0000-000000000001","qty":1,"total_price":10,"expires_on":"%s","zone":"dry"}]'::jsonb)$f$, today_bkk() - 1),
  'P0001', 'EXPIRY_IN_PAST', 'past expiry rejected');
select throws_ok($$select check_in('[{"ingredient_id":"11111111-0000-0000-0000-000000000003","purchase_unit_id":"33333333-0000-0000-0000-000000000003","qty":1,"total_price":10,"zone":"dry"}]'::jsonb)$$,
  'P0001', 'NOT_FOUND', 'archived ingredient rejected');
select throws_ok($$select check_in('[]'::jsonb)$$, 'P0001', 'NOT_FOUND', 'empty batch rejected');
select throws_ok($$select check_in('{"a":1}'::jsonb)$$, 'P0001', 'NOT_FOUND', 'non-array rejected');
select throws_ok($$select check_in('[{"shopping_item_id":"44444444-0000-0000-0000-000000000002","ingredient_id":"11111111-0000-0000-0000-000000000001","purchase_unit_id":"33333333-0000-0000-0000-000000000001","qty":1,"total_price":10,"zone":"dry"}]'::jsonb)$$,
  'P0001', 'NOT_FOUND', 'shopping item of another ingredient rejected');

-- all-or-nothing: valid first row + invalid second row
select throws_ok($$select check_in('[
  {"shopping_item_id":"44444444-0000-0000-0000-000000000002","ingredient_id":"11111111-0000-0000-0000-000000000002","purchase_unit_id":"33333333-0000-0000-0000-000000000002","qty":5,"total_price":50,"zone":"dry"},
  {"ingredient_id":"11111111-0000-0000-0000-000000000001","purchase_unit_id":"33333333-0000-0000-0000-000000000001","qty":0,"total_price":10,"zone":"dry"}]'::jsonb)$$,
  'P0001', 'INVALID_QTY', 'bad second row rejects the batch');
select is((select count(*)::int from lots where qty_remaining = 5000), 0, 'no lot from the valid first row');
select is((select status from shopping_items where id = '44444444-0000-0000-0000-000000000002'), 'planned',
  'shopping item status unchanged after failed batch');

-- ===== double check-in guard =====
select is((select count(*)::int from lots where ingredient_id = '11111111-0000-0000-0000-000000000001'), 3, 'baseline egg lots before guard tests');
select throws_ok($$select check_in('[{"shopping_item_id":"44444444-0000-0000-0000-000000000001","ingredient_id":"11111111-0000-0000-0000-000000000001","purchase_unit_id":"33333333-0000-0000-0000-000000000001","qty":2,"total_price":150,"zone":"dry"}]'::jsonb)$$,
  'P0001', 'ALREADY_CHECKED_IN', 'already checked-in item rejected');
select is((select count(*)::int from lots where ingredient_id = '11111111-0000-0000-0000-000000000001'), 3, 'no new lot after rejected re-check-in');
select is((select count(*)::int from stock_movements m join lots l on l.id = m.lot_id where l.ingredient_id = '11111111-0000-0000-0000-000000000001'), 3, 'no new movement after rejected re-check-in');
select is((select qty_remaining from lots where expires_on = today_bkk() + 5), 60::numeric, 'existing lot qty unchanged');

insert into shopping_items (id, owner_id, ingredient_id, planned_qty) values
  ('44444444-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 1);
select lives_ok($$select check_in('[{"shopping_item_id":"44444444-0000-0000-0000-000000000003","ingredient_id":"11111111-0000-0000-0000-000000000001","purchase_unit_id":"33333333-0000-0000-0000-000000000001","qty":1,"total_price":30,"zone":"dry"}]'::jsonb)$$, 'first sequential check-in succeeds');
select throws_ok($$select check_in('[{"shopping_item_id":"44444444-0000-0000-0000-000000000003","ingredient_id":"11111111-0000-0000-0000-000000000001","purchase_unit_id":"33333333-0000-0000-0000-000000000001","qty":1,"total_price":30,"zone":"dry"}]'::jsonb)$$,
  'P0001', 'ALREADY_CHECKED_IN', 'second sequential check-in rejected');
select is((select sum(qty_remaining) from lots where ingredient_id = '11111111-0000-0000-0000-000000000001'), 60::numeric + 30 + 30 + 30, 'stock not doubled (60+30+30 today lot+30 new)');

insert into shopping_items (id, owner_id, ingredient_id, planned_qty) values
  ('44444444-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 1);

select throws_ok($$select check_in('[
  {"shopping_item_id":"44444444-0000-0000-0000-000000000004","ingredient_id":"11111111-0000-0000-0000-000000000001","purchase_unit_id":"33333333-0000-0000-0000-000000000001","qty":1,"total_price":30,"zone":"dry"},
  {"shopping_item_id":"44444444-0000-0000-0000-000000000004","ingredient_id":"11111111-0000-0000-0000-000000000001","purchase_unit_id":"33333333-0000-0000-0000-000000000001","qty":1,"total_price":30,"zone":"dry"}]'::jsonb)$$,
  'P0001', 'ALREADY_CHECKED_IN', 'same shopping item twice in one batch rejected');
select is((select count(*)::int from lots where ingredient_id = '11111111-0000-0000-0000-000000000001'), 4, 'batch rolled back: no lots added');
select is((select status from shopping_items where id = '44444444-0000-0000-0000-000000000004'), 'planned', 'item still planned after rolled-back batch');

-- ===== another user =====
reset role;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);
set local role authenticated;
select throws_ok($$select check_in('[{"ingredient_id":"11111111-0000-0000-0000-000000000001","purchase_unit_id":"33333333-0000-0000-0000-000000000001","qty":1,"total_price":10,"zone":"dry"}]'::jsonb)$$,
  'P0001', 'NOT_FOUND', 'user B cannot check in A ingredient');
select throws_ok($$select check_in('[{"ingredient_id":"11111111-0000-0000-0000-0000000000b1","purchase_unit_id":"33333333-0000-0000-0000-000000000001","qty":1,"total_price":10,"zone":"dry"}]'::jsonb)$$,
  'P0001', 'NOT_FOUND', 'user B with own ingredient and A unit: NOT_FOUND');
select throws_ok($$select check_in('[{"shopping_item_id":"44444444-0000-0000-0000-000000000004","ingredient_id":"11111111-0000-0000-0000-0000000000b1","purchase_unit_id":"33333333-0000-0000-0000-0000000000b1","qty":1,"total_price":10,"zone":"dry"}]'::jsonb)$$,
  'P0001', 'NOT_FOUND', 'user B with A shopping item: NOT_FOUND');
reset role;
select is((select status from shopping_items where id = '44444444-0000-0000-0000-000000000004'), 'planned', 'A item still planned after B attempt');
set local role authenticated;

-- ===== anon =====
reset role;
set local role anon;
select throws_ok($$select check_in('[]'::jsonb)$$, '42501', null, 'anon cannot execute check_in');

select * from finish();
rollback;
