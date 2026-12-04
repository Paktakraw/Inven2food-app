begin;
select plan(8);

insert into auth.users (id, instance_id, aud, role, email)
values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@test.local');

insert into ingredients (id, owner_id, name, base_unit) values
  ('11111111-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ไข่', 'piece'),
  ('11111111-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'หมู', 'g'),
  ('11111111-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'ขิง', 'g');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);

-- ===== one planned row per ingredient =====
insert into shopping_items (ingredient_id, planned_qty) values ('11111111-0000-0000-0000-000000000001', 5);

select throws_ok(
  $$insert into shopping_items (ingredient_id, planned_qty) values ('11111111-0000-0000-0000-000000000001', 3)$$,
  '23505', null, 'a second planned row for the same ingredient is rejected');

select lives_ok(
  $$insert into shopping_items (ingredient_id, planned_qty) values ('11111111-0000-0000-0000-000000000002', 3)$$,
  'a planned row for another ingredient is allowed');

select lives_ok(
  $$insert into shopping_items (ingredient_id, planned_qty, status) values ('11111111-0000-0000-0000-000000000001', 3, 'checked_in')$$,
  'a checked-in row may coexist with the planned row');

select lives_ok(
  $$insert into shopping_items (ingredient_id, planned_qty, status) values ('11111111-0000-0000-0000-000000000001', 4, 'checked_in')$$,
  'several checked-in rows for one ingredient are allowed');

update shopping_items set status = 'checked_in' where ingredient_id = '11111111-0000-0000-0000-000000000001' and status = 'planned';
select lives_ok(
  $$insert into shopping_items (ingredient_id, planned_qty) values ('11111111-0000-0000-0000-000000000001', 6)$$,
  'after the planned row is checked in a new planned row can be added');

-- ===== archiving drops planned rows only =====
insert into shopping_items (ingredient_id, planned_qty, status) values ('11111111-0000-0000-0000-000000000003', 2, 'checked_in');
insert into shopping_items (ingredient_id, planned_qty) values ('11111111-0000-0000-0000-000000000003', 2);

update ingredients set archived = true where id = '11111111-0000-0000-0000-000000000003';

select is((select count(*)::int from shopping_items where ingredient_id = '11111111-0000-0000-0000-000000000003' and status = 'planned'), 0,
  'archiving removes the ingredient''s planned rows');
select is((select count(*)::int from shopping_items where ingredient_id = '11111111-0000-0000-0000-000000000003' and status = 'checked_in'), 1,
  'archiving keeps the ingredient''s checked-in history');
select is((select count(*)::int from shopping_items where ingredient_id = '11111111-0000-0000-0000-000000000002' and status = 'planned'), 1,
  'planned rows of other ingredients are untouched');

select * from finish();
rollback;
