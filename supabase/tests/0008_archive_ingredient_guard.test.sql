begin;
select plan(6);

insert into auth.users (id, instance_id, aud, role, email)
values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@test.local');

insert into ingredients (id, owner_id, name, base_unit) values
  ('11111111-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ไข่', 'piece'),
  ('11111111-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'หมู', 'g'),
  ('11111111-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'ขิง', 'g');

insert into menus (id, owner_id, name, archived) values
  ('22222222-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'ไข่เจียว', false),
  ('22222222-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'หมูทอด (เก็บถาวรแล้ว)', true);

insert into recipe_items (owner_id, menu_id, ingredient_id, qty) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 2),
  ('aaaaaaaa-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000002', 100);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);

select throws_ok(
  $$update ingredients set archived = true where id = '11111111-0000-0000-0000-000000000001'$$,
  'P0001', 'INGREDIENT_IN_RECIPE', 'cannot archive an ingredient used by an active menu');
select is((select archived from ingredients where id = '11111111-0000-0000-0000-000000000001'), false,
  'the ingredient stays active after the rejected archive');

select lives_ok(
  $$update ingredients set archived = true where id = '11111111-0000-0000-0000-000000000002'$$,
  'can archive an ingredient used only by an archived menu');
select lives_ok(
  $$update ingredients set archived = true where id = '11111111-0000-0000-0000-000000000003'$$,
  'can archive an ingredient used by no recipe');
select lives_ok(
  $$update ingredients set name = 'ไข่ไก่' where id = '11111111-0000-0000-0000-000000000001'$$,
  'editing other fields of a used ingredient still works');
select lives_ok(
  $$update ingredients set archived = true where id = '11111111-0000-0000-0000-000000000003'$$,
  'updating an already archived ingredient is not blocked');

select * from finish();
rollback;
