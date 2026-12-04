begin;
select plan(41);

-- Fixtures (privileged). Dates are relative to today_bkk().
insert into auth.users (id, instance_id, aud, role, email)
values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@test.local'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@test.local');

insert into ingredients (id, owner_id, name, base_unit) values
  ('11111111-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ไข่', 'piece'),
  ('11111111-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'นม', 'ml'),
  ('11111111-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'ผักชี', 'g'),
  ('11111111-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'หอม', 'g');

-- egg: A (+3d, cost 2), B (+7d, cost 3), C (no expiry, cost 1), D (expired -1d, cost 4)
insert into lots (id, owner_id, ingredient_id, qty_remaining, unit_cost, expires_on) values
  ('0a000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 10, 2, today_bkk() + 3),
  ('0b000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 10, 3, today_bkk() + 7),
  ('0c000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 10, 1, null),
  ('0d000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 5, 4, today_bkk() - 1),
-- milk: E (+3d, cost 2), F (+7d, cost 3)
  ('0e000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000002', 10, 2, today_bkk() + 3),
  ('0f000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000002', 10, 3, today_bkk() + 7);

insert into stock_movements (owner_id, lot_id, qty_delta, reason, unit_cost)
select owner_id, id, qty_remaining, 'opening', unit_cost from lots
where owner_id = 'aaaaaaaa-0000-0000-0000-000000000001';

-- 'cook' movements must point at a cooking record
insert into menus (id, owner_id, name) values
  ('22222222-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ไข่เจียว');
insert into cooking_logs (id, owner_id, menu_id, qty) values
  ('55555555-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000001', 1);

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);

-- ===== consume_fefo =====
-- consume_fefo is internal (not granted to API roles), so these calls run as the
-- privileged session with user A's JWT claims, the way the SECURITY DEFINER callers use it.
select is((select qty_available from ingredient_stock where ingredient_id = '11111111-0000-0000-0000-000000000001'),
  30::numeric, 'egg usable stock is 30 (expired lot D excluded)');

select is(consume_fefo('11111111-0000-0000-0000-000000000001', 14, 'cook', '55555555-0000-0000-0000-000000000001'), 32::numeric,
  'consume 14 costs 10x2 + 4x3 = 32');

select is((select string_agg(qty_remaining::int::text, ',' order by id) from lots
           where ingredient_id = '11111111-0000-0000-0000-000000000001'),
  '0,6,10,5', 'FEFO: A=0, B=6, C untouched, expired D untouched');

select is((select count(*)::int from lots l
           where l.qty_remaining <> coalesce((select sum(m.qty_delta) from stock_movements m where m.lot_id = l.id), 0)),
  0, 'invariant holds: qty_remaining = sum of movements (after first consume)');

select throws_ok(
  $$select consume_fefo('11111111-0000-0000-0000-000000000001', 31, 'cook', '55555555-0000-0000-0000-000000000001')$$,
  'P0001', 'INSUFFICIENT_STOCK', 'consuming more than usable stock is rejected');

select is((select string_agg(qty_remaining::int::text, ',' order by id) from lots
           where ingredient_id = '11111111-0000-0000-0000-000000000001'),
  '0,6,10,5', 'insufficient stock deducts nothing');

select is((select count(*)::int from lots l
           where l.qty_remaining <> coalesce((select sum(m.qty_delta) from stock_movements m where m.lot_id = l.id), 0)),
  0, 'invariant holds after rejected consume');

select is(consume_fefo('11111111-0000-0000-0000-000000000001', 16, 'cook', '55555555-0000-0000-0000-000000000001'), 28::numeric,
  'consume 16 reaches the no-expiry lot last: 6x3 + 10x1 = 28');

select is((select string_agg(qty_remaining::int::text, ',' order by id) from lots
           where ingredient_id = '11111111-0000-0000-0000-000000000001'),
  '0,0,0,5', 'all usable lots emptied, expired D still untouched');

select is((select count(*)::int from lots l
           where l.qty_remaining <> coalesce((select sum(m.qty_delta) from stock_movements m where m.lot_id = l.id), 0)),
  0, 'invariant holds after emptying usable lots');

select throws_ok(
  $$select consume_fefo('11111111-0000-0000-0000-000000000001', 0, 'cook')$$,
  'P0001', 'INVALID_QTY', 'qty 0 is rejected');
select throws_ok(
  $$select consume_fefo('11111111-0000-0000-0000-000000000001', -1, 'cook')$$,
  'P0001', 'INVALID_QTY', 'negative qty is rejected');

set local role authenticated;

-- ===== discard_lot =====
select lives_ok($$select discard_lot('0d000000-0000-0000-0000-000000000001')$$, 'discard expired lot D');
select is((select qty_remaining from lots where id = '0d000000-0000-0000-0000-000000000001'),
  0::numeric, 'D is zero after discard');
select is((select count(*)::int from stock_movements
           where lot_id = '0d000000-0000-0000-0000-000000000001' and reason = 'waste' and qty_delta = -5),
  1, 'discard writes one waste movement of -5');
select is((select count(*)::int from lots where id = '0d000000-0000-0000-0000-000000000001'),
  1, 'discarded lot is not deleted');
select throws_ok(
  $$select discard_lot('0d000000-0000-0000-0000-000000000001')$$,
  'P0001', 'INVALID_QTY', 'discarding an already empty lot is rejected');
select is((select count(*)::int from lots l
           where l.qty_remaining <> coalesce((select sum(m.qty_delta) from stock_movements m where m.lot_id = l.id), 0)),
  0, 'invariant holds after discard');

-- ===== ingredient_stock =====
select is((select qty_available from ingredient_stock where ingredient_id = '11111111-0000-0000-0000-000000000001'),
  0::numeric, 'ingredient whose lots are all empty shows 0');
select is((select qty_available from ingredient_stock where ingredient_id = '11111111-0000-0000-0000-000000000003'),
  0::numeric, 'ingredient with no lots at all shows 0 (row present)');

-- ===== adjust_stock =====
select lives_ok($$select adjust_stock('11111111-0000-0000-0000-000000000003', 2)$$,
  'adjust +2 on ingredient with no lots');
select is((select unit_cost from lots where ingredient_id = '11111111-0000-0000-0000-000000000003'),
  0::numeric, 'new lot cost is 0 when there is no usable stock to average');

select lives_ok($$select adjust_stock('11111111-0000-0000-0000-000000000002', 4)$$,
  'adjust +4 on milk');
select is((select unit_cost from lots
           where ingredient_id = '11111111-0000-0000-0000-000000000002' and qty_remaining = 4),
  2.5::numeric, 'new lot cost is the weighted average (10x2 + 10x3) / 20 = 2.5');
select is((select count(*)::int from stock_movements m join lots l on l.id = m.lot_id
           where l.ingredient_id = '11111111-0000-0000-0000-000000000002'
             and l.qty_remaining = 4 and m.reason = 'count_adjust' and m.qty_delta = 4),
  1, 'adjust + writes a count_adjust movement');

select lives_ok($$select adjust_stock('11111111-0000-0000-0000-000000000002', 1, 9)$$,
  'adjust +1 with explicit cost');
select is((select unit_cost from lots
           where ingredient_id = '11111111-0000-0000-0000-000000000002' and qty_remaining = 1),
  9::numeric, 'explicit unit cost is used');

select lives_ok($$select adjust_stock('11111111-0000-0000-0000-000000000002', -3)$$,
  'adjust -3 on milk');
select is((select string_agg(qty_remaining::int::text, ',' order by id) from lots
           where id in ('0e000000-0000-0000-0000-000000000001', '0f000000-0000-0000-0000-000000000001')),
  '7,10', 'adjust - consumes FEFO from E first');
select is((select count(*)::int from lots l
           where l.qty_remaining <> coalesce((select sum(m.qty_delta) from stock_movements m where m.lot_id = l.id), 0)),
  0, 'invariant holds after adjustments');

-- ===== add_opening_stock =====
select lives_ok(
  $$select add_opening_stock('11111111-0000-0000-0000-000000000004', 5, 1.5, today_bkk() + 10, 'fridge')$$,
  'add opening stock');
select is((select qty_remaining from lots where ingredient_id = '11111111-0000-0000-0000-000000000004'),
  5::numeric, 'opening lot has the given quantity');
select is((select unit_cost from lots where ingredient_id = '11111111-0000-0000-0000-000000000004'),
  1.5::numeric, 'opening lot has the given unit cost');
select is((select zone from lots where ingredient_id = '11111111-0000-0000-0000-000000000004'),
  'fridge', 'opening lot has the given zone');
select is((select count(*)::int from stock_movements m join lots l on l.id = m.lot_id
           where l.ingredient_id = '11111111-0000-0000-0000-000000000004' and m.reason = 'opening' and m.qty_delta = 5),
  1, 'opening writes one opening movement');
select throws_ok(
  $$select add_opening_stock('11111111-0000-0000-0000-000000000004', 5, 1.5, today_bkk() - 1, 'fridge')$$,
  'P0001', 'EXPIRY_IN_PAST', 'opening stock expiring in the past is rejected');

-- ===== ownership and grants =====
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok(
  $$select adjust_stock('11111111-0000-0000-0000-000000000002', -1)$$,
  'P0001', 'NOT_FOUND', 'another user cannot adjust my ingredient');
select throws_ok(
  $$select consume_fefo('11111111-0000-0000-0000-000000000002', 1, 'cook')$$,
  '42501', null, 'authenticated cannot execute the internal consume_fefo');
select throws_ok(
  $$select discard_lot('0e000000-0000-0000-0000-000000000001')$$,
  'P0001', 'NOT_FOUND', 'another user cannot discard my lot');
select is((select count(*)::int from ingredient_stock), 0, 'another user sees no ingredient_stock rows');

reset role;
set local role anon;
select throws_ok(
  $$select consume_fefo('11111111-0000-0000-0000-000000000002', 1, 'cook')$$,
  '42501', null, 'anon cannot execute consume_fefo');

select * from finish();
rollback;
