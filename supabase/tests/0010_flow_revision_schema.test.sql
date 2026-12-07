begin;
select plan(18);

insert into auth.users (id, instance_id, aud, role, email)
values
  ('aaaaaaaa-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rev-a@test.local'),
  ('bbbbbbbb-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rev-b@test.local');

-- ===== catalog checks =====
select has_table('public', 'buy_list_items', 'buy_list_items exists');
select is((select relrowsecurity from pg_class where oid = 'public.buy_list_items'::regclass), true,
  'RLS is enabled on buy_list_items');
select hasnt_table('public', 'shopping_items', 'shopping_items is gone');
select hasnt_table('public', 'purchase_units', 'purchase_units is gone');
select hasnt_column('public', 'ingredients', 'default_shelf_life_days', 'default_shelf_life_days is gone');
select has_column('public', 'lots', 'purchase_unit_name', 'lots.purchase_unit_name exists');
select has_column('public', 'lots', 'purchase_factor', 'lots.purchase_factor exists');
select has_column('public', 'lots', 'request_id', 'lots.request_id exists');

-- ===== behaviour as user A =====
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

insert into buy_list_items (name, unit_name) values ('ไข่', 'แผง');

select throws_ok(
  $$insert into buy_list_items (name) values ('ไข่ ')$$,
  '23505', null, 'a name equal after trimming is rejected');

insert into buy_list_items (name) values ('Egg');
select throws_ok(
  $$insert into buy_list_items (name) values (' egg')$$,
  '23505', null, 'a name equal ignoring case and spaces is rejected');

insert into ingredients (id, name, base_unit) values ('11111111-0000-0000-0000-0000000000e1', 'หมู', 'g');
select throws_ok(
  $$insert into ingredients (name, base_unit) values (' หมู', 'g')$$,
  '23505', null, 'ingredient names are unique too');

select lives_ok(
  $$insert into ingredients (name, base_unit) values ('ไข่ไก่', 'egg')$$,
  'base_unit egg is accepted');
select throws_ok(
  $$insert into ingredients (name, base_unit) values ('ผิด', 'xx')$$,
  '23514', null, 'an unknown base_unit is rejected');

select throws_ok(
  $$insert into menus (name, batch_size) values ('ศูนย์', 0)$$,
  '23514', null, 'batch_size 0 is rejected');
insert into menus (name) values ('ค่าเริ่มต้น');
select is((select batch_size from menus where name = 'ค่าเริ่มต้น'), 1::numeric, 'batch_size defaults to 1');

-- one buy list row per ingredient
insert into buy_list_items (name, ingredient_id) values ('หมูสับ', '11111111-0000-0000-0000-0000000000e1');
select throws_ok(
  $$insert into buy_list_items (name, ingredient_id) values ('หมูอีกที', '11111111-0000-0000-0000-0000000000e1')$$,
  '23505', null, 'an ingredient links to at most one buy list row');

-- ===== other owners cannot see it, and may reuse the name =====
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select is((select count(*)::int from buy_list_items), 0, 'user B sees none of user A''s rows');
select lives_ok(
  $$insert into buy_list_items (name) values ('ไข่')$$,
  'another owner may use the same name');

select * from finish();
rollback;
