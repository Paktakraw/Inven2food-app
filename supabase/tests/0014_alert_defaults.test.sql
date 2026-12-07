begin;
select plan(2);

insert into auth.users (id, instance_id, aud, role, email)
values ('aaaaaaaa-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'aa-f@test.local');

insert into ingredients (id, owner_id, name, base_unit)
values ('11111111-0000-0000-0000-0000000000f1', 'aaaaaaaa-0000-0000-0000-0000000000f1', 'ไข่', 'egg');

select is((select reorder_point from ingredients where id = '11111111-0000-0000-0000-0000000000f1'), 1::numeric, 'a new ingredient warns when fewer than 1 base unit is left');
select is((select expiry_warn_days from ingredients where id = '11111111-0000-0000-0000-0000000000f1'), 1, 'a new ingredient warns 1 day before expiry');

select * from finish();
rollback;
