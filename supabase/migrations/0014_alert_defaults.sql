-- Default alert settings of a new ingredient (owner's request): warn when fewer than 1 base unit is
-- left, and 1 day before a lot expires. Existing ingredients keep what they have.
alter table ingredients
  alter column reorder_point set default 1,
  alter column expiry_warn_days set default 1;
