-- Alert views: lots near expiry and ingredients near out of stock.
-- Expiry is judged in Asia/Bangkok time via today_bkk().

-- Lots with stock left that are not yet expired and expire within the
-- ingredient's warning window. Consumers should also ORDER BY expires_on:
-- a view's ORDER BY is not guaranteed to propagate through outer queries.
create view alert_expiring with (security_invoker = true) as
select
  l.id as lot_id,
  l.ingredient_id,
  l.expires_on,
  l.qty_remaining,
  (l.expires_on - today_bkk())::integer as days_left
from lots l
join ingredients i on i.id = l.ingredient_id
where l.qty_remaining > 0
  and l.expires_on is not null
  and l.expires_on >= today_bkk()
  and l.expires_on <= today_bkk() + i.expiry_warn_days
order by l.expires_on;

-- Active ingredients with a reorder point whose usable stock is below it.
-- ingredient_stock already excludes expired lots; the left join and coalesce
-- keep ingredients that have no usable lots at all (available = 0).
create view alert_low_stock with (security_invoker = true) as
select
  i.id as ingredient_id,
  coalesce(s.qty_available, 0) as qty_available,
  i.reorder_point
from ingredients i
left join ingredient_stock s on s.ingredient_id = i.id
where i.archived = false
  and i.reorder_point is not null
  and coalesce(s.qty_available, 0) < i.reorder_point;

revoke all on alert_expiring from anon;
revoke all on alert_low_stock from anon;
grant select on alert_expiring to authenticated;
grant select on alert_low_stock to authenticated;
