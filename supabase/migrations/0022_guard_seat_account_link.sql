-- ============================================================================
-- A seat's account can't be changed by a group member.
--
-- group_members_update (0007) lets any member edit any seat, which is right for
-- names, photos, invite emails and archiving. But it also covered user_id, the
-- link between a seat and the account that owns it. Any member could unlink
-- someone from their own seat (they lost access to the group on the spot) or
-- point another person's seat, and its balance, at their own account.
--
-- The app never changes user_id on an existing seat. Seats are linked when
-- they are created (create_group, adding an account), or by the database
-- itself: claiming by invite email (0017), which runs after this trigger, and
-- signing up or deleting an account, which run without a signed-in user. Only
-- a direct change from a signed-in user is refused.
--
-- Named group_members_a_* so it fires before group_members_claim_by_email:
-- BEFORE triggers run in name order, and the claim must stay free to link.
-- ============================================================================

create or replace function public.guard_member_account_link()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and new.user_id is distinct from old.user_id then
    raise exception 'A seat''s account can''t be changed.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_member_account_link() from public, anon, authenticated;

drop trigger if exists group_members_a_guard_account_link on public.group_members;
create trigger group_members_a_guard_account_link
  before update of user_id on public.group_members
  for each row execute function public.guard_member_account_link();
