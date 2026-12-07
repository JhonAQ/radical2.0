create table public.registration_health (
  registration_id uuid primary key references public.registrations(id) on delete cascade,
  answer text not null check (answer in ('no', 'yes', 'contact')),
  details text not null default '',
  check (
    (answer = 'yes' and char_length(details) <= 500 and details ~ '[^[:space:]]')
    or (answer in ('no', 'contact') and details = '')
  )
);

alter table public.registration_health enable row level security;
revoke all on public.registration_health from public, anon, authenticated;
grant select, insert, delete on public.registration_health to authenticated;
grant update (answer, details) on public.registration_health to authenticated;

create policy registration_health_read on public.registration_health
  for select to authenticated using (
    exists (select 1 from public.registrations r where r.id = registration_id and r.user_id = (select auth.uid()))
    or exists (select 1 from public.admin_users a where a.user_id = (select auth.uid()))
  );

create policy registration_health_insert_own on public.registration_health
  for insert to authenticated with check (
    exists (select 1 from public.registrations r where r.id = registration_id and r.user_id = (select auth.uid()))
  );

create policy registration_health_update_own on public.registration_health
  for update to authenticated using (
    exists (select 1 from public.registrations r where r.id = registration_id and r.user_id = (select auth.uid()))
  ) with check (
    exists (select 1 from public.registrations r where r.id = registration_id and r.user_id = (select auth.uid()))
  );

create policy registration_health_delete_own on public.registration_health
  for delete to authenticated using (
    exists (select 1 from public.registrations r where r.id = registration_id and r.user_id = (select auth.uid()))
  );

create function private.save_registration_health(p_id uuid, p_answer text, p_details text)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if coalesce(p_answer, '') = '' then
    delete from public.registration_health where registration_id = p_id;
  else
    insert into public.registration_health (registration_id, answer, details)
    values (p_id, p_answer, case when p_answer = 'yes' then btrim(coalesce(p_details, '')) else '' end)
    on conflict (registration_id) do update set answer = excluded.answer, details = excluded.details;
  end if;
end;
$$;
revoke all on function private.save_registration_health(uuid, text, text) from public, anon;
grant execute on function private.save_registration_health(uuid, text, text) to authenticated;

-- Preserve the existing registration insert policy and save health details in the same transaction.
create function public.create_registration_with_health(
  p_registration jsonb, p_health_answer text, p_health_details text
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  new_id uuid;
begin
  insert into public.registrations (
    user_id, first_name, last_name, document, birth_date, gender, phone, email,
    emergency_name, emergency_relation, emergency_phone, plan, price, amount, payment_type, receipt_path
  )
  select
    (select auth.uid()), r.first_name, r.last_name, r.document, r.birth_date, r.gender, r.phone, r.email,
    r.emergency_name, r.emergency_relation, r.emergency_phone, r.plan, r.price, r.amount, r.payment_type, r.receipt_path
  from jsonb_populate_record(null::public.registrations, p_registration) r
  returning id into new_id;

  perform private.save_registration_health(new_id, p_health_answer, p_health_details);
  return new_id;
end;
$$;
revoke all on function public.create_registration_with_health(jsonb, text, text) from public, anon;
grant execute on function public.create_registration_with_health(jsonb, text, text) to authenticated;

create function public.redeem_registration_invite_with_health(
  p_token text, p_first_name text, p_last_name text, p_document text, p_birth_date date, p_gender text,
  p_phone text, p_emergency_name text, p_emergency_relation text, p_emergency_phone text,
  p_health_answer text, p_health_details text
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  new_id uuid;
begin
  new_id := public.redeem_registration_invite(p_token, p_first_name, p_last_name, p_document, p_birth_date,
    p_gender, p_phone, p_emergency_name, p_emergency_relation, p_emergency_phone);
  perform private.save_registration_health(new_id, p_health_answer, p_health_details);
  return new_id;
end;
$$;
revoke all on function public.redeem_registration_invite_with_health(text, text, text, text, date, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.redeem_registration_invite_with_health(text, text, text, text, date, text, text, text, text, text, text, text) to authenticated;

create function public.update_my_registration_with_health(
  p_id uuid, p_first_name text, p_last_name text, p_birth_date date, p_gender text,
  p_phone text, p_emergency_name text, p_emergency_relation text, p_emergency_phone text,
  p_health_answer text, p_health_details text
) returns void language plpgsql security invoker set search_path = '' as $$
begin
  perform public.update_my_registration(p_id, p_first_name, p_last_name, p_birth_date,
    p_gender, p_phone, p_emergency_name, p_emergency_relation, p_emergency_phone);
  perform private.save_registration_health(p_id, p_health_answer, p_health_details);
end;
$$;
revoke all on function public.update_my_registration_with_health(uuid, text, text, date, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.update_my_registration_with_health(uuid, text, text, date, text, text, text, text, text, text, text) to authenticated;
