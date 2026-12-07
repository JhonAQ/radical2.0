-- New one-use links can be shared without knowing the recipient's email.
-- Optional names are only suggestions for the participant's editable form.
alter table public.registration_invites
  add column first_name text,
  add column last_name text,
  drop constraint registration_invites_individual_check,
  add constraint registration_invites_individual_check check (not one_use or slots = 1),
  add constraint registration_invites_first_name_check check (first_name is null or length(btrim(first_name)) between 1 and 100),
  add constraint registration_invites_last_name_check check (last_name is null or length(btrim(last_name)) between 1 and 100);

-- Keep the email restriction on older links that were created with one.
drop function public.get_registration_invite(text);
drop function private.registration_invite_info(text);
create function private.registration_invite_info(p_token text)
returns table (plan text, amount_per_person integer, slots_left integer, state text, kind text, first_name text, last_name text)
language sql stable security definer set search_path = '' as $$
  select i.plan, i.amount_per_person,
    greatest(i.slots - (select count(*) from public.registrations r where r.invite_id = i.id), 0)::integer,
    case
      when i.revoked_at is not null then 'revoked'
      when i.expires_at is not null and i.expires_at <= now() then 'expired'
      when i.one_use and i.consumed_at is not null then 'full'
      when i.recipient_email is not null and lower(i.recipient_email) <> lower(coalesce((select auth.jwt()) ->> 'email', '')) then 'wrong_account'
      when (select count(*) from public.registrations r where r.invite_id = i.id) >= i.slots then 'full'
      else 'open'
    end, i.kind, i.first_name, i.last_name
  from public.registration_invites i where i.token = p_token;
$$;
revoke all on function private.registration_invite_info(text) from public, anon;
grant execute on function private.registration_invite_info(text) to authenticated;
create function public.get_registration_invite(p_token text)
returns table (plan text, amount_per_person integer, slots_left integer, state text, kind text, first_name text, last_name text)
language sql stable security invoker set search_path = '' as $$
  select * from private.registration_invite_info(p_token);
$$;
revoke all on function public.get_registration_invite(text) from public, anon;
grant execute on function public.get_registration_invite(text) to authenticated;
