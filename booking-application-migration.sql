begin;
create table public.prestige_rental_applications (
  booking_id uuid primary key references public.prestige_bookings(id),
  full_name text not null,
  email text not null,
  phone text not null,
  physical_address text not null,
  dob date not null,
  intended_use text not null,
  coverage text not null,
  delivery boolean not null,
  id_path text not null,
  proof_path text,
  vehicle_name text not null,
  rental_cents integer not null,
  coverage_cents integer not null,
  delivery_cents integer not null,
  deposit_cents integer not null,
  deposit_received boolean not null default false,
  id_verified boolean not null default false,
  coverage_verified boolean not null default false,
  confirmation_sent_at timestamptz
);
alter table public.prestige_rental_applications enable row level security;
revoke all on public.prestige_rental_applications from public, anon, authenticated;
grant select on public.prestige_rental_applications to authenticated, service_role;
grant update (id_verified, coverage_verified, deposit_received) on public.prestige_rental_applications to authenticated;
grant update (confirmation_sent_at) on public.prestige_rental_applications to service_role;
create policy "Renter reads own application" on public.prestige_rental_applications for select to authenticated
  using (exists (select 1 from public.prestige_bookings b where b.id = booking_id and b.renter_id = (select auth.uid())));
create policy "Operations reviews rental applications" on public.prestige_rental_applications for select to authenticated
  using ((select private.prestige_has_role(array['owner','manager'])));
create policy "Operations marks rental review and deposit" on public.prestige_rental_applications for update to authenticated
  using ((select private.prestige_has_role(array['owner','manager']))) with check ((select private.prestige_has_role(array['owner','manager'])));

create policy "Renter uploads private booking documents" on storage.objects for insert to authenticated
  with check (bucket_id = 'prestige-private-documents' and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/(id|coverage)$');
create policy "Operations reads attached booking documents" on storage.objects for select to authenticated
  using (bucket_id = 'prestige-private-documents' and (select private.prestige_has_role(array['owner','manager']))
    and exists (select 1 from public.prestige_rental_applications a where name in (a.id_path,a.proof_path)));

create function private.prestige_require_rental_review() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.status in ('confirmed','active') and old.status is distinct from new.status
    and exists (select 1 from public.prestige_rental_applications a where a.booking_id=new.id
      and (not a.deposit_received or not a.id_verified or not a.coverage_verified)) then
    raise exception 'Record the deposit and complete ID and coverage review before confirming.';
  end if;
  return new;
end;
$$;
revoke all on function private.prestige_require_rental_review() from public,anon,authenticated;
create trigger prestige_require_rental_review before update of status on public.prestige_bookings
  for each row execute function private.prestige_require_rental_review();

create function private.prestige_apply_for_rental(vehicle uuid, pickup date, return_on date, request_key uuid, application jsonb)
returns table (code text, booking_status text, signing_status text)
language plpgsql security definer set search_path='' as $$
declare
  customer uuid := auth.uid();
  email_address text;
  birth_date date;
  coverage_choice text := application->>'coverage';
  rental_use text := application->>'use';
  delivery_requested boolean := coalesce((application->>'delivery')::boolean,false);
  id_object text;
  proof_object text;
  booking_record public.prestige_bookings%rowtype;
  job public.prestige_agreement_jobs%rowtype;
  fee_coverage integer;
  fee_delivery integer;
  result record;
begin
  select email into email_address from auth.users where id=customer and email_confirmed_at is not null;
  if email_address is null or request_key is null then raise exception 'Verify your email before applying.'; end if;
  birth_date := (application->>'dob')::date;
  if birth_date is null or not isfinite(birth_date) or birth_date + interval '21 years' > (now() at time zone 'America/New_York')::date then
    raise exception 'Renters must be at least 21 years old.';
  end if;
  if coalesce(char_length(trim(application->>'phone')),0) not between 7 and 35
    or coalesce(char_length(trim(application->>'address')),0) not between 5 and 300 then raise exception 'Enter a phone number and physical address.'; end if;
  if coverage_choice is null or coverage_choice not in ('prestige','own') or rental_use is null or rental_use not in ('commute','doordash','uber','lyft','spark','other') then
    raise exception 'Choose a vehicle use and coverage option.';
  end if;
  id_object := customer::text||'/'||request_key::text||'/id';
  if coverage_choice = 'own' then proof_object := customer::text||'/'||request_key::text||'/coverage'; end if;
  if not exists(select 1 from storage.objects where bucket_id='prestige-private-documents' and name=id_object)
    or (proof_object is not null and not exists(select 1 from storage.objects where bucket_id='prestige-private-documents' and name=proof_object)) then
    raise exception 'Upload the required ID and coverage documents.';
  end if;
  select * into strict result from private.prestige_reserve(vehicle,pickup,return_on,application->>'name',request_key);
  select * into strict booking_record from public.prestige_bookings where renter_id=customer and request_id=request_key;
  if exists(select 1 from public.prestige_rental_applications where booking_id=booking_record.id) then
    return query select booking_record.confirmation_code,booking_record.status,booking_record.agreement_status;
    return;
  end if;
  select * into strict job from public.prestige_agreement_jobs where booking_id=booking_record.id;
  fee_coverage := case when coverage_choice='prestige' then (return_on-pickup)*800 else 0 end;
  fee_delivery := case when delivery_requested then 3000 else 0 end;
  if booking_record.total_cents + fee_coverage + fee_delivery < 10000 then raise exception 'Contact Prestige for a quote below the deposit amount.'; end if;
  insert into public.prestige_rental_applications
    (booking_id,full_name,email,phone,physical_address,dob,intended_use,coverage,delivery,id_path,proof_path,vehicle_name,rental_cents,coverage_cents,delivery_cents,deposit_cents)
    values (booking_record.id,job.recipient_name,email_address,trim(application->>'phone'),trim(application->>'address'),birth_date,rental_use,coverage_choice,delivery_requested,id_object,proof_object,job.vehicle_name,booking_record.total_cents,fee_coverage,fee_delivery,10000);
  update public.prestige_bookings set total_cents=booking_record.total_cents+fee_coverage+fee_delivery, agreement_status='awaiting_signature'
    where id=booking_record.id;
  update public.prestige_agreement_jobs set total_cents=booking_record.total_cents+fee_coverage+fee_delivery, state='awaiting_review'
    where booking_id=booking_record.id;
  return query select booking_record.confirmation_code,booking_record.status,'awaiting_signature'::text;
end;
$$;
revoke all on function private.prestige_apply_for_rental(uuid,date,date,uuid,jsonb) from public,anon,authenticated;
grant execute on function private.prestige_apply_for_rental(uuid,date,date,uuid,jsonb) to authenticated;
create function public.prestige_apply_for_rental(vehicle uuid,pickup date,return_on date,request_key uuid,application jsonb)
returns table (code text, booking_status text, signing_status text)
language sql security invoker set search_path='' as $$
  select * from private.prestige_apply_for_rental(vehicle,pickup,return_on,request_key,application);
$$;
revoke all on function public.prestige_apply_for_rental(uuid,date,date,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.prestige_apply_for_rental(uuid,date,date,uuid,jsonb) to authenticated;
revoke execute on function public.prestige_reserve(uuid,date,date,text,uuid), private.prestige_reserve(uuid,date,date,text,uuid) from authenticated;
create function private.prestige_available_fleet(pickup date, return_on date)
returns table (vehicle_id uuid) language sql stable security definer set search_path='' as $$
  select v.id from public.prestige_vehicles v
  where v.published and pickup >= (now() at time zone 'America/New_York')::date
    and case when isfinite(pickup) and isfinite(return_on)
      then return_on - pickup between 3 and 90 else false end
    and coalesce(nullif(v.details->>'availableFrom','')::date, pickup) <= pickup
    and not exists (
      select 1 from public.prestige_bookings b
      where b.vehicle_id=v.id and b.status in ('pending','confirmed','active')
        and b.rental_period && daterange(least(pickup,return_on),greatest(pickup,return_on),'[)')
    );
$$;
revoke all on function private.prestige_available_fleet(date,date) from public,anon,authenticated;
grant usage on schema private to anon;
grant execute on function private.prestige_available_fleet(date,date) to anon, authenticated;
create function public.prestige_available_fleet(pickup date,return_on date)
returns table (vehicle_id uuid) language sql stable security invoker set search_path='' as $$
  select * from private.prestige_available_fleet(pickup,return_on);
$$;
revoke all on function public.prestige_available_fleet(date,date) from public,anon,authenticated;
grant execute on function public.prestige_available_fleet(date,date) to anon, authenticated;
commit;
