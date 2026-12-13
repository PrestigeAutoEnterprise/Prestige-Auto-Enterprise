begin;
alter table public.prestige_bookings
  add column confirmation_code text unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16)),
  add column request_id uuid,
  add column agreement_status text not null default 'not_requested',
  add constraint prestige_renter_request_unique unique (renter_id, request_id);

create table public.prestige_agreement_jobs (
  booking_id uuid primary key references public.prestige_bookings(id),
  recipient_name text not null,
  recipient_email text not null,
  vehicle_name text not null,
  confirmation_code text not null,
  pickup date not null,
  return_on date not null,
  total_cents integer not null,
  state text not null default 'queued',
  envelope_id text,
  updated_at timestamptz not null default now()
);
alter table public.prestige_agreement_jobs enable row level security;
revoke all on public.prestige_agreement_jobs from public, anon, authenticated;
grant select, update on public.prestige_agreement_jobs to service_role;
grant select, update on public.prestige_bookings to service_role;

create function private.prestige_reserve(vehicle uuid, pickup date, return_on date, renter_name text, request_key uuid)
returns table (code text, booking_status text, signing_status text)
language plpgsql security definer set search_path = '' as $$
declare
  customer uuid := auth.uid();
  email_address text;
  listing public.prestige_vehicles%rowtype;
  booking public.prestige_bookings%rowtype;
  existing_job public.prestige_agreement_jobs%rowtype;
begin
  select email into email_address from auth.users where id = customer and email_confirmed_at is not null;
  if customer is null or email_address is null then raise exception 'Sign in with a verified email to reserve.'; end if;
  if request_key is null or pickup is null or return_on is null or vehicle is null then raise exception 'Choose a vehicle and both rental dates.'; end if;
  if renter_name is null or char_length(trim(renter_name)) not between 2 and 100 then raise exception 'Enter the full name to use on the agreement.'; end if;

  perform pg_advisory_xact_lock(hashtextextended(customer::text, 0));
  select * into booking from public.prestige_bookings where renter_id = customer and request_id = request_key;
  if found then
    select * into existing_job from public.prestige_agreement_jobs where booking_id = booking.id;
    if booking.vehicle_id <> vehicle or booking.rental_period <> daterange(pickup, return_on, '[)') or existing_job.recipient_name <> trim(renter_name) then
      raise exception 'The request was already used for a different reservation.';
    end if;
    return query select booking.confirmation_code, booking.status, booking.agreement_status;
    return;
  end if;
  if not isfinite(pickup) or not isfinite(return_on) or pickup < (now() at time zone 'America/New_York')::date
     or return_on - pickup not between 3 and 90 then
    raise exception 'Choose a current or future pickup and a rental between 3 and 90 days.';
  end if;
  select * into listing from public.prestige_vehicles where id = vehicle and published for share;
  if not found then raise exception 'This vehicle is no longer listed.'; end if;
  if nullif(listing.details->>'availableFrom', '') is not null and pickup < (listing.details->>'availableFrom')::date then
    raise exception 'Choose a pickup on or after the vehicle available date.';
  end if;
  if listing.daily_rate_cents > 20000000 then raise exception 'Contact Prestige for a quote.'; end if;
  if (select count(*) from public.prestige_bookings where renter_id = customer and status = 'pending') >= 3 then
    raise exception 'You already have three pending reservations.';
  end if;
  begin
    insert into public.prestige_bookings (renter_id, vehicle_id, rental_period, status, total_cents, request_id, agreement_status)
    values (customer, vehicle, daterange(pickup, return_on, '[)'), 'pending',
      listing.daily_rate_cents * (return_on - pickup), request_key, 'queued')
    returning * into booking;
  exception when exclusion_violation then
    raise exception 'This vehicle is already reserved for part of those dates.';
  end;
  insert into public.prestige_agreement_jobs
    (booking_id, recipient_name, recipient_email, vehicle_name, confirmation_code, pickup, return_on, total_cents)
  values (booking.id, trim(renter_name), email_address, listing.name, booking.confirmation_code, pickup, return_on, booking.total_cents);
  return query select booking.confirmation_code, booking.status, booking.agreement_status;
end;
$$;
revoke all on function private.prestige_reserve(uuid,date,date,text,uuid) from public, anon, authenticated;
grant execute on function private.prestige_reserve(uuid,date,date,text,uuid) to authenticated;
create function public.prestige_reserve(vehicle uuid, pickup date, return_on date, renter_name text, request_key uuid)
returns table (code text, booking_status text, signing_status text)
language sql security invoker set search_path = '' as $$
  select * from private.prestige_reserve(vehicle, pickup, return_on, renter_name, request_key);
$$;
revoke all on function public.prestige_reserve(uuid,date,date,text,uuid) from public, anon, authenticated;
grant execute on function public.prestige_reserve(uuid,date,date,text,uuid) to authenticated;
commit;
