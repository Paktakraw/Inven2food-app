-- An archived ingredient is hidden from the pantry and cannot be cooked with, so its lots must not
-- keep raising expiry alerts on the home page (alert_low_stock already skips archived ingredients).
create or replace view alert_expiring with (security_invoker = true) as
select
  l.id as lot_id,
  l.ingredient_id,
  l.expires_on,
  l.qty_remaining,
  (l.expires_on - today_bkk())::integer as days_left
from lots l
join ingredients i on i.id = l.ingredient_id
where l.qty_remaining > 0
  and not i.archived
  and l.expires_on is not null
  and l.expires_on >= today_bkk()
  and l.expires_on <= today_bkk() + i.expiry_warn_days
order by l.expires_on;
