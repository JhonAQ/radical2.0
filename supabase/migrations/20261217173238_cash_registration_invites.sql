-- Enlaces de registro externo pagados en efectivo: el equipo recibió el dinero en persona,
-- así que no hay captura que subir. La inscripción resultante queda como pago en efectivo.
alter table public.registration_invites
  add column payment_method text not null default 'yape' check (payment_method in ('yape', 'efectivo')),
  drop constraint registration_invites_payment_check,
  add constraint registration_invites_payment_check check (
    (kind = 'paid' and amount_per_person >= 50 and (payment_method = 'efectivo' or receipt_path is not null))
    or (kind = 'registration_only' and amount_per_person = 0 and receipt_path is null and payment_method = 'yape')
  );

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
  label := left('Invitación «' || inv.label || '»'
    || case when inv.payment_method = 'efectivo' then ' (efectivo)' else '' end
    || ': ' || inv.note, 1000);
  insert into public.registrations (
    user_id, first_name, last_name, document, birth_date, gender, phone, email,
    emergency_name, emergency_relation, emergency_phone, plan, price, amount, payment_type, payment_method,
    receipt_path, status, reviewed_at, reviewed_by, review_note, invite_id
  ) values (
    uid, trim(p_first_name), trim(p_last_name), doc, p_birth_date, p_gender, trim(p_phone), mail,
    trim(p_emergency_name), trim(p_emergency_relation), trim(p_emergency_phone), inv.plan, price, inv.amount_per_person,
    case when inv.amount_per_person = price then 'full' else 'reserve' end, inv.payment_method,
    inv.receipt_path, 'approved', now(), inv.created_by, label, inv.id
  ) returning id into new_id;
  if inv.one_use then update public.registration_invites set consumed_at = now() where id = inv.id; end if;
  insert into public.registration_review_events (registration_id, actor_id, old_status, new_status, note, new_amount, new_receipt_path)
  values (new_id, inv.created_by, null, 'approved', label, inv.amount_per_person, inv.receipt_path);
  return new_id;
end; $$;
