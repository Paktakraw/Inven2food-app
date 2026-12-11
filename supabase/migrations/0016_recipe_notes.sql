-- Recipe notes (spec 2026-12-11): a memo of which ingredients a dish uses or should use.
-- It is separate from menus/recipe_items on purpose: lines are free text (they need not exist in
-- ingredients or in the pantry), nothing here reads or changes lots or stock_movements, and a
-- note can be deleted outright because no ledger row ever points at it.

create table recipe_notes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null check (btrim(name) <> ''),
  note text
);

create table recipe_note_lines (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  note_id uuid not null references recipe_notes (id) on delete cascade,
  position integer not null,
  ingredient_name text not null check (btrim(ingredient_name) <> ''),
  qty numeric(14,4) check (qty is null or qty > 0),
  unit text
);

create index on recipe_note_lines (note_id);

do $$
declare t text;
begin
  foreach t in array array['recipe_notes', 'recipe_note_lines']
  loop
    execute format('create trigger set_updated_at before update on %I
                    for each row execute function set_updated_at()', t);
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I on %I for select to authenticated using (owner_id = auth.uid())',
                   t || '_select', t);
    execute format('create policy %I on %I for insert to authenticated with check (owner_id = auth.uid())',
                   t || '_insert', t);
    execute format('create policy %I on %I for update to authenticated
                    using (owner_id = auth.uid()) with check (owner_id = auth.uid())',
                   t || '_update', t);
    execute format('create policy %I on %I for delete to authenticated using (owner_id = auth.uid())',
                   t || '_delete', t);
    execute format('revoke all on %I from anon', t);
    execute format('revoke truncate, references, trigger on %I from authenticated', t);
  end loop;
end
$$;

-- save_recipe_note: create or edit a note together with its lines, atomically.
-- p_note_id null creates a note; otherwise the caller's note is renamed and its lines are replaced.
-- p_lines: [{ingredient_name, qty, unit}]; qty and unit may be omitted or null.
--   qty: > 0, at most 4 decimals kept; unit: free text, blank means none.
-- Returns the note id. Errors: NOT_FOUND, INVALID_NAME, RECIPE_EMPTY, INVALID_DATA, INVALID_QTY.
create function save_recipe_note(p_note_id uuid, p_name text, p_note text, p_lines jsonb) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_note_id uuid;
  v_line jsonb;
  v_ing text;
  v_qty numeric;
  v_unit text;
  v_pos integer := 0;
begin
  if v_uid is null then
    raise exception 'NOT_FOUND';
  end if;
  if v_name = '' then
    raise exception 'INVALID_NAME';
  end if;
  if p_lines is null
     or jsonb_typeof(p_lines) <> 'array'
     or jsonb_array_length(p_lines) = 0 then
    raise exception 'RECIPE_EMPTY';
  end if;

  if p_note_id is null then
    insert into recipe_notes (owner_id, name, note) values (v_uid, v_name, v_note)
    returning id into v_note_id;
  else
    select id into v_note_id from recipe_notes
      where id = p_note_id and owner_id = v_uid for update;
    if not found then
      raise exception 'NOT_FOUND';
    end if;
    update recipe_notes set name = v_name, note = v_note where id = v_note_id;
    delete from recipe_note_lines where note_id = v_note_id and owner_id = v_uid;
  end if;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_ing := btrim(coalesce(v_line ->> 'ingredient_name', ''));
    if v_ing = '' then
      raise exception 'INVALID_DATA';
    end if;
    begin
      v_qty := nullif(btrim(coalesce(v_line ->> 'qty', '')), '')::numeric;
    exception when others then
      raise exception 'INVALID_QTY';
    end;
    if v_qty is not null and (round(v_qty, 4) <= 0 or v_qty >= 1e10) then
      raise exception 'INVALID_QTY';
    end if;
    v_unit := nullif(btrim(coalesce(v_line ->> 'unit', '')), '');
    v_pos := v_pos + 1;

    insert into recipe_note_lines (owner_id, note_id, position, ingredient_name, qty, unit)
    values (v_uid, v_note_id, v_pos, v_ing, round(v_qty, 4), v_unit);
  end loop;

  return v_note_id;
end
$$;

revoke all on function save_recipe_note(uuid, text, text, jsonb) from public, anon;
grant execute on function save_recipe_note(uuid, text, text, jsonb) to authenticated;
