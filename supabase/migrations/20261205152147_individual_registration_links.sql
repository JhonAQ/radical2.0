-- Personal links for people recorded outside the website. A consumed link stays
-- consumed even when the resulting registration is later deleted.
alter table public.registration_invites
  add column kind text not null default 'paid' check (kind in ('paid', 'registration_only')),
  add column recipient_email text,
  add column one_use boolean not null default false,
  add column consumed_at timestamptz,
  add constraint registration_invites_individual_check check (
    not one_use or (slots = 1 and recipient_email is not null)
  ),
  add constraint registration_invites_payment_check check (
    (kind = 'paid' and amount_per_person >= 50 and receipt_path is not null)
    or (kind = 'registration_only' and amount_per_person = 0 and receipt_path is null)
  );
alter table public.registration_invites alter column receipt_path drop not null;
alter table public.registration_invites drop constraint registration_invites_amount_per_person_check;
alter table public.registration_invites add constraint registration_invites_amount_per_person_check
  check (amount_per_person >= 0 and amount_per_person <= case plan when 'preventa' then 200 else 250 end);
create index registration_invites_recipient_email_idx on public.registration_invites (lower(recipient_email)) where recipient_email is not null;

alter table public.registrations drop constraint registrations_check;
alter table public.registrations add constraint registrations_amount_check check (amount >= 0 and amount <= price);
alter table public.registrations alter column receipt_path drop not null;
alter table public.registrations add constraint registrations_initial_receipt_check check (amount > 0 or receipt_path is null);

drop policy registration_invites_master_insert on public.registration_invites;
create policy registration_invites_master_insert on public.registration_invites for insert to authenticated
  with check (
    exists (select 1 from public.admin_users where user_id = (select auth.uid()) and role = 'master')
    and created_by = (select auth.uid()) and revoked_at is null and consumed_at is null
    and (recipient_email is null or recipient_email = lower(recipient_email))
    and (receipt_path is null or (
      receipt_path like (select auth.uid())::text || '/%'
      and exists (select 1 from storage.objects where bucket_id = 'registration-receipts' and name = receipt_path)
    ))
  );

-- Never return the private recipient address to a link holder.
drop function public.get_registration_invite(text);
drop function private.registration_invite_info(text);
create function private.registration_invite_info(p_token text)
returns table (plan text, amount_per_person integer, slots_left integer, state text, kind text)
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
    end, i.kind
  from public.registration_invites i where i.token = p_token;
$$;
revoke all on function private.registration_invite_info(text) from public, anon;
grant execute on function private.registration_invite_info(text) to authenticated;
create function public.get_registration_invite(p_token text)
returns table (plan text, amount_per_person integer, slots_left integer, state text, kind text)
language sql stable security invoker set search_path = '' as $$
  select * from private.registration_invite_info(p_token);
$$;
revoke all on function public.get_registration_invite(text) from public, anon;
grant execute on function public.get_registration_invite(text) to authenticated;

create or replace function private.redeem_registration_invite(
  p_token text, p_first_name text, p_last_name text, p_document text, p_birth_date date, p_gender text,
  p_phone text, p_emergency_name text, p_emergency_relation text, p_emergency_phone text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  mail text := lower(coalesce((select auth.jwt()) ->> 'email', ''));
  inv public.registration_invites%rowtype;
  used integer;
  price integer;
  doc text := regexp_replace(coalesce(p_document, ''), '\s', '', 'g');
  label text;
  new_id uuid;
begin
  if uid is null or mail = '' then raise exception 'Not authenticated'; end if;
  select * into inv from public.registration_invites where token = p_token for update;
  if not found then raise exception 'invite_not_found'; end if;
  if inv.revoked_at is not null or (inv.expires_at is not null and inv.expires_at <= now()) then raise exception 'invite_closed'; end if;
  if inv.recipient_email is not null and lower(inv.recipient_email) <> mail then raise exception 'invite_wrong_account'; end if;
  if inv.one_use and inv.consumed_at is not null then raise exception 'invite_full'; end if;
  select count(*) into used from public.registrations where invite_id = inv.id;
  if used >= inv.slots then raise exception 'invite_full'; end if;
  if exists (select 1 from public.registrations where user_id = uid) then raise exception 'already_registered'; end if;
  if length(trim(coalesce(p_first_name, ''))) not between 1 and 100 or length(trim(coalesce(p_last_name, ''))) not between 1 and 100
    or doc !~ '^[A-Za-z0-9]{6,12}$' or p_birth_date is null or p_birth_date >= current_date
    or coalesce(p_gender, '') not in ('masculino', 'femenino', 'otro')
    or length(trim(coalesce(p_phone, ''))) not between 9 and 25 or length(trim(coalesce(p_emergency_phone, ''))) not between 9 and 25
    or length(trim(coalesce(p_emergency_name, ''))) not between 1 and 150 or length(trim(coalesce(p_emergency_relation, ''))) not between 1 and 50
  then raise exception 'invalid_data'; end if;
  price := case inv.plan when 'preventa' then 200 else 250 end;
  label := left('Invitación «' || inv.label || '»: ' || inv.note, 1000);
  insert into public.registrations (
    user_id, first_name, last_name, document, birth_date, gender, phone, email,
    emergency_name, emergency_relation, emergency_phone, plan, price, amount, payment_type,
    receipt_path, status, reviewed_at, reviewed_by, review_note, invite_id
  ) values (
    uid, trim(p_first_name), trim(p_last_name), doc, p_birth_date, p_gender, trim(p_phone), mail,
    trim(p_emergency_name), trim(p_emergency_relation), trim(p_emergency_phone), inv.plan, price, inv.amount_per_person,
    case when inv.amount_per_person = price then 'full' else 'reserve' end,
    inv.receipt_path, 'approved', now(), inv.created_by, label, inv.id
  ) returning id into new_id;
  if inv.one_use then update public.registration_invites set consumed_at = now() where id = inv.id; end if;
  insert into public.registration_review_events (registration_id, actor_id, old_status, new_status, note, new_amount, new_receipt_path)
  values (new_id, inv.created_by, null, 'approved', label, inv.amount_per_person, inv.receipt_path);
  return new_id;
end; $$;
