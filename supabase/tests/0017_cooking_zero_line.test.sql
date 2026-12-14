begin;
select plan(4);

insert into auth.users (id, instance_id, aud, role, email)
values ('aaaaaaaa-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'zl-a@test.local');

insert into ingredients (id, owner_id, name, base_unit) values
  ('11111111-0000-0000-0000-0000000000e1', 'aaaaaaaa-0000-0000-0000-0000000000e1', 'ไข่ไก่', 'egg'),
  ('11111111-0000-0000-0000-0000000000e2', 'aaaaaaaa-0000-0000-0000-0000000000e1', 'เกลือ', 'g');
insert into lots (id, owner_id, ingredient_id, qty_remaining, unit_cost, expires_on) values
  ('0a000000-0000-0000-0000-0000000000e1', 'aaaaaaaa-0000-0000-0000-0000000000e1', '11111111-0000-0000-0000-0000000000e1', 30, 4, null),
  ('0a000000-0000-0000-0000-0000000000e2', 'aaaaaaaa-0000-0000-0000-0000000000e1', '11111111-0000-0000-0000-0000000000e2', 10, 1, null);
insert into stock_movements (owner_id, lot_id, qty_delta, reason, unit_cost) values
  ('aaaaaaaa-0000-0000-0000-0000000000e1', '0a000000-0000-0000-0000-0000000000e1', 30, 'opening', 4),
  ('aaaaaaaa-0000-0000-0000-0000000000e1', '0a000000-0000-0000-0000-0000000000e2', 10, 'opening', 1);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-0000000000e1","role":"authenticated"}', true);

-- 2 eggs plus 0.0001 g of salt per batch of 4 plates: one plate needs 0.5 egg and 0.000025 g, which rounds to 0
select set_config('t.menu', save_menu(null, 'ไข่เจียวเกลือนิดเดียว', 4,
  '[{"ingredient_id":"11111111-0000-0000-0000-0000000000e1","qty_per_batch":2},
    {"ingredient_id":"11111111-0000-0000-0000-0000000000e2","qty_per_batch":0.0001}]'::jsonb)::text, true);

select lives_ok($$select record_cooking(current_setting('t.menu')::uuid, 1)$$,
  'a line that rounds to zero does not make the cooking fail');
select is((select qty_available from ingredient_stock where ingredient_id = '11111111-0000-0000-0000-0000000000e1'), 29.5::numeric,
  'the other line is still deducted (0.5 egg)');
select is((select qty_available from ingredient_stock where ingredient_id = '11111111-0000-0000-0000-0000000000e2'), 10::numeric,
  'the zero line deducts nothing');
select is((select total_cost from cooking_logs order by made_at desc limit 1), 2::numeric,
  'the cost counts only the deducted line (0.5 x 4)');

select * from finish();
rollback;
