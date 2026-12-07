-- ============================================================================
-- Settlements get the rules expenses got in 0019: only the person who
-- recorded one can edit or delete it, and only twice.
--
-- Until now any member could change or remove any recorded payment, including
-- someone else's, quietly moving balances. Each settlement now records who
-- added it (created_by), and edit_count / edited_at let the app say "Edited".
--
-- The app saves settlements with an upsert straight into the table, so the
-- rules live in triggers on it: stamp the adder on insert, and on update check
-- the caller and count the edit. An upsert that changes nothing is not
-- counted, so a retry after a dropped connection costs no edit.
--
-- Deleting a whole group is unaffected: unwind_group_ledger (0011) runs as the
-- table owner, which row-level security does not apply to.
-- ============================================================================

alter table public.settlements
  add column if not exists created_by uuid references auth.users (id) on delete set null,
  add column if not exists edit_count smallint not null default 0,
  add column if not exists edited_at  timestamptz;

alter table public.settlements drop constraint if exists settlements_edit_count_range;
alter table public.settlements
  add constraint settlements_edit_count_range check (edit_count between 0 and 2);

-- Existing settlements never recorded who added them. The payer is the best
-- stand-in, then the person paid, then the group's creator.
update public.settlements s
set created_by = coalesce(
  (select m.user_id from public.group_members m where m.id = s.from_member),
  (select m.user_id from public.group_members m where m.id = s.to_member),
  (select g.created_by from public.groups g where g.id = s.group_id)
)
where s.created_by is null;

create index if not exists settlements_by_creator on public.settlements (created_by);

-- ---------------------------------------------------------------- triggers --

create or replace function public.stamp_new_settlement()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.created_by := coalesce(auth.uid(), new.created_by);
  new.edit_count := 0;
  new.edited_at  := null;
  return new;
end;
$$;

drop trigger if exists settlements_stamp_new on public.settlements;
create trigger settlements_stamp_new
  before insert on public.settlements
  for each row execute function public.stamp_new_settlement();

create or replace function public.guard_settlement_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_changed boolean;
begin
  -- Ownership never moves, except to null when the account is deleted.
  if new.created_by is not null then
    new.created_by := old.created_by;
  end if;

  v_changed :=
    (new.group_id, new.from_member, new.to_member, new.amount, new.date, new.note)
    is distinct from
    (old.group_id, old.from_member, old.to_member, old.amount, old.date, old.note);

  -- The counters are only ever set here.
  new.edit_count := old.edit_count;
  new.edited_at  := old.edited_at;

  if not v_changed or v_uid is null then
    return new;
  end if;

  if old.created_by is distinct from v_uid then
    raise exception 'Only the person who recorded this settlement can change it.'
      using errcode = '42501';
  end if;

  if old.edit_count >= 2 then
    raise exception 'This settlement has already been edited twice, which is the limit.'
      using errcode = 'P0001';
  end if;

  new.edit_count := old.edit_count + 1;
  new.edited_at  := now();
  return new;
end;
$$;

drop trigger if exists settlements_guard_update on public.settlements;
create trigger settlements_guard_update
  before update on public.settlements
  for each row execute function public.guard_settlement_update();

revoke all on function public.stamp_new_settlement()    from public, anon, authenticated;
revoke all on function public.guard_settlement_update() from public, anon, authenticated;

-- ---------------------------------------------------------------- policies --

drop policy if exists settlements_member_all     on public.settlements;
drop policy if exists settlements_member_select  on public.settlements;
drop policy if exists settlements_member_insert  on public.settlements;
drop policy if exists settlements_member_update  on public.settlements;
drop policy if exists settlements_creator_delete on public.settlements;

create policy settlements_member_select on public.settlements for select
  using (public.is_group_member(group_id));

create policy settlements_member_insert on public.settlements for insert
  with check (public.is_group_member(group_id));

-- Members may reach the row; guard_settlement_update decides whether the
-- change is theirs to make, so a refusal comes back with a reason.
create policy settlements_member_update on public.settlements for update
  using (public.is_group_member(group_id))
  with check (public.is_group_member(group_id));

create policy settlements_creator_delete on public.settlements for delete
  using (public.is_group_member(group_id) and created_by = (select auth.uid()));
