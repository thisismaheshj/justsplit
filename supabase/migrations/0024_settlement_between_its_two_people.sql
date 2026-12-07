-- ============================================================================
-- A payment can only be recorded by one of the two people in it.
--
-- Any member could record "Akash paid Deepak" between two other people, which
-- moves both their balances without either of them doing anything. Now the
-- payer or the person paid must be the one saving it. A payment between two
-- members with no account is the exception: nobody could record it otherwise.
--
-- Checked on insert, and on update only when who paid or who was paid
-- changes, so correcting the amount, date or note of an existing payment is
-- governed by 0023 alone. Service-role and maintenance writes (no signed-in
-- user) are not checked.
-- ============================================================================

create or replace function public.guard_settlement_parties()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return new;
  end if;

  if tg_op = 'UPDATE'
     and new.from_member is not distinct from old.from_member
     and new.to_member is not distinct from old.to_member then
    return new;
  end if;

  if exists (
    select 1 from public.group_members m
    where m.id in (new.from_member, new.to_member) and m.user_id = v_uid
  ) then
    return new;
  end if;

  if not exists (
    select 1 from public.group_members m
    where m.id in (new.from_member, new.to_member) and m.user_id is not null
  ) then
    return new;
  end if;

  raise exception 'You can only record a payment you made or received.'
    using errcode = '42501';
end;
$$;

revoke all on function public.guard_settlement_parties() from public, anon, authenticated;

drop trigger if exists settlements_parties_check on public.settlements;
create trigger settlements_parties_check
  before insert or update of from_member, to_member on public.settlements
  for each row execute function public.guard_settlement_parties();
