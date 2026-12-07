begin;
select plan(22);

insert into auth.users (id, instance_id, aud, role, email)
values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@test.local'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@test.local');

insert into ingredients (id, owner_id, name, base_unit, archived) values
  ('11111111-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ไข่', 'piece', false),
  ('11111111-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'หมู', 'g', false),
  ('11111111-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'ขิง', 'g', true),
  ('11111111-0000-0000-0000-000000000009', 'bbbbbbbb-0000-0000-0000-000000000002', 'ของคนอื่น', 'g', false);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);

create temp table m as select save_menu(null, '  ไข่เจียว  ', 1,
  '[{"ingredient_id":"11111111-0000-0000-0000-000000000001","qty_per_batch":2,"yield_percent":100}]'::jsonb) as id;
grant all on m to authenticated;

select is((select name from menus where id = (select id from m)), 'ไข่เจียว', 'create trims the name');
select is((select count(*)::int from recipe_items where menu_id = (select id from m)), 1, 'create stores one recipe row');
select is((select qty from recipe_items where menu_id = (select id from m)), 2.0000, 'qty stored');
select is((select yield_pct from recipe_items where menu_id = (select id from m)), 100.0000, 'yield stored');

-- yield omitted defaults to 100
select lives_ok(format($$select save_menu(%L, 'ไข่เจียว', 1,
  '[{"ingredient_id":"11111111-0000-0000-0000-000000000001","qty_per_batch":3}]')$$, (select id from m)),
  'edit with yield omitted works');
select is((select yield_pct from recipe_items where menu_id = (select id from m)), 100.0000, 'omitted yield is 100');

-- edit replaces the recipe
select save_menu((select id from m), 'ไข่เจียวหมูสับ', 1,
  '[{"ingredient_id":"11111111-0000-0000-0000-000000000001","qty_per_batch":2,"yield_percent":100},
    {"ingredient_id":"11111111-0000-0000-0000-000000000002","qty_per_batch":100,"yield_percent":85}]'::jsonb);
select is((select name from menus where id = (select id from m)), 'ไข่เจียวหมูสับ', 'edit renames');
select is((select count(*)::int from recipe_items where menu_id = (select id from m)), 2, 'edit replaces the recipe rows');
select is((select yield_pct from recipe_items where menu_id = (select id from m) and qty = 100), 85.0000, 'edit stores yield');
select is((select count(*)::int from menus), 1, 'edit does not create another menu');

-- validation: nothing is changed on failure
select throws_ok($$select save_menu(null, '', 1, '[{"ingredient_id":"11111111-0000-0000-0000-000000000001","qty_per_batch":1}]')$$,
  'P0001', 'INVALID_NAME', 'blank name');
select throws_ok($$select save_menu(null, 'x', 1, '[]')$$, 'P0001', 'RECIPE_EMPTY', 'empty items');
select throws_ok($$select save_menu(null, 'x', 1, null)$$, 'P0001', 'RECIPE_EMPTY', 'null items');
select throws_ok($$select save_menu(null, 'x', 1, '[{"ingredient_id":"11111111-0000-0000-0000-000000000001","qty_per_batch":0}]')$$,
  'P0001', 'INVALID_QTY', 'qty zero');
select throws_ok($$select save_menu(null, 'x', 1, '[{"ingredient_id":"11111111-0000-0000-0000-000000000001","qty_per_batch":1,"yield_percent":101}]')$$,
  'P0001', 'INVALID_YIELD', 'yield above 100');
select throws_ok($$select save_menu(null, 'x', 1, '[{"ingredient_id":"11111111-0000-0000-0000-000000000001","qty_per_batch":1,"yield_percent":0}]')$$,
  'P0001', 'INVALID_YIELD', 'yield zero');
select throws_ok($$select save_menu(null, 'x', 1, '[{"ingredient_id":"11111111-0000-0000-0000-000000000003","qty_per_batch":1}]')$$,
  'P0001', 'NOT_FOUND', 'archived ingredient rejected');
select throws_ok($$select save_menu(null, 'x', 1, '[{"ingredient_id":"11111111-0000-0000-0000-000000000009","qty_per_batch":1}]')$$,
  'P0001', 'NOT_FOUND', 'another user ingredient rejected');
select throws_ok($$select save_menu(null, 'x', 1, '[{"ingredient_id":"11111111-0000-0000-0000-000000000001","qty_per_batch":1},{"ingredient_id":"11111111-0000-0000-0000-000000000001","qty_per_batch":2}]')$$,
  'P0001', 'DUPLICATE_INGREDIENT', 'duplicate ingredient rejected');
select is((select count(*)::int from menus), 1, 'failed saves leave no menu behind');

-- another user cannot edit my menu
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok(format($$select save_menu(%L, 'hack', 1, '[{"ingredient_id":"11111111-0000-0000-0000-000000000009","qty_per_batch":1}]')$$, (select id from m)),
  'P0001', 'NOT_FOUND', 'another user cannot edit my menu');

set local role anon;
select throws_ok($$select save_menu(null, 'x', 1, '[]')$$, '42501', null, 'anon cannot execute save_menu');

select * from finish();
rollback;
