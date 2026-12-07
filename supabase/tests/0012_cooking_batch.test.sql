begin;
select plan(13);

insert into auth.users (id, instance_id, aud, role, email)
values ('aaaaaaaa-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'cb-a@test.local');

insert into ingredients (id, owner_id, name, base_unit) values
  ('11111111-0000-0000-0000-0000000000d1', 'aaaaaaaa-0000-0000-0000-0000000000d1', 'ไข่ไก่', 'egg');
-- 30 eggs at 4 baht each, no expiry
insert into lots (id, owner_id, ingredient_id, qty_remaining, unit_cost, expires_on) values
  ('0a000000-0000-0000-0000-0000000000d1', 'aaaaaaaa-0000-0000-0000-0000000000d1', '11111111-0000-0000-0000-0000000000d1', 30, 4, null);
insert into stock_movements (owner_id, lot_id, qty_delta, reason, unit_cost)
values ('aaaaaaaa-0000-0000-0000-0000000000d1', '0a000000-0000-0000-0000-0000000000d1', 30, 'opening', 4);

select hasnt_function('public', 'save_menu', array['uuid', 'text', 'jsonb'], 'the old save_menu signature is gone');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-0000000000d1","role":"authenticated"}', true);

-- ===== the owner's example: 2 eggs per plate, batch of 1 =====
select set_config('t.menu1', save_menu(null, 'ไข่เจียว', 1,
  '[{"ingredient_id":"11111111-0000-0000-0000-0000000000d1","qty_per_batch":2}]'::jsonb)::text, true);
select is((select batch_size from menus where id = current_setting('t.menu1')::uuid), 1::numeric,
  'batch size 1 is stored');

select set_config('t.log1', record_cooking(current_setting('t.menu1')::uuid, 1)::text, true);
select is((select qty_available from ingredient_stock where ingredient_id = '11111111-0000-0000-0000-0000000000d1'), 28::numeric,
  'cooking 1 plate that uses 2 eggs leaves 28');
select is((select total_cost from cooking_logs where id = current_setting('t.log1')::uuid), 8::numeric,
  'the cooking cost is 2 x 4 = 8');
select cancel_cooking(current_setting('t.log1')::uuid);
select is((select qty_available from ingredient_stock where ingredient_id = '11111111-0000-0000-0000-0000000000d1'), 30::numeric,
  'cancelling puts the 2 eggs back (30 again)');

-- ===== batch of 3 plates: 1 egg per batch =====
select set_config('t.menu2', save_menu(null, 'ชุดสามจาน', 3,
  '[{"ingredient_id":"11111111-0000-0000-0000-0000000000d1","qty_per_batch":1}]'::jsonb)::text, true);
select is((select batch_size from menus where id = current_setting('t.menu2')::uuid), 3::numeric,
  'batch size 3 is stored');
select is((select plates_possible from menu_availability where menu_id = current_setting('t.menu2')::uuid), 90,
  '30 eggs make 90 plates when 1 egg makes 3');
select record_cooking(current_setting('t.menu2')::uuid, 3);
select is((select qty_available from ingredient_stock where ingredient_id = '11111111-0000-0000-0000-0000000000d1'), 29::numeric,
  'cooking 3 plates of a 3-plate batch uses exactly 1 egg');

-- ===== yield with a batch: 1 egg per batch of 2 at 50 percent yield =====
select set_config('t.menu3', save_menu(null, 'ชุดสองจานผลได้ครึ่ง', 2,
  '[{"ingredient_id":"11111111-0000-0000-0000-0000000000d1","qty_per_batch":1,"yield_percent":50}]'::jsonb)::text, true);
select record_cooking(current_setting('t.menu3')::uuid, 2);
select is((select qty_available from ingredient_stock where ingredient_id = '11111111-0000-0000-0000-0000000000d1'), 27::numeric,
  '2 plates of a 2-plate batch at 50 percent yield use 2 eggs');

-- ===== availability, shortage and invalid input (27 eggs left) =====
select is((select plates_possible from menu_availability where menu_id = current_setting('t.menu1')::uuid), 13,
  '27 eggs at 2 per plate make 13 plates');
select throws_ok(
  $$select record_cooking(current_setting('t.menu1')::uuid, 14)$$,
  'P0001', 'INSUFFICIENT_STOCK', 'not enough stock for 14 plates (needs 28)');
select is((select short_qty from menu_shortage(current_setting('t.menu1')::uuid, 14)), 1::numeric,
  'menu_shortage reports the 1 egg that is missing');
select throws_ok(
  $$select save_menu(null, 'ศูนย์', 0, '[{"ingredient_id":"11111111-0000-0000-0000-0000000000d1","qty_per_batch":1}]'::jsonb)$$,
  'P0001', 'INVALID_QTY', 'a batch size of 0 is rejected');

select * from finish();
rollback;
