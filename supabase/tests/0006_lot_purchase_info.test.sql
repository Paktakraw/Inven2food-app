begin;
select plan(23);

insert into auth.users (id, instance_id, aud, role, email)
values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@test.local'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@test.local');

insert into ingredients (id, owner_id, name, base_unit, archived) values
  ('11111111-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ไข่', 'piece', false),
  ('11111111-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'นม', 'ml', false);

insert into purchase_units (id, owner_id, ingredient_id, name, factor) values
  ('33333333-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'โหล', 12),
  ('33333333-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'ถาด', 30),
  ('33333333-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'แผง', 10),
  ('33333333-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000002', 'กล่อง', 1000);

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);
set local role authenticated;

-- ===== check_in stores the purchase info =====
select check_in('[{"ingredient_id":"11111111-0000-0000-0000-000000000001","purchase_unit_id":"33333333-0000-0000-0000-000000000001","qty":2,"total_price":50,"zone":"fridge"}]'::jsonb);
select is((select purchase_unit_id from lots where purchase_total_price = 50),
  '33333333-0000-0000-0000-000000000001'::uuid, 'lot stores the purchase unit');
select is((select purchase_qty from lots where purchase_total_price = 50), 2::numeric, 'lot stores the purchase quantity as entered');
select is((select purchase_total_price from lots where purchase_unit_id = '33333333-0000-0000-0000-000000000001'), 50::numeric, 'lot stores the total price as entered');
select is((select unit_cost from lots where purchase_total_price = 50), round(50::numeric / 24, 8), 'unit_cost unchanged: 50 / 24');
select is((select qty_remaining from lots where purchase_total_price = 50), 24::numeric, 'base quantity 2 x 12 = 24');

-- ===== view =====
select is((select count(*)::int from ingredient_last_purchase
           where ingredient_id = '11111111-0000-0000-0000-000000000001'), 1, 'view has one row for eggs in dozens');
select is((select purchase_qty from ingredient_last_purchase), 2::numeric, 'view returns the block quantity 2');
select is((select purchase_total_price from ingredient_last_purchase), 50::numeric, 'view returns the block price 50');

-- a later purchase of 1 dozen at 30
select check_in('[{"ingredient_id":"11111111-0000-0000-0000-000000000001","purchase_unit_id":"33333333-0000-0000-0000-000000000001","qty":1,"total_price":30,"zone":"fridge"}]'::jsonb);
-- both lots share one transaction timestamp: make the older one clearly older
reset role;
update lots set purchased_on = today_bkk() - 3 where purchase_total_price = 50;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select is((select purchase_qty from ingredient_last_purchase where purchase_unit_id = '33333333-0000-0000-0000-000000000001'),
  1::numeric, 'view returns the latest purchase quantity 1');
select is((select purchase_total_price from ingredient_last_purchase where purchase_unit_id = '33333333-0000-0000-0000-000000000001'),
  30::numeric, 'view returns the latest purchase price 30');
select is((select count(*)::int from ingredient_last_purchase where purchase_unit_id = '33333333-0000-0000-0000-000000000001'),
  1, 'one row per ingredient and purchase unit');

-- same ingredient, other unit: its own row
select check_in('[{"ingredient_id":"11111111-0000-0000-0000-000000000001","purchase_unit_id":"33333333-0000-0000-0000-000000000002","qty":1,"total_price":40,"zone":"fridge"}]'::jsonb);
select is((select purchase_total_price from ingredient_last_purchase where purchase_unit_id = '33333333-0000-0000-0000-000000000002'),
  40::numeric, 'another purchase unit appears as its own row');
select is((select count(*)::int from ingredient_last_purchase where ingredient_id = '11111111-0000-0000-0000-000000000001'),
  2, 'two rows for eggs (one per unit)');

-- opening stock has no purchase info and is not in the view
select add_opening_stock('11111111-0000-0000-0000-000000000002', 100, 0.5, null, 'dry');
select is((select purchase_unit_id from lots where ingredient_id = '11111111-0000-0000-0000-000000000002'), null,
  'opening stock lot has no purchase unit');
select is((select count(*)::int from ingredient_last_purchase where ingredient_id = '11111111-0000-0000-0000-000000000002'),
  0, 'opening stock lot is not in the view');

-- all-or-nothing batch still holds
select throws_ok($$select check_in('[
  {"ingredient_id":"11111111-0000-0000-0000-000000000002","purchase_unit_id":"33333333-0000-0000-0000-000000000004","qty":5,"total_price":50,"zone":"dry"},
  {"ingredient_id":"11111111-0000-0000-0000-000000000001","purchase_unit_id":"33333333-0000-0000-0000-000000000001","qty":0,"total_price":10,"zone":"dry"}]'::jsonb)$$,
  'P0001', 'INVALID_QTY', 'bad second row rejects the batch');
select is((select count(*)::int from lots), 4, 'no lot added by the failed batch');

select is((select count(*)::int from lots l
           where l.qty_remaining <> coalesce((select sum(m.qty_delta) from stock_movements m where m.lot_id = l.id), 0)),
  0, 'invariant: qty_remaining = sum of movements');

-- ===== constraints (superuser) =====
reset role;
select throws_ok($$insert into lots (owner_id, ingredient_id, qty_remaining, unit_cost, purchase_qty)
  values ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 1, 1, 2)$$,
  '23514', null, 'partially filled purchase columns rejected');
select throws_ok($$delete from purchase_units where id = '33333333-0000-0000-0000-000000000001'$$,
  '23503', null, 'cannot delete a purchase unit referenced by lots');
select lives_ok($$delete from purchase_units where id = '33333333-0000-0000-0000-000000000003'$$,
  'unreferenced purchase unit can be deleted');

-- ===== another user / anon =====
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from ingredient_last_purchase), 0, 'user B sees none of A rows');
reset role;
set local role anon;
select throws_ok($$select * from ingredient_last_purchase$$, '42501', null, 'anon cannot read the view');

select * from finish();
rollback;
