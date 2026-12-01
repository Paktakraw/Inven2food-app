begin;
select plan(21);

-- Fixtures (privileged). Dates are relative to today_bkk().
insert into auth.users (id, instance_id, aud, role, email)
values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@test.local'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@test.local');

insert into ingredients (id, owner_id, name, base_unit, reorder_point, expiry_warn_days, archived) values
  ('11111111-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ไข่', 'piece', 20, 3, false),
  ('11111111-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'นม', 'ml', null, 3, false),
  ('11111111-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'แป้ง', 'g', 20, 3, false),
  ('11111111-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'น้ำตาล', 'g', 10, 3, false),
  ('11111111-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000001', 'เกลือ', 'g', null, 3, false),
  ('11111111-0000-0000-0000-000000000006', 'aaaaaaaa-0000-0000-0000-000000000001', 'ขิง', 'g', 10, 3, true),
  ('11111111-0000-0000-0000-000000000007', 'aaaaaaaa-0000-0000-0000-000000000001', 'หอม', 'g', 10, 3, false),
  ('11111111-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000002', 'พริก', 'g', 100, 3, false);

insert into lots (id, owner_id, ingredient_id, qty_remaining, unit_cost, expires_on) values
  -- eggs: +2d (8), +5d (7), expired -1d (50, must not count), zero lot +1d
  ('0a000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 8, 1, today_bkk() + 2),
  ('0a000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 7, 1, today_bkk() + 5),
  ('0a000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 50, 1, today_bkk() - 1),
  ('0a000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 0, 1, today_bkk() + 1),
  -- milk: no expiry, exactly today, exactly today + warn days
  ('0b000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000002', 5, 1, null),
  ('0b000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000002', 4, 1, today_bkk()),
  ('0b000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000002', 3, 1, today_bkk() + 3),
  -- flour: available == reorder point
  ('0c000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000003', 20, 1, null),
  -- salt: no reorder point
  ('0d000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000005', 1, 1, null),
  -- archived ginger: low stock but archived
  ('0e000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000006', 1, 1, null),
  -- onion: only an expired lot
  ('0f000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000007', 100, 1, today_bkk() - 3),
  -- B's chili
  ('1b000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', '11111111-0000-0000-0000-0000000000b1', 1, 1, today_bkk() + 1);

-- As owner A
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);
set local role authenticated;

-- alert_expiring
select ok(exists (select 1 from alert_expiring where lot_id = '0a000000-0000-0000-0000-000000000001'), 'expiring: +2 days (warn 3) is listed');
select is((select days_left from alert_expiring where lot_id = '0a000000-0000-0000-0000-000000000001'), 2, 'expiring: days_left is 2');
select ok(not exists (select 1 from alert_expiring where lot_id = '0a000000-0000-0000-0000-000000000002'), 'expiring: +5 days is not listed');
select ok(not exists (select 1 from alert_expiring where lot_id = '0a000000-0000-0000-0000-000000000003'), 'expiring: already expired is not listed');
select ok(not exists (select 1 from alert_expiring where lot_id = '0a000000-0000-0000-0000-000000000004'), 'expiring: zero-quantity lot is not listed');
select ok(not exists (select 1 from alert_expiring where lot_id = '0b000000-0000-0000-0000-000000000001'), 'expiring: lot with no expiry is not listed');
select is((select days_left from alert_expiring where lot_id = '0b000000-0000-0000-0000-000000000002'), 0, 'expiring: expiring today is listed with days_left 0');
select is((select days_left from alert_expiring where lot_id = '0b000000-0000-0000-0000-000000000003'), 3, 'expiring: exactly today + warn days is listed');
select is((select qty_remaining from alert_expiring where lot_id = '0a000000-0000-0000-0000-000000000001'), 8.0000::numeric, 'expiring: qty_remaining exposed');

-- alert_low_stock
select is((select qty_available from alert_low_stock where ingredient_id = '11111111-0000-0000-0000-000000000001'), 15.0000::numeric, 'low: eggs 15 < 20 listed, expired lot not counted');
select ok(not exists (select 1 from alert_low_stock where ingredient_id = '11111111-0000-0000-0000-000000000003'), 'low: available == reorder point is not listed');
select ok(not exists (select 1 from alert_low_stock where ingredient_id = '11111111-0000-0000-0000-000000000005'), 'low: null reorder point is not listed');
select ok(not exists (select 1 from alert_low_stock where ingredient_id = '11111111-0000-0000-0000-000000000006'), 'low: archived is not listed');
select is((select qty_available from alert_low_stock where ingredient_id = '11111111-0000-0000-0000-000000000004'), 0::numeric, 'low: ingredient with no lots is listed with 0');
select is((select qty_available from alert_low_stock where ingredient_id = '11111111-0000-0000-0000-000000000007'), 0::numeric, 'low: only-expired ingredient is listed with 0');
select is((select reorder_point from alert_low_stock where ingredient_id = '11111111-0000-0000-0000-000000000001'), 20.0000::numeric, 'low: reorder_point exposed');
select is((select count(*)::int from alert_low_stock), 3, 'low: owner sees exactly their 3 rows');

-- RLS: B sees only own rows
reset role;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from alert_expiring), 1, 'rls: B sees only own expiring row');
select is((select count(*)::int from alert_low_stock), 1, 'rls: B sees only own low-stock row');

-- anon has no access
reset role;
set local role anon;
select throws_ok('select * from alert_expiring', '42501', null, 'anon cannot read alert_expiring');
select throws_ok('select * from alert_low_stock', '42501', null, 'anon cannot read alert_low_stock');

select * from finish();
rollback;
