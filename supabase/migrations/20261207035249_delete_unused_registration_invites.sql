-- Remove only invitations that have never produced a registration.
-- Existing and deleted registrations retain their original audit trail.
create function private.delete_unused_registration_invite(p_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  inv public.registration_invites%rowtype;
  unused_receipt text;
begin
  if not exists (select 1 from public.admin_users where user_id = uid and role = 'master') then
    raise exception 'not_authorized';
  end if;

  select * into inv from public.registration_invites where id = p_id for update;
  if not found then raise exception 'invite_not_found'; end if;

  if inv.consumed_at is not null
    or exists (select 1 from public.registrations r where r.invite_id = inv.id)
    or exists (
      select 1 from public.registration_deletions d
      where d.snapshot -> 'registration' ->> 'invite_id' = inv.id::text
    )
  then raise exception 'invite_used'; end if;

  delete from public.registration_invites where id = inv.id;

  if inv.receipt_path is not null
    and not exists (select 1 from public.registrations r where r.receipt_path = inv.receipt_path or r.original_receipt_path = inv.receipt_path)
    and not exists (select 1 from public.registration_payments p where p.receipt_path = inv.receipt_path)
    and not exists (select 1 from public.registration_invites i where i.receipt_path = inv.receipt_path)
  then unused_receipt := inv.receipt_path; end if;

  return unused_receipt;
end; $$;
revoke all on function private.delete_unused_registration_invite(uuid) from public, anon;
grant execute on function private.delete_unused_registration_invite(uuid) to authenticated;

create function public.admin_delete_registration_invite(p_id uuid)
returns text language sql security invoker set search_path = '' as $$
  select private.delete_unused_registration_invite(p_id);
$$;
revoke all on function public.admin_delete_registration_invite(uuid) from public, anon;
grant execute on function public.admin_delete_registration_invite(uuid) to authenticated;
