begin;
select plan(3);

insert into auth.users (id, instance_id, aud, role, email)
values ('aaaaaaaa-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'aa-a@test.local');

insert into ingredients (id, owner_id, name, base_unit, expiry_warn_days) values
  ('11111111-0000-0000-0000-0000000000e1', 'aaaaaaaa-0000-0000-0000-0000000000e1', 'ไข่', 'egg', 5),
  ('11111111-0000-0000-0000-0000000000e2', 'aaaaaaaa-0000-0000-0000-0000000000e1', 'นม', 'ml', 5);
insert into lots (id, owner_id, ingredient_id, qty_remaining, unit_cost, expires_on) values
  ('0a000000-0000-0000-0000-0000000000e1', 'aaaaaaaa-0000-0000-0000-0000000000e1', '11111111-0000-0000-0000-0000000000e1', 20, 4, today_bkk() + 2),
  ('0a000000-0000-0000-0000-0000000000e2', 'aaaaaaaa-0000-0000-0000-0000000000e1', '11111111-0000-0000-0000-0000000000e2', 5, 1, today_bkk() + 2);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-0000000000e1","role":"authenticated"}', true);

select is((select count(*)::int from alert_expiring), 2, 'both lots are listed while both ingredients are active');
update ingredients set archived = true where id = '11111111-0000-0000-0000-0000000000e1';
select is((select count(*)::int from alert_expiring), 1, 'an archived ingredient no longer raises an expiry alert');
select is((select ingredient_id from alert_expiring), '11111111-0000-0000-0000-0000000000e2'::uuid, 'the other ingredient still does');

select * from finish();
rollback;
