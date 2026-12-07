create or replace function private.delete_unused_registration_invite(p_id uuid)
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

  if exists (select 1 from public.registrations r where r.invite_id = inv.id) then
    raise exception 'invite_used';
  end if;

  delete from public.registration_invites where id = inv.id;

  -- Keep the evidence of any past registration in the deletion audit.
  if inv.consumed_at is null and inv.receipt_path is not null
    and not exists (
      select 1 from public.registration_deletions d
      where d.snapshot -> 'registration' ->> 'invite_id' = inv.id::text
    )
    and not exists (select 1 from public.registrations r where r.receipt_path = inv.receipt_path or r.original_receipt_path = inv.receipt_path)
    and not exists (select 1 from public.registration_payments p where p.receipt_path = inv.receipt_path)
    and not exists (select 1 from public.registration_invites i where i.receipt_path = inv.receipt_path)
  then unused_receipt := inv.receipt_path; end if;

  return unused_receipt;
end; $$;

-- Use the same row lock as redemption so the capacity check stays consistent.
create function private.reactivate_registration_invite(p_id uuid, p_expires_at timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare
  inv public.registration_invites%rowtype;
begin
  if not exists (select 1 from public.admin_users where user_id = (select auth.uid()) and role = 'master') then
    raise exception 'not_authorized';
  end if;

  select * into inv from public.registration_invites where id = p_id for update;
  if not found then raise exception 'invite_not_found'; end if;

  if inv.revoked_at is not null or inv.expires_at is null or inv.expires_at > now()
    or p_expires_at is null or p_expires_at <= now()
  then raise exception 'invite_cannot_reactivate'; end if;

  if inv.consumed_at is not null
    or (select count(*) from public.registrations r where r.invite_id = inv.id) >= inv.slots
  then raise exception 'invite_full'; end if;

  update public.registration_invites set expires_at = p_expires_at where id = inv.id;
end; $$;
revoke all on function private.reactivate_registration_invite(uuid, timestamptz) from public, anon;
grant execute on function private.reactivate_registration_invite(uuid, timestamptz) to authenticated;

create function public.admin_reactivate_registration_invite(p_id uuid, p_expires_at timestamptz)
returns void language sql security invoker set search_path = '' as $$
  select private.reactivate_registration_invite(p_id, p_expires_at);
$$;
revoke all on function public.admin_reactivate_registration_invite(uuid, timestamptz) from public, anon;
grant execute on function public.admin_reactivate_registration_invite(uuid, timestamptz) to authenticated;
