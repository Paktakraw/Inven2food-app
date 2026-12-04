begin;
select plan(57);

-- Fixtures (privileged). Dates are relative to today_bkk().
insert into auth.users (id, instance_id, aud, role, email)
values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@test.local'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@test.local');

insert into ingredients (id, owner_id, name, base_unit, archived) values
  ('11111111-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ไข่', 'piece', false),
  ('11111111-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'หมู', 'g', false),
  ('11111111-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'ข้าว', 'g', false),
  ('11111111-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'ผักชี', 'g', false),
  ('11111111-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000001', 'หอม', 'g', false),
  ('11111111-0000-0000-0000-000000000006', 'aaaaaaaa-0000-0000-0000-000000000001', 'ขิง', 'g', true),
  ('11111111-0000-0000-0000-000000000007', 'aaaaaaaa-0000-0000-0000-000000000001', 'เกลือ', 'piece', false),
  ('11111111-0000-0000-0000-000000000008', 'aaaaaaaa-0000-0000-0000-000000000001', 'น้ำมัน', 'g', false),
  ('11111111-0000-0000-0000-000000000009', 'aaaaaaaa-0000-0000-0000-000000000001', 'ซอส', 'g', false);

-- egg: A (+3d, cost 2), B (+7d, cost 3), C (no expiry, cost 1), D (expired -1d, cost 4)
insert into lots (id, owner_id, ingredient_id, qty_remaining, unit_cost, expires_on) values
  ('0a000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 10, 2, today_bkk() + 3),
  ('0b000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 10, 3, today_bkk() + 7),
  ('0c000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 10, 1, null),
  ('0d000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 5, 4, today_bkk() - 1),
-- pork: one lot of 500 g at 0.05 per g
  ('1a000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000002', 500, 0.05, today_bkk() + 5),
-- rice: X (+2d), Y (+5d), Z (+9d), 10 each
  ('2a000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000003', 10, 1, today_bkk() + 2),
  ('2b000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000003', 10, 1, today_bkk() + 5),
  ('2c000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000003', 10, 1, today_bkk() + 9),
-- onion: only an expired lot
  ('3a000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000005', 10, 1, today_bkk() - 2),
-- salt: single lot of 2 pieces
  ('4a000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000007', 2, 1, today_bkk() + 5),
-- rounding boundary: 3 plates of (100 g, yield 85) deduct round(352.94117..., 4) = 352.9412
  ('5a000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000008', 352.9412, 1, today_bkk() + 5),
  ('5b000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000009', 352.9411, 1, today_bkk() + 5);

insert into stock_movements (owner_id, lot_id, qty_delta, reason, unit_cost)
select owner_id, id, qty_remaining, 'opening', unit_cost from lots
where owner_id = 'aaaaaaaa-0000-0000-0000-000000000001';

insert into menus (id, owner_id, name, archived) values
  ('22222222-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ไข่เจียว', false),
  ('22222222-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'หมูทอด', false),
  ('22222222-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'ข้าวสวย', false),
  ('22222222-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'ผักชีลวก', false),
  ('22222222-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000001', 'หอมเจียว', false),
  ('22222222-0000-0000-0000-000000000006', 'aaaaaaaa-0000-0000-0000-000000000001', 'น้ำขิง', false),
  ('22222222-0000-0000-0000-000000000007', 'aaaaaaaa-0000-0000-0000-000000000001', 'เกลือคั่ว', false),
  ('22222222-0000-0000-0000-000000000008', 'aaaaaaaa-0000-0000-0000-000000000001', 'ยังไม่มีสูตร', false),
  ('22222222-0000-0000-0000-000000000009', 'aaaaaaaa-0000-0000-0000-000000000001', 'เลิกขายแล้ว', true),
  ('22222222-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'ผัดน้ำมัน', false),
  ('22222222-0000-0000-0000-00000000000b', 'aaaaaaaa-0000-0000-0000-000000000001', 'ผัดซอส', false);

insert into recipe_items (owner_id, menu_id, ingredient_id, qty, yield_pct) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 2, 100),
  ('aaaaaaaa-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000002', 100, 85),
  ('aaaaaaaa-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000003', '11111111-0000-0000-0000-000000000003', 1, 100),
  ('aaaaaaaa-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000004', '11111111-0000-0000-0000-000000000004', 5, 100),
  ('aaaaaaaa-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000005', '11111111-0000-0000-0000-000000000005', 5, 100),
  ('aaaaaaaa-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000006', '11111111-0000-0000-0000-000000000006', 5, 100),
  ('aaaaaaaa-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000007', '11111111-0000-0000-0000-000000000007', 2, 100),
  ('aaaaaaaa-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000009', '11111111-0000-0000-0000-000000000001', 1, 100),
  ('aaaaaaaa-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000a', '11111111-0000-0000-0000-000000000008', 100, 85),
  ('aaaaaaaa-0000-0000-0000-000000000001', '22222222-0000-0000-0000-00000000000b', '11111111-0000-0000-0000-000000000009', 100, 85);

-- helper: returns the DETAIL of the error a record_cooking call raises (runs as the caller)
create function pg_temp.cook_detail(p_menu uuid, p_qty numeric) returns text
language plpgsql as $$
declare v_detail text;
begin
  perform record_cooking(p_menu, p_qty);
  return 'no error';
exception when others then
  get stacked diagnostics v_detail = pg_exception_detail;
  return v_detail;
end
$$;

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);
set local role authenticated;

-- ===== menu_availability / menu_shortage (initial state) =====
select is((select plates_possible from menu_availability where menu_id = '22222222-0000-0000-0000-000000000001'),
  15, 'egg omelette: 30 usable eggs / 2 = 15 plates (expired lot D not counted)');
select is((select count(*)::int from menu_availability where menu_id = '22222222-0000-0000-0000-000000000008'),
  0, 'menu without a recipe is not in the view');
select is((select plates_possible from menu_availability where menu_id = '22222222-0000-0000-0000-000000000002'),
  4, 'pork: floor(500 / 117.6470...) = 4 plates');
select is((select plates_possible from menu_availability where menu_id = '22222222-0000-0000-0000-000000000004'),
  0, 'ingredient with no lots at all: 0 plates');
select is((select plates_possible from menu_availability where menu_id = '22222222-0000-0000-0000-000000000005'),
  0, 'ingredient whose lots are all expired: 0 plates');

-- boundary: unrounded 352.9412 / 117.647058... = 2.99999..., but the rounded deduction for 3 plates is exactly 352.9412
select is((select plates_possible from menu_availability where menu_id = '22222222-0000-0000-0000-00000000000a'),
  3, 'boundary: availability uses the same rounding as record_cooking (3 plates fit 352.9412 g)');
select is((select plates_possible from menu_availability where menu_id = '22222222-0000-0000-0000-00000000000b'),
  2, 'boundary: one 0.0001 g less gives 2 plates');
select lives_ok(
  $$select record_cooking('22222222-0000-0000-0000-00000000000a', (select plates_possible from menu_availability where menu_id = '22222222-0000-0000-0000-00000000000a'))$$,
  'record_cooking(plates_possible) succeeds at the boundary');
select is((select qty_remaining from lots where id = '5a000000-0000-0000-0000-000000000001'),
  0::numeric, 'boundary lot is used up exactly');
select lives_ok(
  $$select record_cooking('22222222-0000-0000-0000-00000000000b', (select plates_possible from menu_availability where menu_id = '22222222-0000-0000-0000-00000000000b'))$$,
  'record_cooking(plates_possible) succeeds just under the boundary');
select throws_ok(
  $$select record_cooking('22222222-0000-0000-0000-00000000000b', 1)$$,
  'P0001', 'INSUFFICIENT_STOCK', 'one more plate is rejected');

select results_eq(
  $$select ingredient_id, short_qty from menu_shortage('22222222-0000-0000-0000-000000000001', 100)$$,
  $$values ('11111111-0000-0000-0000-000000000001'::uuid, 170::numeric)$$,
  'shortage for 100 omelettes: only eggs, short 170 (need 200, have 30)');
select is((select count(*)::int from menu_shortage('22222222-0000-0000-0000-000000000001', 15)),
  0, 'shortage for 15 omelettes is empty');

-- ===== record_cooking: egg omelette =====
select isnt(record_cooking('22222222-0000-0000-0000-000000000001', 7, 'ทดลอง'), null, 'cook 7 omelettes returns a record id');
select is((select total_cost from cooking_logs where menu_id = '22222222-0000-0000-0000-000000000001'),
  32::numeric, 'total cost of 7 omelettes (14 eggs) = 10x2 + 4x3 = 32');
select is((select status from cooking_logs where menu_id = '22222222-0000-0000-0000-000000000001'),
  'done', 'record status is done');
select is((select note from cooking_logs where menu_id = '22222222-0000-0000-0000-000000000001'),
  'ทดลอง', 'note is stored');
select is((select string_agg(qty_remaining::int::text, ',' order by id) from lots
           where ingredient_id = '11111111-0000-0000-0000-000000000001'),
  '0,6,10,5', 'FEFO: A=0, B=6, C untouched, expired D untouched');
select is((select count(*)::int from stock_movements m join cooking_logs c on c.id = m.cooking_log_id
           where c.menu_id = '22222222-0000-0000-0000-000000000001' and m.reason = 'cook'),
  2, 'two cook movements linked to the record (lots A and B)');

-- insufficient: nothing is deducted, no new record, detail lists the shortage
select throws_ok(
  $$select record_cooking('22222222-0000-0000-0000-000000000001', 100)$$,
  'P0001', 'INSUFFICIENT_STOCK', 'cooking 100 omelettes is rejected');
select is((select count(*)::int from cooking_logs where menu_id = '22222222-0000-0000-0000-000000000001'),
  1, 'rejected cooking adds no record');
select is((select string_agg(qty_remaining::int::text, ',' order by id) from lots
           where ingredient_id = '11111111-0000-0000-0000-000000000001'),
  '0,6,10,5', 'rejected cooking leaves stock unchanged');
select is(pg_temp.cook_detail('22222222-0000-0000-0000-000000000001', 100)::jsonb,
  jsonb_build_array(jsonb_build_object('ingredient_id', '11111111-0000-0000-0000-000000000001', 'short_qty', 184)),
  'INSUFFICIENT_STOCK detail is JSON: egg short 184 (need 200, have 16)');

-- ===== yield =====
select isnt(record_cooking('22222222-0000-0000-0000-000000000002', 1), null, 'cook 1 pork plate');
select is((select -sum(m.qty_delta) from stock_movements m join cooking_logs c on c.id = m.cooking_log_id
           where c.menu_id = '22222222-0000-0000-0000-000000000002'),
  117.6471::numeric, 'yield 85%: deducts round(100/0.85, 4) = 117.6471 g');
select is((select total_cost from cooking_logs where menu_id = '22222222-0000-0000-0000-000000000002'),
  117.6471 * 0.05, 'cost = deducted qty x unit_cost (includes waste)');

-- ===== Review Focus 2: cancel across 3 lots, middle lot expires meanwhile =====
select isnt(record_cooking('22222222-0000-0000-0000-000000000003', 25), null, 'cook 25 rice plates across 3 lots');
select is((select string_agg(qty_remaining::int::text, ',' order by id) from lots
           where ingredient_id = '11111111-0000-0000-0000-000000000003'),
  '0,0,5', 'rice: X=0, Y=0, Z=5');

reset role;
update lots set expires_on = today_bkk() - 1 where id = '2b000000-0000-0000-0000-000000000001';
set local role authenticated;

select lives_ok(
  $$select cancel_cooking((select id from cooking_logs where menu_id = '22222222-0000-0000-0000-000000000003'))$$,
  'cancel the rice record');
select is((select string_agg(qty_remaining::int::text, ',' order by id) from lots
           where ingredient_id = '11111111-0000-0000-0000-000000000003'),
  '10,10,10', 'every lot is back to its original quantity (including the now-expired middle lot)');
select is((select count(*)::int from stock_movements m join cooking_logs c on c.id = m.cooking_log_id
           where c.menu_id = '22222222-0000-0000-0000-000000000003' and m.reason = 'cook_reversal'),
  3, 'three cook_reversal movements written');
select is((select count(*)::int from lots l
           where l.qty_remaining <> coalesce((select sum(m.qty_delta) from stock_movements m where m.lot_id = l.id), 0)),
  0, 'invariant: qty_remaining = sum of movements for every lot');
select is((select status from cooking_logs where menu_id = '22222222-0000-0000-0000-000000000003'),
  'cancelled', 'record status is cancelled');
select throws_ok(
  $$select cancel_cooking((select id from cooking_logs where menu_id = '22222222-0000-0000-0000-000000000003'))$$,
  'P0001', 'ALREADY_CANCELLED', 'cancelling twice is rejected');
select is((select string_agg(qty_remaining::int::text, ',' order by id) from lots
           where ingredient_id = '11111111-0000-0000-0000-000000000003'),
  '10,10,10', 'second cancel changes nothing');

-- ===== Review Focus 1: last stock, two consecutive attempts =====
select isnt(record_cooking('22222222-0000-0000-0000-000000000007', 1), null, 'first cook takes 2 of 2 salt');
select throws_ok(
  $$select record_cooking('22222222-0000-0000-0000-000000000007', 1)$$,
  'P0001', 'INSUFFICIENT_STOCK', 'second cook on the same last stock is rejected');
select is((select qty_remaining from lots where id = '4a000000-0000-0000-0000-000000000001'),
  0::numeric, 'salt lot is 0, never negative');
select is((select count(*)::int from cooking_logs where menu_id = '22222222-0000-0000-0000-000000000007'),
  1, 'only one salt record exists');
reset role;
select throws_ok(
  $$update lots set qty_remaining = -1 where id = '4a000000-0000-0000-0000-000000000001'$$,
  '23514', null, 'check constraint blocks negative lot quantity (last line of defence)');
set local role authenticated;

-- ===== Review Focus 3: validation =====
select throws_ok($$select record_cooking('22222222-0000-0000-0000-000000000006', 1)$$,
  'P0001', 'NOT_FOUND', 'archived ingredient in the recipe: NOT_FOUND');
select throws_ok($$select record_cooking('22222222-0000-0000-0000-000000000009', 1)$$,
  'P0001', 'NOT_FOUND', 'archived menu: NOT_FOUND');
select throws_ok($$select record_cooking('22222222-0000-0000-0000-000000000008', 1)$$,
  'P0001', 'RECIPE_EMPTY', 'menu without recipe items: RECIPE_EMPTY');
select throws_ok($$select record_cooking('22222222-0000-0000-0000-000000000001', 0)$$,
  'P0001', 'INVALID_QTY', 'qty 0: INVALID_QTY');
select throws_ok($$select record_cooking('22222222-0000-0000-0000-000000000001', -1)$$,
  'P0001', 'INVALID_QTY', 'negative qty: INVALID_QTY');
select throws_ok($$select record_cooking('22222222-0000-0000-0000-000000000004', 1)$$,
  'P0001', 'INSUFFICIENT_STOCK', 'ingredient with no lots: INSUFFICIENT_STOCK');

-- ===== ownership and grants =====
-- capture A's real record id before switching user (B cannot see it under RLS)
reset role;
create temp table a_log as select id from cooking_logs where menu_id = '22222222-0000-0000-0000-000000000001';
grant select on a_log to authenticated;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok($$select record_cooking('22222222-0000-0000-0000-000000000001', 1)$$,
  'P0001', 'NOT_FOUND', 'another user cannot cook my menu');
select throws_ok(
  format($$select cancel_cooking(%L)$$, (select id from pg_temp.a_log)),
  'P0001', 'NOT_FOUND', 'another user cannot cancel my record (real id)');
select throws_ok($$select * from menu_shortage('22222222-0000-0000-0000-000000000001', 1)$$,
  'P0001', 'NOT_FOUND', 'another user cannot query shortage of my menu');
select is((select count(*)::int from menu_availability), 0, 'another user sees no availability rows');

reset role;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is((select count(*)::int from cooking_logs where status = 'done' and menu_id = '22222222-0000-0000-0000-000000000001'), 1,
  'my record is still done after the other user attempt');
select is((select string_agg(qty_remaining::int::text, ',' order by id) from lots
           where ingredient_id = '11111111-0000-0000-0000-000000000001'),
  '0,6,10,5', 'my egg lots are unchanged after the other user attempt');
select throws_ok($$select cancel_cooking(null)$$, 'P0001', 'NOT_FOUND', 'cancel_cooking(null) is NOT_FOUND');
set local role anon;
select throws_ok($$select record_cooking('22222222-0000-0000-0000-000000000001', 1)$$,
  '42501', null, 'anon cannot execute record_cooking');
select throws_ok($$select cancel_cooking('55555555-0000-0000-0000-000000000001')$$,
  '42501', null, 'anon cannot execute cancel_cooking');
select throws_ok($$select * from menu_shortage('22222222-0000-0000-0000-000000000001', 1)$$,
  '42501', null, 'anon cannot execute menu_shortage');
select throws_ok($$select * from menu_availability$$,
  '42501', null, 'anon cannot read menu_availability');

select * from finish();
rollback;
