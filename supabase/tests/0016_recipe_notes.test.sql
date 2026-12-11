begin;
select plan(17);

insert into auth.users (id, instance_id, aud, role, email)
values
  ('aaaaaaaa-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rn-a@test.local'),
  ('bbbbbbbb-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rn-b@test.local');

-- stock before: the note functions must not touch it
insert into ingredients (id, owner_id, name, base_unit)
values ('11111111-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-0000000000a1', 'ไข่ไก่', 'egg');
insert into lots (id, owner_id, ingredient_id, qty_remaining, unit_cost)
values ('22222222-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-0000000000a1', '11111111-0000-0000-0000-0000000000a1', 10, 4);
insert into stock_movements (owner_id, lot_id, qty_delta, reason, unit_cost)
values ('aaaaaaaa-0000-0000-0000-0000000000a1', '22222222-0000-0000-0000-0000000000a1', 10, 'opening', 4);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

create temp table n as select save_recipe_note(null, '  ผัดกะเพรา  ', '  ใส่พริกเยอะ  ',
  '[{"ingredient_name":" กะเพรา ","qty":2,"unit":" กำ "},{"ingredient_name":"พริก"},{"ingredient_name":"หมูสับ","qty":"300","unit":""}]'::jsonb) as id;
grant all on n to authenticated;

select is((select name from recipe_notes where id = (select id from n)), 'ผัดกะเพรา', 'create trims the name');
select is((select note from recipe_notes where id = (select id from n)), 'ใส่พริกเยอะ', 'create trims the note text');
select is((select count(*)::int from recipe_note_lines where note_id = (select id from n)), 3, 'create stores three lines');
select is((select ingredient_name from recipe_note_lines where note_id = (select id from n) and position = 1), 'กะเพรา', 'line name trimmed, kept in order');
select is((select unit from recipe_note_lines where note_id = (select id from n) and position = 1), 'กำ', 'unit trimmed');
select is((select qty from recipe_note_lines where note_id = (select id from n) and position = 2), null, 'qty may be left out');
select is((select unit from recipe_note_lines where note_id = (select id from n) and position = 3), null, 'a blank unit is stored as null');
select is((select qty from recipe_note_lines where note_id = (select id from n) and position = 3), 300.0000, 'qty given as text is accepted');

-- ingredients named here do not have to exist in the pantry
select is((select count(*)::int from ingredients where owner_id = 'aaaaaaaa-0000-0000-0000-0000000000a1'), 1, 'no ingredient was created');

-- edit replaces the lines
select lives_ok(format($$select save_recipe_note(%L, 'ผัดกะเพราไข่ดาว', null, '[{"ingredient_name":"ไข่ดาว","qty":1,"unit":"ฟอง"}]')$$, (select id from n)), 'edit works');
select is((select count(*)::int from recipe_note_lines where note_id = (select id from n)), 1, 'edit replaced the lines');

-- validation
select throws_ok($$select save_recipe_note(null, '   ', null, '[{"ingredient_name":"x"}]')$$, 'INVALID_NAME', 'blank name rejected');
select throws_ok($$select save_recipe_note(null, 'x', null, '[]')$$, 'RECIPE_EMPTY', 'no lines rejected');
select throws_ok($$select save_recipe_note(null, 'x', null, '[{"ingredient_name":"  "}]')$$, 'INVALID_DATA', 'blank line name rejected');
select throws_ok($$select save_recipe_note(null, 'x', null, '[{"ingredient_name":"a","qty":0}]')$$, 'INVALID_QTY', 'zero qty rejected');

-- another owner cannot edit or see it
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select throws_ok(format($$select save_recipe_note(%L, 'x', null, '[{"ingredient_name":"a"}]')$$, (select id from n)), 'NOT_FOUND', 'other owner gets NOT_FOUND');

-- stock was never touched
reset role;
select is((select qty_remaining from lots where id = '22222222-0000-0000-0000-0000000000a1'), 10.0000, 'stock untouched by notes');

select * from finish();
rollback;
